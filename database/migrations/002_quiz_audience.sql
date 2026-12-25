-- ============================================================================
-- UniPhi quiz audience: whole class or selected students only
-- Run in the Neon SQL Editor after 11_complaint_chat.sql.
-- Safe to run more than once.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Audience column and selected-student list
-- ---------------------------------------------------------------------------
alter table public.quizzes
  add column if not exists audience text not null default 'class';

alter table public.quizzes drop constraint if exists quizzes_audience_check;
alter table public.quizzes
  add constraint quizzes_audience_check
  check (audience in ('class', 'selected'));

create table if not exists public.quiz_students (
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (quiz_id, student_id)
);

create index if not exists idx_quiz_students_student on public.quiz_students(student_id);

alter table public.quiz_students enable row level security;
revoke all on public.quiz_students from public, anon, authenticated;
grant select on public.quiz_students to authenticated;

drop policy if exists "quiz_students_select" on public.quiz_students;
create policy "quiz_students_select"
  on public.quiz_students for select
  to authenticated
  using (
    student_id = auth.uid()
    or public.is_quiz_instructor(quiz_id)
  );

-- ---------------------------------------------------------------------------
-- 2. Start attempt: block students who are not selected for a restricted quiz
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

  perform 1 from public.quizzes z where z.id = v_quiz.id for update;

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

-- ---------------------------------------------------------------------------
-- 3. Notifications: only selected students for restricted quizzes
-- ---------------------------------------------------------------------------
create or replace function public.notify_students_about_quiz()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text;
  v_title text;
  v_body text;
  v_key text;
begin
  if old.status <> 'published' and new.status = 'published' then
    v_type := 'quiz_published';
    v_title := 'New quiz published';
    v_body := '"' || new.title || '" is available for your class.';
    v_key := 'quiz-published:' || new.id::text;
  elsif old.status = 'published'
    and new.status = 'published'
    and old.start_at is distinct from new.start_at then
    v_type := 'quiz_rescheduled';
    v_title := 'Quiz rescheduled';
    v_body := '"' || new.title || '" now starts at '
      || to_char(new.start_at at time zone 'Africa/Cairo', 'Mon DD, YYYY HH24:MI')
      || ' Cairo time.';
    v_key := 'quiz-rescheduled:' || new.id::text || ':' || new.start_at::text;
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    v_type := 'quiz_cancelled';
    v_title := 'Quiz cancelled';
    v_body := '"' || new.title || '" has been cancelled.';
    v_key := 'quiz-cancelled:' || new.id::text;
  else
    return new;
  end if;

  insert into public.notifications (user_id, type, title, body, href, source_key)
  select
    e.student_id, v_type, v_title, v_body, '/student/quizzes',
    v_key || ':' || e.student_id::text
  from public.enrollments e
  where e.class_id = new.class_id
    and (
      new.audience = 'class'
      or exists (
        select 1 from public.quiz_students qs
        where qs.quiz_id = new.id and qs.student_id = e.student_id
      )
    )
    and public.notification_allowed(e.student_id, v_type)
  on conflict (source_key) do nothing;

  return new;
end;
$$;

create or replace function public.notify_students_about_quiz_cancellation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'published' then
    insert into public.notifications (user_id, type, title, body, href, source_key)
    select
      e.student_id, 'quiz_cancelled', 'Quiz cancelled',
      '"' || old.title || '" has been cancelled.',
      '/student/classes',
      'quiz-cancelled:' || old.id::text || ':' || e.student_id::text
    from public.enrollments e
    where e.class_id = old.class_id
      and (
        old.audience = 'class'
        or exists (
          select 1 from public.quiz_students qs
          where qs.quiz_id = old.id and qs.student_id = e.student_id
        )
      )
    on conflict (source_key) do nothing;
  end if;

  return old;
end;
$$;

create or replace function public.create_quiz_start_reminders()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, title, body, href, source_key)
  select
    e.student_id, 'quiz_reminder', 'Quiz starts in 15 minutes',
    '"' || z.title || '" is scheduled to start at '
      || to_char(z.start_at at time zone 'Africa/Cairo', 'Mon DD, YYYY HH24:MI')
      || ' Cairo time.',
    '/student/classes',
    'quiz-reminder:' || z.id::text || ':' || e.student_id::text
  from public.quizzes z
  join public.enrollments e on e.class_id = z.class_id
  where z.status = 'published'
    and z.start_at > now() + interval '14 minutes'
    and z.start_at <= now() + interval '16 minutes'
    and (
      z.audience = 'class'
      or exists (
        select 1 from public.quiz_students qs
        where qs.quiz_id = z.id and qs.student_id = e.student_id
      )
    )
    and not exists (
      select 1 from public.attempts a
      where a.quiz_id = z.id and a.student_id = e.student_id
    )
  on conflict (source_key) do nothing;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Student class details: count only quizzes visible to the student
