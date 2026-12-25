-- UniPhi Database Functions (Consolidated)
-- Run after 00_schema.sql
-- Contains all security definer helper functions and RPCs.

-- ============================================================================
-- SECURITY DEFINER HELPER FUNCTIONS (for RLS policies)
-- ============================================================================

-- Current user's role from profiles
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid();
$$;

revoke all on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;

-- Class ownership/access checks
create or replace function public.is_class_owner(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.classes c
    where c.id = p_class_id
      and c.instructor_id = auth.uid()
  );
$$;

create or replace function public.is_class_instructor(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_class_owner(p_class_id)
    or exists (
      select 1
      from public.class_instructors ci
      where ci.class_id = p_class_id
        and ci.instructor_id = auth.uid()
    );
$$;

create or replace function public.is_enrolled(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.enrollments
    where class_id = p_class_id and student_id = auth.uid()
  );
$$;

create or replace function public.is_instructor_of_student(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.enrollments e
    where e.student_id = p_student_id
      and public.is_class_instructor(e.class_id)
  );
$$;

-- Quiz access checks
create or replace function public.is_quiz_instructor(p_quiz_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.quizzes q
    where q.id = p_quiz_id
      and public.is_class_instructor(q.class_id)
  );
$$;

create or replace function public.is_question_instructor(p_question_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.questions qu
    join public.quizzes q on q.id = qu.quiz_id
    where qu.id = p_question_id
      and public.is_class_instructor(q.class_id)
  );
$$;

create or replace function public.has_quiz_attempt(p_quiz_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.attempts a
    join public.quizzes q on q.id = a.quiz_id
    where a.quiz_id = p_quiz_id
      and a.student_id = auth.uid()
      and q.status = 'published'
  );
$$;

create or replace function public.is_attempt_instructor(p_attempt_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.attempts a
    join public.quizzes q on q.id = a.quiz_id
    where a.id = p_attempt_id
      and public.is_class_instructor(q.class_id)
  );
$$;

create or replace function public.is_own_attempt(p_attempt_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.attempts a
    where a.id = p_attempt_id
      and a.student_id = auth.uid()
  );
$$;

create or replace function public.is_own_active_attempt(p_attempt_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.attempts a
    where a.id = p_attempt_id
      and a.student_id = auth.uid()
      and a.submitted_at is null
      and now() <= a.ends_at
  );
$$;

create or replace function public.is_question_in_attempt_quiz(p_question_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.questions qu
    where qu.id = p_question_id
      and public.has_quiz_attempt(qu.quiz_id)
  );
$$;

-- Validate answer belongs to attempt's quiz
create or replace function public.is_valid_own_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_option_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.attempts a
    join public.questions q
      on q.id = p_question_id
      and q.quiz_id = a.quiz_id
    join public.options o
      on o.id = p_option_id
      and o.question_id = q.id
    where a.id = p_attempt_id
      and a.student_id = auth.uid()
      and a.submitted_at is null
      and now() <= a.ends_at
  );
$$;

