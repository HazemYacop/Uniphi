-- ============================================================================
-- UniPhi quiz start concurrency: many students can start the same quiz at once
-- Run in the Neon SQL Editor after 003_platform_updates.sql.
-- Safe to run more than once.
--
-- Problem: starting a quiz took an exclusive row lock on the quiz row, and a
-- trigger also took one on every attempt insert. With 1200 students starting
-- the same quiz, those starts waited for each other (~52 s at 1% CPU).
--
-- Fix: keep the integrity guarantee with a shared lock. Shared locks do not
-- block each other, so starts run in parallel. Instructor edits, publishing
-- and grading still take an exclusive lock and still wait for starts.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Attempt insert keeps the quiz stable without serializing students
-- ---------------------------------------------------------------------------
create or replace function public.lock_quiz_before_attempt_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1
  from public.quizzes z
  where z.id = new.quiz_id
  for share;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Start attempt: shared lock on the quiz row
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.start_quiz_attempt(p_quiz_id uuid)
 RETURNS TABLE(attempt_id uuid, started_at timestamp with time zone, ends_at timestamp with time zone, created boolean, submitted_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_quiz record;
  v_attempt public.attempts%rowtype;
  v_now timestamptz;
  v_created boolean := false;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  select p.*
    into v_profile
    from public.profiles p
   where p.id = v_user_id;

  if not found or v_profile.role <> 'student' then
    raise exception using errcode = '42501', message = 'student_only';
  end if;

  if nullif(trim(v_profile.full_name), '') is null
     or nullif(trim(v_profile.student_id), '') is null then
    raise exception using errcode = '42501', message = 'profile_incomplete';
  end if;

  if not exists (
    select 1
      from public.quizzes q
      join public.enrollments e
        on e.class_id = q.class_id
       and e.student_id = v_user_id
     where q.id = p_quiz_id
  ) then
    if not exists (select 1 from public.quizzes q where q.id = p_quiz_id and q.status = 'published') then
      raise exception using errcode = 'P0001', message = 'quiz_unavailable';
    end if;
    raise exception using errcode = 'P0001', message = 'not_enrolled';
  end if;

  select q.id, q.start_at, q.join_window_minutes, q.duration_minutes, q.status, q.audience
    into v_quiz
    from public.quizzes q
    join public.classes c on c.id = q.class_id
    join public.enrollments e
      on e.class_id = c.id
     and e.student_id = v_user_id
   where q.id = p_quiz_id
   for update of e;

  if not found then
    raise exception using errcode = 'P0001', message = 'not_enrolled';
  end if;
  if v_quiz.status is distinct from 'published' then
    raise exception using errcode = 'P0001', message = 'quiz_unavailable';
  end if;
  if v_quiz.audience = 'selected' and not exists (
    select 1 from public.quiz_students qs
     where qs.quiz_id = p_quiz_id and qs.student_id = v_user_id
  ) then
    raise exception using errcode = 'P0001', message = 'not_selected';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  -- Shared lock: other students can lock the same quiz row at the same time.
  perform 1 from public.quizzes z where z.id = v_quiz.id for share;

  v_now := clock_timestamp();

  select a.*
    into v_attempt
    from public.attempts a
   where a.quiz_id = p_quiz_id
     and a.student_id = v_user_id
   for update;

  if found then
    return query
      select v_attempt.id, v_attempt.started_at, v_attempt.ends_at,
             false, v_attempt.submitted_at;
    return;
  end if;

  if v_now < v_quiz.start_at then
    raise exception using errcode = 'P0001', message = 'quiz_not_started';
  end if;

  if v_now >= v_quiz.start_at
      + make_interval(mins => v_quiz.join_window_minutes) then
    raise exception using errcode = 'P0001', message = 'join_window_closed';
  end if;

  if exists (
    select 1
    from public.attempts a
   where a.student_id = v_user_id
     and a.submitted_at is null
     and a.ends_at > v_now
  ) then
    raise exception using errcode = 'P0001', message = 'active_attempt_exists';
  end if;

  insert into public.attempts (
    quiz_id, student_id, started_at, ends_at, extra_minutes, shuffle_seed
  ) values (
    p_quiz_id, v_user_id, v_now,
    v_now + make_interval(mins => v_quiz.duration_minutes),
    0, floor(random() * 2147483647)::int
  )
  on conflict (quiz_id, student_id) do nothing
  returning * into v_attempt;

  v_created := found;
  if not v_created then
    select a.*
      into v_attempt
      from public.attempts a
     where a.quiz_id = p_quiz_id
       and a.student_id = v_user_id
     for update;
  end if;

  return query
    select v_attempt.id, v_attempt.started_at, v_attempt.ends_at,
           v_created, v_attempt.submitted_at;
end;
$function$;

revoke all on function public.start_quiz_attempt(uuid) from public, anon;
grant execute on function public.start_quiz_attempt(uuid) to authenticated;