-- ---------------------------------------------------------------------------
create or replace function public.get_student_class_details(p_class_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if not exists (
    select 1 from public.enrollments e
    where e.class_id = p_class_id and e.student_id = v_user_id
  ) then
    raise exception using errcode = '42501', message = 'not_enrolled';
  end if;

  select jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'join_code', c.join_code,
    'created_at', c.created_at,
    'student_count', (
      select count(*) from public.enrollments e where e.class_id = c.id
    ),
    'quiz_count', (
      select count(*) from public.quizzes q
      where q.class_id = c.id
        and q.status in ('published', 'cancelled')
        and (
          q.audience = 'class'
          or exists (
            select 1 from public.quiz_students qs
            where qs.quiz_id = q.id and qs.student_id = v_user_id
          )
        )
    ),
    'joined_at', (
      select e.joined_at from public.enrollments e
      where e.class_id = c.id and e.student_id = v_user_id
    ),
    'instructors', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.full_name,
          'email', p.email,
          'is_owner', p.id = c.instructor_id
        )
        order by (p.id = c.instructor_id) desc, p.full_name
      )
      from public.profiles p
          where p.id = c.instructor_id
        or exists (
          select 1 from public.class_instructors ci
          where ci.class_id = c.id and ci.instructor_id = p.id
        )
    ), '[]'::jsonb)
  )
  into v_result
  from public.classes c
  where c.id = p_class_id;

  return v_result;
end;
$$;

revoke all on function public.get_student_class_details(uuid) from public, anon;
grant execute on function public.get_student_class_details(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Phi bonus: restricted quizzes do not count as missed for other students
-- ---------------------------------------------------------------------------
create or replace function public.award_attempt_phi_bonus()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_mark_streak integer := 0;
  v_correct_streak integer := 0;
  v_missed_quizzes integer := 0;
  v_recent_attempts integer := 0;
  v_bonus integer := 0;
  v_row record;
begin
  if new.submitted_at is null or new.xp_awarded_at is null then
    return new;
  end if;
  if new.xp_bonus > 0 then
    return new;
  end if;

  for v_row in
    select a.score, coalesce(sum(q.points), 0) as total_points
      from public.attempts a
      left join public.questions q
        on q.quiz_id = a.quiz_id and q.cancelled_at is null
     where a.student_id = new.student_id
       and a.submitted_at is not null
       and a.score is not null
     group by a.id, a.score, a.submitted_at
     order by a.submitted_at desc
     limit 10
  loop
    if v_row.total_points > 0 and v_row.score >= v_row.total_points then
      v_full_mark_streak := v_full_mark_streak + 1;
    else
      exit;
    end if;
  end loop;

  for v_row in
    select exists (
             select 1 from public.correct_options co
              where co.question_id = an.question_id
                and co.option_id = an.option_id
           ) as is_right
      from public.answers an
      join public.attempts a on a.id = an.attempt_id
     where a.student_id = new.student_id
       and a.submitted_at is not null
     order by an.answered_at desc
     limit 30
  loop
    if v_row.is_right then
      v_correct_streak := v_correct_streak + 1;
    else
      exit;
    end if;
  end loop;

  select count(*) into v_missed_quizzes
    from public.quizzes q
    join public.enrollments e on e.class_id = q.class_id and e.student_id = new.student_id
   where q.status = 'published'
     and q.start_at + (q.join_window_minutes * interval '1 minute') < now()
     and (
       q.audience = 'class'
       or exists (
         select 1 from public.quiz_students qs
         where qs.quiz_id = q.id and qs.student_id = new.student_id
       )
     )
     and not exists (
       select 1 from public.attempts a
        where a.quiz_id = q.id and a.student_id = new.student_id
     );

  select count(*) into v_recent_attempts
    from public.attempts a
   where a.student_id = new.student_id
     and a.submitted_at > now() - interval '7 days';

  v_bonus :=
      least(40, v_full_mark_streak * 8)
    + least(20, v_correct_streak * 2)
    + case when v_missed_quizzes = 0 then 15 else 0 end
    + least(15, v_recent_attempts * 3);

  v_bonus := greatest(0, least(90, v_bonus));

  if v_bonus > 0 then
    update public.profiles set xp = xp + v_bonus where id = new.student_id;
    update public.attempts set xp_bonus = v_bonus where id = new.id;
  end if;

  return new;
end;
$$;

revoke all on function public.award_attempt_phi_bonus() from public, anon, authenticated;