-- Question bank ownership (legacy - table removed but function may be referenced)
create or replace function public.is_question_bank_owner(p_question_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select false; -- question_bank tables removed in migration 010
$$;

-- ============================================================================
-- SERVER-SIDE RPC FUNCTIONS (authenticated, security definer)
-- ============================================================================

-- Create quiz attempt (student only, server-authoritative)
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

  -- Resolve membership first with a plain read. This never blocks and
  -- lets us report not_enrolled instead of quiz_unavailable.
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

  -- Lock order matters under load: enrollment first, then the quiz row.
  select q.id, q.start_at, q.join_window_minutes, q.duration_minutes, q.status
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

-- Save quiz answer (student, batchable with timing)
CREATE OR REPLACE FUNCTION public.save_quiz_answer(p_attempt_id uuid, p_question_id uuid, p_option_id uuid, p_response_time_ms integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_answered_at timestamptz := clock_timestamp();
  v_response_time_ms integer := p_response_time_ms;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if public.current_user_role() is distinct from 'student' then
    raise exception using errcode = '42501', message = 'student_only';
  end if;

  -- A bad timing value must never block saving the actual answer.
  if v_response_time_ms is not null
     and (v_response_time_ms < 0 or v_response_time_ms > 2147483647) then
    v_response_time_ms := null;
  end if;

  if not exists (
    select 1
    from public.attempts a
    join public.questions q
      on q.id = p_question_id
     and q.quiz_id = a.quiz_id
    join public.options o
      on o.id = p_option_id
     and o.question_id = q.id
   where a.id = p_attempt_id
     and a.student_id = v_user_id
     and a.submitted_at is null
     and v_answered_at < a.ends_at
  ) then
    raise exception using errcode = 'P0001', message = 'answer_unavailable';
  end if;

  insert into public.answers (attempt_id, question_id, option_id, answered_at)
  values (p_attempt_id, p_question_id, p_option_id, v_answered_at)
  on conflict (attempt_id, question_id)
  do update set
    option_id = excluded.option_id,
    answered_at = excluded.answered_at;

  -- The activity record is extra. A failure there must not lose the answer.
  if v_response_time_ms is not null then
    begin
      insert into public.events (attempt_id, type, details)
      values (
        p_attempt_id,
        'answer_selected',
        jsonb_build_object(
          'questionId', p_question_id,
          'responseTimeMs', v_response_time_ms
        )
      );
    exception when others then
      null;
    end;
  end if;
end;
$function$;

revoke all on function public.save_quiz_answer(uuid, uuid, uuid, integer)
  from public, anon;
grant execute on function public.save_quiz_answer(uuid, uuid, uuid, integer)
  to authenticated;

-- Submit quiz attempt (student, server-side grading)
create or replace function public.submit_quiz_attempt(p_attempt_id uuid)
returns table (
  attempt_id uuid,
  submitted_at timestamptz,
  score numeric
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_attempt public.attempts%rowtype;
  v_score numeric;
  v_submitted_at timestamptz;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if not exists (
    select 1
    from public.profiles p
   where p.id = v_user_id
     and p.role = 'student'
  ) then
    raise exception using errcode = '42501', message = 'student_only';
  end if;

  select a.*
    into v_attempt
    from public.attempts a
   where a.id = p_attempt_id
     and a.student_id = v_user_id
   for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'attempt_unavailable';
  end if;

  if v_attempt.submitted_at is not null then
    return query
      select v_attempt.id, v_attempt.submitted_at, v_attempt.score;
    return;
  end if;

  select coalesce(sum(q.points), 0)
    into v_score
    from public.answers a
    join public.questions q
      on q.id = a.question_id
     and q.quiz_id = v_attempt.quiz_id
    join public.correct_options correct
      on correct.question_id = a.question_id
     and correct.option_id = a.option_id
   where a.attempt_id = v_attempt.id;

  v_submitted_at := least(clock_timestamp(), v_attempt.ends_at);

  update public.attempts a
     set submitted_at = v_submitted_at,
         score = v_score
   where a.id = v_attempt.id
  returning a.submitted_at, a.score
       into v_submitted_at, v_score;

  return query
    select v_attempt.id, v_submitted_at, v_score;
end;
$$;

revoke all on function public.submit_quiz_attempt(uuid) from public, anon;
grant execute on function public.submit_quiz_attempt(uuid) to authenticated;

-- Finalize expired attempts even when the student device is offline.
create or replace function public.submit_expired_quiz_attempts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
  v_total integer := 0;
begin
  loop
    with expired as (
      select a.id, a.quiz_id
      from public.attempts a
      where a.submitted_at is null
        and a.ends_at <= clock_timestamp()
      order by a.ends_at, a.id
      limit 500
      for update skip locked
    ), graded as (
      select e.id,
        coalesce(sum(q.points) filter (where correct.option_id is not null), 0) as score
      from expired e
      left join public.answers ans on ans.attempt_id = e.id
      left join public.questions q on q.id = ans.question_id and q.quiz_id = e.quiz_id
      left join public.correct_options correct
        on correct.question_id = ans.question_id and correct.option_id = ans.option_id
      group by e.id
    )
    update public.attempts a
       set submitted_at = a.ends_at,
           score = graded.score
      from graded
     where a.id = graded.id
       and a.submitted_at is null;

    get diagnostics v_updated = row_count;
    v_total := v_total + v_updated;
    exit when v_updated = 0;
  end loop;
  return v_total;
end;
$$;

revoke all on function public.submit_expired_quiz_attempts() from public, anon, authenticated;

-- Grant extra time (instructor only)
create or replace function public.grant_attempt_extra_time(
  p_attempt_id uuid,
  p_extra_minutes int
)
returns table (
  attempt_id uuid,
  extra_minutes int,
  ends_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_attempt public.attempts%rowtype;
  v_duration_minutes int;
  v_ends_at timestamptz;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if not exists (
    select 1
    from public.profiles p
   where p.id = v_user_id
     and p.role = 'instructor'
  ) then
    raise exception using errcode = '42501', message = 'instructor_only';
  end if;

  if p_extra_minutes is null or p_extra_minutes < 0 then
    raise exception using errcode = '22023', message = 'invalid_extra_minutes';
  end if;

  select a.*
    into v_attempt
    from public.attempts a
   where a.id = p_attempt_id
   for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'attempt_unavailable';
  end if;

  select q.duration_minutes
    into v_duration_minutes
    from public.quizzes q
   where q.id = v_attempt.quiz_id
     and public.is_class_instructor(q.class_id);

  if not found then
    raise exception using errcode = '42501', message = 'quiz_not_owned';
  end if;

  if v_attempt.submitted_at is not null then
    raise exception using errcode = 'P0001', message = 'attempt_already_submitted';
  end if;

  if p_extra_minutes > 2147483647 - v_duration_minutes then
    raise exception using errcode = '22023', message = 'invalid_extra_minutes';
  end if;

  v_ends_at := v_attempt.started_at
    + make_interval(mins => v_duration_minutes + p_extra_minutes);

  if v_ends_at <= clock_timestamp() then
    raise exception using errcode = 'P0001', message = 'deadline_already_passed';
  end if;

  update public.attempts a
     set extra_minutes = p_extra_minutes,
         ends_at = v_ends_at
   where a.id = v_attempt.id;

  insert into public.events (attempt_id, type, details)
  values (
    v_attempt.id,
    'extra_time_updated',
    jsonb_build_object(
      'previous_extra_minutes', v_attempt.extra_minutes,
      'extra_minutes', p_extra_minutes
    )
  );

  return query
    select v_attempt.id, p_extra_minutes, v_ends_at;
end;
$$;

revoke all on function public.grant_attempt_extra_time(uuid, int)
  from public, anon;
grant execute on function public.grant_attempt_extra_time(uuid, int)
  to authenticated;

-- Record anti-cheat events (student, batch insert)
create or replace function public.record_attempt_events(
  p_attempt_id uuid,
  p_events jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if public.current_user_role() is distinct from 'student' then
    raise exception using errcode = '42501', message = 'student_only';
  end if;

  if p_events is null or jsonb_typeof(p_events) <> 'array' then
    raise exception using errcode = '22023', message = 'invalid_event_batch';
  end if;

  if jsonb_array_length(p_events) not between 1 and 20
     or octet_length(p_events::text) > 98304 then
    raise exception using errcode = '22023', message = 'invalid_event_batch';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_events) as submitted_event(value)
    where jsonb_typeof(submitted_event.value) <> 'object'
       or coalesce(jsonb_typeof(submitted_event.value -> 'type'), '') <> 'string'
       or coalesce(submitted_event.value ->> 'type', '') not in (
          'tab_hidden', 'tab_visible', 'window_blur', 'window_focus',
          'fullscreen_exit', 'page_hide', 'online', 'offline',
          'copy_attempt', 'paste_attempt', 'cut_attempt',
          'context_menu', 'shortcut_attempt', 'answer_selected'
        )
       or (
          submitted_event.value ? 'details'
          and jsonb_typeof(submitted_event.value -> 'details') <> 'object'
        )
       or octet_length(coalesce(submitted_event.value -> 'details', '{}'::jsonb)::text) > 4096
  ) then
    raise exception using errcode = '22023', message = 'invalid_event_payload';
  end if;

  insert into public.events (attempt_id, type, details)
  select
    p_attempt_id,
    submitted_event.value ->> 'type',
    coalesce(submitted_event.value -> 'details', '{}'::jsonb)
  from jsonb_array_elements(p_events) as submitted_event(value);
end;
$$;

revoke all on function public.record_attempt_events(uuid, jsonb)
  from public, anon;
grant execute on function public.record_attempt_events(uuid, jsonb)
  to authenticated;

-- Create quiz question (instructor)
create or replace function public.create_quiz_question(
  p_quiz_id uuid,
  p_text text,
  p_points numeric,
  p_position integer,
  p_options text[],
  p_correct_index integer,
  p_image_url text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_question_id uuid;
  v_quiz_status text;
  v_option_ids uuid[];
  v_option_id uuid;
  v_option_count integer;
  v_index integer;
begin
  if char_length(coalesce(p_text, '')) > 2000
    or (nullif(trim(p_text), '') is null and nullif(trim(p_image_url), '') is null)
    or p_points is null
    or p_points <= 0
    or p_position is null
    or p_position < 0
    or p_options is null
    or coalesce(array_length(p_options, 1), 0) not between 2 and 6
    or p_correct_index is null
    or p_correct_index < 0
    or p_correct_index >= coalesce(array_length(p_options, 1), 0)
    or exists (
      select 1
      from unnest(p_options) as answer_options(option_text)
      where answer_options.option_text is null
        or char_length(trim(answer_options.option_text)) = 0
        or char_length(answer_options.option_text) > 500
    )
    or (
      select count(distinct lower(trim(answer_options.option_text)))
      from unnest(p_options) as answer_options(option_text)
    ) <> array_length(p_options, 1)
    or (
      p_image_url is not null
      and split_part(p_image_url, '/', 1) <> auth.uid()::text
    )
  then
    raise exception 'Question details are invalid.';
  end if;

  if public.current_user_role() <> 'instructor'
    or not public.is_quiz_instructor(p_quiz_id)
  then
    raise exception 'This quiz cannot be edited.';
  end if;

  select z.status into v_quiz_status
  from public.quizzes z
  where z.id = p_quiz_id
  for update;
  if v_quiz_status is null then
    raise exception 'This quiz could not be found.';
  end if;
  if v_quiz_status <> 'draft' and exists (
    select 1 from public.attempts a where a.quiz_id = p_quiz_id
  ) then
    raise exception 'Quiz content is locked after an attempt has started.';
  end if;

  insert into public.questions (quiz_id, text, points, position, image_url)
  values (
    p_quiz_id, nullif(trim(p_text), ''), p_points, p_position, p_image_url
  )
  returning id into v_question_id;

  v_option_count := array_length(p_options, 1);
  for v_index in 1..v_option_count loop
    insert into public.options (question_id, text, position)
    values (v_question_id, trim(p_options[v_index]), v_index - 1)
    returning id into v_option_id;
    v_option_ids := array_append(v_option_ids, v_option_id);
  end loop;

  insert into public.correct_options (question_id, option_id)
  values (v_question_id, v_option_ids[p_correct_index + 1]);

  return v_question_id;
end;
$$;

revoke all on function public.create_quiz_question(uuid, text, numeric, integer, text[], integer, text)
  from public;
grant execute on function public.create_quiz_question(uuid, text, numeric, integer, text[], integer, text)
  to authenticated;

-- Update quiz question (instructor)
create or replace function public.update_quiz_question(
  p_question_id uuid,
  p_text text,
  p_points numeric,
  p_options text[],
  p_correct_index integer,
  p_image_url text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quiz_id uuid;
  v_quiz_status text;
  v_option_ids uuid[];
  v_option_id uuid;
  v_option_count integer;
  v_index integer;
begin
  if char_length(coalesce(p_text, '')) > 2000
    or (nullif(trim(p_text), '') is null and nullif(trim(p_image_url), '') is null)
    or p_points is null
    or p_points <= 0
    or p_options is null
    or coalesce(array_length(p_options, 1), 0) not between 2 and 6
    or p_correct_index is null
    or p_correct_index < 0
    or p_correct_index >= coalesce(array_length(p_options, 1), 0)
    or exists (
      select 1
      from unnest(p_options) as answer_options(option_text)
      where answer_options.option_text is null
        or char_length(trim(answer_options.option_text)) = 0
        or char_length(answer_options.option_text) > 500
    )
    or (
      select count(distinct lower(trim(answer_options.option_text)))
      from unnest(p_options) as answer_options(option_text)
    ) <> array_length(p_options, 1)
    or (
      p_image_url is not null
      and split_part(p_image_url, '/', 1) <> auth.uid()::text
      and not exists (
        select 1
        from public.questions existing_question
        join public.quizzes existing_quiz
          on existing_quiz.id = existing_question.quiz_id
        where existing_question.id = p_question_id
          and existing_question.image_url = p_image_url
          and public.is_class_instructor(existing_quiz.class_id)
      )
    )
  then
    raise exception 'Question details are invalid.';
  end if;

  select q.quiz_id into v_quiz_id
  from public.questions q
  where q.id = p_question_id
  for update;
  if v_quiz_id is null
    or public.current_user_role() <> 'instructor'
    or not public.is_quiz_instructor(v_quiz_id)
  then
    raise exception 'This question cannot be edited.';
  end if;

  select z.status into v_quiz_status
  from public.quizzes z
  where z.id = v_quiz_id
  for update;
  if v_quiz_status <> 'draft' and exists (
    select 1 from public.attempts a where a.quiz_id = v_quiz_id
  ) then
    raise exception 'Quiz content is locked after an attempt has started.';
  end if;

  update public.questions
  set text = nullif(trim(p_text), ''), points = p_points, image_url = p_image_url
  where id = p_question_id;

  delete from public.options
  where question_id = p_question_id;

  v_option_count := array_length(p_options, 1);
  for v_index in 1..v_option_count loop
    insert into public.options (question_id, text, position)
    values (p_question_id, trim(p_options[v_index]), v_index - 1)
    returning id into v_option_id;
    v_option_ids := array_append(v_option_ids, v_option_id);
  end loop;

  insert into public.correct_options (question_id, option_id)
  values (p_question_id, v_option_ids[p_correct_index + 1])
  on conflict (question_id) do update
  set option_id = excluded.option_id;
end;
$$;

revoke all on function public.update_quiz_question(uuid, text, numeric, text[], integer, text)
  from public;
grant execute on function public.update_quiz_question(uuid, text, numeric, text[], integer, text)
  to authenticated;

-- Get student's quiz attempt data (consolidated read)
create or replace function public.get_student_quiz_attempt_data(p_quiz_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if public.current_user_role() is distinct from 'student' then
    raise exception using errcode = '42501', message = 'student_only';
  end if;

  with own_attempt as (
    select a.id, a.ends_at, a.submitted_at, a.shuffle_seed
    from public.attempts as a
    where a.quiz_id = p_quiz_id
      and a.student_id = v_user_id
    limit 1
  ),
  visible_quiz as (
    select q.id, q.title, q.shuffle_questions, q.shuffle_options, q.one_per_page
    from public.quizzes as q
    where q.id = p_quiz_id
  )
  select jsonb_build_object(
    'server_time', statement_timestamp(),
    'attempt', (
      select jsonb_build_object(
        'id', a.id, 'ends_at', a.ends_at,
        'submitted_at', a.submitted_at, 'shuffle_seed', a.shuffle_seed
      ) from own_attempt as a
    ),
    'quiz', (
      select jsonb_build_object(
        'id', q.id, 'title', q.title,
        'shuffle_questions', q.shuffle_questions,
        'shuffle_options', q.shuffle_options,
        'one_per_page', q.one_per_page
      )
      from visible_quiz as q
      where exists (
        select 1 from own_attempt as a
        where a.submitted_at is null and a.ends_at > statement_timestamp()
      )
    ),
    'questions', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', question.id, 'text', question.text,
          'image_url', question.image_url, 'points', question.points,
          'position', question.position,
          'options', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', opt.id, 'question_id', opt.question_id,
                'text', opt.text, 'position', opt.position
              ) order by opt.position, opt.id
            )
            from public.options as opt
            where opt.question_id = question.id
          ), '[]'::jsonb)
        ) order by question.position, question.id
      )
      from public.questions as question
      where question.quiz_id = p_quiz_id
        and exists (
          select 1 from own_attempt as a
          where a.submitted_at is null and a.ends_at > statement_timestamp()
        )
    ), '[]'::jsonb),
    'answers', coalesce((
      select jsonb_object_agg(answer.question_id::text, answer.option_id::text)
      from public.answers as answer
      where answer.attempt_id = (
        select a.id from own_attempt as a
        where a.submitted_at is null and a.ends_at > statement_timestamp()
      )
    ), '{}'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_student_quiz_attempt_data(uuid) from public, anon;
grant execute on function public.get_student_quiz_attempt_data(uuid) to authenticated;

-- Get student's quiz submission summary
create or replace function public.get_student_quiz_submission_summary(
  p_quiz_id uuid, p_attempt_id uuid
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if public.current_user_role() is distinct from 'student' then
    raise exception using errcode = '42501', message = 'student_only';
  end if;

  select jsonb_build_object(
    'attempt', jsonb_build_object(
      'id', a.id, 'submitted_at', a.submitted_at, 'score', a.score
    ),
    'quiz_title', q.title,
    'total_points', coalesce(sum(question.points), 0)
  )
  into v_result
  from public.attempts as a
  join public.quizzes as q on q.id = a.quiz_id
  left join public.questions as question on question.quiz_id = q.id
  where a.id = p_attempt_id
    and a.quiz_id = p_quiz_id
    and a.student_id = v_user_id
  group by a.id, a.submitted_at, a.score, q.title;

  return v_result;
end;
$$;

revoke all on function public.get_student_quiz_submission_summary(uuid, uuid)
  from public, anon;
grant execute on function public.get_student_quiz_submission_summary(uuid, uuid)
  to authenticated;

-- Instructor dashboard stats
create or replace function public.get_instructor_dashboard_stats(p_class_ids uuid[])
returns table (
  class_id uuid,
  class_student_count bigint,
  total_student_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with requested_classes as (
    select distinct requested.class_id
    from unnest(coalesce(p_class_ids, array[]::uuid[])) as requested(class_id)
  ),
  visible_enrollments as (
    select enrollment.class_id, enrollment.student_id
    from public.enrollments as enrollment
    join requested_classes as requested
      on requested.class_id = enrollment.class_id
  ),
  class_counts as (
    select enrollment.class_id, count(*) as student_count
    from visible_enrollments as enrollment
    group by enrollment.class_id
  ),
  unique_students as (
    select count(distinct enrollment.student_id) as student_count
    from visible_enrollments as enrollment
  )
  select
    requested.class_id,
    coalesce(class_counts.student_count, 0),
    unique_students.student_count
  from requested_classes as requested
  left join class_counts on class_counts.class_id = requested.class_id
  cross join unique_students;
$$;

revoke all on function public.get_instructor_dashboard_stats(uuid[])
  from public, anon;
grant execute on function public.get_instructor_dashboard_stats(uuid[])
  to authenticated;

-- Instructor quiz analytics
create or replace function public.get_instructor_quiz_analytics(p_quiz_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total_points numeric;
  v_attempt_count bigint;
  v_submitted_count bigint;
  v_average_score numeric;
  v_average_percentage numeric;
  v_hardest_questions jsonb;
begin
  if public.current_user_role() is distinct from 'instructor'
    or not public.is_quiz_instructor(p_quiz_id)
  then
    raise exception 'You cannot view analytics for this quiz.'
      using errcode = '42501';
  end if;

  select coalesce(sum(q.points), 0)
  into v_total_points
  from public.questions q
  where q.quiz_id = p_quiz_id;

  select count(*), count(*) filter (where a.submitted_at is not null),
    avg(a.score) filter (where a.submitted_at is not null and a.score is not null)
  into v_attempt_count, v_submitted_count, v_average_score
  from public.attempts a
  where a.quiz_id = p_quiz_id;

  v_average_percentage := case
    when v_average_score is not null and v_total_points > 0
      then (v_average_score / v_total_points) * 100
    else null
  end;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', question_stats.id,
        'text', question_stats.text,
        'points', question_stats.points,
        'position', question_stats.position,
        'correctRate', question_stats.correct_rate
      )
      order by question_stats.correct_rate asc nulls last, question_stats.position
    ),
    '[]'::jsonb
  )
  into v_hardest_questions
  from (
    select q.id, q.text, q.points, q.position,
      case
        when v_submitted_count = 0 then null
        else count(*) filter (where co.option_id = answer.option_id)
          * 100.0 / v_submitted_count
      end as correct_rate
    from public.questions q
    left join public.attempts a
      on a.quiz_id = q.quiz_id and a.submitted_at is not null
    left join public.answers answer
      on answer.attempt_id = a.id and answer.question_id = q.id
    left join public.correct_options co on co.question_id = q.id
    where q.quiz_id = p_quiz_id
      and v_submitted_count > 0
    group by q.id, q.text, q.points, q.position
    order by correct_rate asc nulls last, q.position
    limit 3
  ) question_stats;

  return jsonb_build_object(
    'totalPoints', v_total_points,
    'attemptCount', v_attempt_count,
    'submittedCount', v_submitted_count,
    'inProgressCount', v_attempt_count - v_submitted_count,
    'averageScore', v_average_score,
    'averagePercentage', v_average_percentage,
    'hardestQuestions', v_hardest_questions
  );
end;
$$;

revoke all on function public.get_instructor_quiz_analytics(uuid)
  from public, anon, authenticated;
grant execute on function public.get_instructor_quiz_analytics(uuid)
  to authenticated;

-- Count instructor quiz attempts (with search)
create or replace function public.count_instructor_quiz_attempts(
  p_quiz_id uuid, p_search text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_search text := nullif(btrim(p_search), '');
  v_count bigint;
begin
  if public.current_user_role() is distinct from 'instructor'
    or not public.is_quiz_instructor(p_quiz_id)
  then
    raise exception 'You cannot view attempts for this quiz.'
      using errcode = '42501';
  end if;

  select count(*) into v_count
  from public.attempts a
  join public.profiles p on p.id = a.student_id
  where a.quiz_id = p_quiz_id
    and (
      v_search is null
      or coalesce(p.full_name, '') ilike '%' || v_search || '%'
      or coalesce(p.student_id, '') ilike '%' || v_search || '%'
      or coalesce(p.email, '') ilike '%' || v_search || '%'
    );

  return v_count;
end;
$$;

revoke all on function public.count_instructor_quiz_attempts(uuid, text)
  from public, anon, authenticated;
grant execute on function public.count_instructor_quiz_attempts(uuid, text)
  to authenticated;

-- Get instructor quiz attempt page (with search, pagination)
create or replace function public.get_instructor_quiz_attempt_page(
  p_quiz_id uuid, p_search text, p_page integer
)
returns table (
  attempt_id uuid,
  student_user_id uuid,
  started_at timestamptz,
  ends_at timestamptz,
  extra_minutes integer,
  submitted_at timestamptz,
  score numeric,
  full_name text,
  student_identifier text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_search text := nullif(btrim(p_search), '');
  v_page integer := greatest(coalesce(p_page, 1), 1);
begin
  if public.current_user_role() is distinct from 'instructor'
    or not public.is_quiz_instructor(p_quiz_id)
  then
    raise exception 'You cannot view attempts for this quiz.'
      using errcode = '42501';
  end if;

  return query
  select
    a.id, a.student_id, a.started_at, a.ends_at,
    a.extra_minutes, a.submitted_at, a.score,
    p.full_name, p.student_id
  from public.attempts a
  join public.profiles p on p.id = a.student_id
  where a.quiz_id = p_quiz_id
    and (
      v_search is null
      or coalesce(p.full_name, '') ilike '%' || v_search || '%'
      or coalesce(p.student_id, '') ilike '%' || v_search || '%'
      or coalesce(p.email, '') ilike '%' || v_search || '%'
    )
  order by a.started_at desc, a.id
  limit 10
  offset (v_page - 1) * 10;
end;
$$;

revoke all on function public.get_instructor_quiz_attempt_page(uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.get_instructor_quiz_attempt_page(uuid, text, integer)
  to authenticated;

-- Get student class instructors
create or replace function public.get_student_class_instructors()
returns table (class_id uuid, instructor_name text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.current_user_role() is distinct from 'student' then
    raise exception 'Only students can view their class instructors.'
      using errcode = '42501';
  end if;

  return query
  select c.id, p.full_name
  from public.enrollments e
  join public.classes c on c.id = e.class_id
  join public.profiles p on p.id = c.instructor_id
  where e.student_id = auth.uid();
end;
$$;

revoke all on function public.get_student_class_instructors()
  from public, anon, authenticated;
grant execute on function public.get_student_class_instructors()
  to authenticated;

-- Class instructor management
create or replace function public.get_class_instructors(p_class_id uuid)
returns table (
  instructor_id uuid, full_name text, email text, is_owner boolean
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_class_instructor(p_class_id) then
    raise exception using errcode = '42501', message = 'class_instructor_only';
  end if;

  return query
  select p.id, p.full_name, p.email::text, p.id = c.instructor_id
  from public.classes c
  join public.profiles p
    on p.id = c.instructor_id
    or exists (
      select 1 from public.class_instructors ci
      where ci.class_id = c.id and ci.instructor_id = p.id
    )
  where c.id = p_class_id
  order by p.id = c.instructor_id desc, p.full_name, p.email;
end;
$$;

create or replace function public.add_class_instructor(p_class_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_instructor_id uuid;
begin
  if not public.is_class_owner(p_class_id) then
    raise exception using errcode = '42501', message = 'class_owner_only';
  end if;

  if p_email is null or btrim(p_email) = '' then
    raise exception using errcode = '22023', message = 'instructor_email_required';
  end if;

  select u.id into v_instructor_id
  from public.profiles p
  where lower(p.email) = lower(btrim(p_email))
    and p.role = 'instructor';

  if v_instructor_id is null then
    raise exception using errcode = 'P0002', message = 'instructor_email_not_found';
  end if;

  if exists (
    select 1 from public.classes c
    where c.id = p_class_id and c.instructor_id = v_instructor_id
  ) then
    raise exception using errcode = '23505', message = 'already_class_instructor';
  end if;

  insert into public.class_instructors (class_id, instructor_id)
  values (p_class_id, v_instructor_id)
  on conflict (class_id, instructor_id) do nothing;
  if not found then
    raise exception using errcode = '23505', message = 'already_class_instructor';
  end if;
end;
$$;

create or replace function public.remove_class_instructor(p_class_id uuid, p_instructor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_class_owner(p_class_id) then
    raise exception using errcode = '42501', message = 'class_owner_only';
  end if;

  if public.is_class_owner(p_class_id) and exists (
    select 1 from public.classes c
    where c.id = p_class_id and c.instructor_id = p_instructor_id
  ) then
    raise exception using errcode = '42501', message = 'cannot_remove_class_owner';
  end if;

  delete from public.class_instructors
  where class_id = p_class_id and instructor_id = p_instructor_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'class_instructor_not_found';
  end if;
end;
$$;

create or replace function public.transfer_class_ownership(p_class_id uuid, p_instructor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_previous_owner uuid;
begin
  select c.instructor_id into v_previous_owner
  from public.classes c
  where c.id = p_class_id
  for update;

  if not found or v_previous_owner is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'class_owner_only';
  end if;

  if not exists (
    select 1 from public.class_instructors ci
    where ci.class_id = p_class_id and ci.instructor_id = p_instructor_id
  ) then
    raise exception using errcode = 'P0002', message = 'transfer_target_not_class_admin';
  end if;

  update public.classes set instructor_id = p_instructor_id where id = p_class_id;
end;
$$;

revoke all on function public.get_class_instructors(uuid) from public, anon;
revoke all on function public.add_class_instructor(uuid, text) from public, anon;
revoke all on function public.remove_class_instructor(uuid, uuid) from public, anon;
revoke all on function public.transfer_class_ownership(uuid, uuid) from public, anon;
grant execute on function public.get_class_instructors(uuid) to authenticated;
grant execute on function public.add_class_instructor(uuid, text) to authenticated;
grant execute on function public.remove_class_instructor(uuid, uuid) to authenticated;
grant execute on function public.transfer_class_ownership(uuid, uuid) to authenticated;

-- Purge old events (30-day retention)
create or replace function public.purge_old_quiz_events()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.events
  where created_at < now() - interval '30 days';
end;
$$;

revoke all on function public.purge_old_quiz_events() from public, anon, authenticated;

-- Create quiz start reminders (called by pg_cron)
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
    and not exists (
      select 1 from public.attempts a
      where a.quiz_id = z.id and a.student_id = e.student_id
    )
  on conflict (source_key) do nothing;
end;
$$;

revoke all on function public.create_quiz_start_reminders() from public, anon, authenticated;
