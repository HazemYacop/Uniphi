-- ============================================================================
-- UniPhi Complete Database Schema
-- Run this ONCE in your PostgreSQL database (local or hosted).
-- Contains: Tables, Indexes, Constraints, Functions, Policies, Triggers, Jobs,
--           and all platform updates (XP, leaderboard, grade release, etc.).
-- No other schema files are required.
-- ============================================================================

-- Quiet informational notices (e.g. "does not exist, skipping") from DROP ... IF EXISTS.
SET client_min_messages = warning;

-- Enable required extensions
create extension if not exists "uuid-ossp";

-- Ensure the Data API roles and JWT identity helpers exist on this branch.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'create role authenticated nologin';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'create role anon nologin';
  end if;
end;
$$;

create schema if not exists auth;
grant usage on schema auth to authenticated, anon;

create or replace function auth.uid()
returns uuid
language sql
stable
parallel safe
set search_path = ''
as $$
  select nullif(
    coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    ),
    ''
  )::uuid
$$;

create or replace function auth.user_id()
returns text
language sql
stable
parallel safe
set search_path = ''
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )
$$;

revoke all on function auth.uid() from public;
revoke all on function auth.user_id() from public;
grant execute on function auth.uid() to authenticated, anon;
grant execute on function auth.user_id() to authenticated, anon;
grant usage on schema public to authenticated, anon;

-- ============================================================================
-- TABLES
-- ============================================================================

-- Profiles table (app profile linked to a Clerk user)
create table public.profiles (
    id uuid primary key default gen_random_uuid(),
    clerk_user_id text unique,
    email text,
    role text not null check (role in ('student', 'instructor')),
    full_name text,
    student_id text,
    avatar_url text,
    created_at timestamptz not null default now()
);

create unique index profiles_clerk_user_id_unique on public.profiles(clerk_user_id);
create index profiles_email_lower_idx on public.profiles(lower(email));
create index idx_profiles_role on public.profiles(role);
create index idx_profiles_student_id on public.profiles(student_id);

-- Email change requests (one-time codes sent before updating the Clerk email)
create table if not exists public.email_change_requests (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    new_email text not null,
    otp_hash text not null,
    expires_at timestamptz not null,
    attempts int not null default 0,
    created_at timestamptz not null default now()
);

create index if not exists email_change_requests_user_id_idx
  on public.email_change_requests (user_id);

-- Classes table
create table public.classes (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    instructor_id uuid not null references public.profiles(id) on delete restrict,
    join_code text not null unique,
    background text not null default 'emerald' check (background in ('emerald', 'ocean', 'sunset', 'violet', 'amber', 'slate')),
    created_at timestamptz not null default now()
);

create index idx_classes_instructor_id on public.classes(instructor_id);
create index idx_classes_join_code on public.classes(join_code);

-- Enrollments table
create table public.enrollments (
    class_id uuid not null references public.classes(id) on delete cascade,
    student_id uuid not null references public.profiles(id) on delete cascade,
    joined_at timestamptz not null default now(),
    primary key (class_id, student_id)
);

create index idx_enrollments_student_id on public.enrollments(student_id);

-- Class instructors (additional instructors beyond owner)
create table public.class_instructors (
    class_id uuid not null references public.classes(id) on delete cascade,
    instructor_id uuid not null references public.profiles(id) on delete cascade,
    primary key (class_id, instructor_id)
);

create index idx_class_instructors_instructor_id on public.class_instructors(instructor_id);

-- Pending class admin invitations
create table if not exists public.class_instructor_invites (
    class_id uuid not null references public.classes(id) on delete cascade,
    instructor_id uuid not null references public.profiles(id) on delete cascade,
    invited_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    primary key (class_id, instructor_id)
);

create index if not exists idx_class_instructor_invites_instructor
    on public.class_instructor_invites(instructor_id);

alter table public.class_instructor_invites enable row level security;
revoke all on public.class_instructor_invites from public, anon, authenticated;
grant select on public.class_instructor_invites to authenticated;

-- Quizzes table
create table public.quizzes (
    id uuid primary key default gen_random_uuid(),
    class_id uuid not null references public.classes(id) on delete cascade,
    title text not null,
    start_at timestamptz not null,
    join_window_minutes int not null check (join_window_minutes in (5, 10, 15, 20, 30, 60, 90)),
    duration_minutes int not null check (duration_minutes > 0),
    shuffle_questions boolean not null default false,
    shuffle_options boolean not null default false,
    one_per_page boolean not null default false,
    audience text not null default 'class' check (audience in ('class', 'selected')),
    status text not null check (status in ('draft', 'published', 'cancelled')) default 'draft',
    created_at timestamptz not null default now()
);

create index idx_quizzes_class_id on public.quizzes(class_id);
create index idx_quizzes_status on public.quizzes(status);
create index idx_quizzes_start_at on public.quizzes(start_at);

-- Selected students for restricted-audience quizzes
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

-- Questions table
create table public.questions (
    id uuid primary key default gen_random_uuid(),
    quiz_id uuid not null references public.quizzes(id) on delete cascade,
    text text,
    points numeric not null check (points > 0),
    position int not null,
    image_url text
);

create index idx_questions_quiz_id on public.questions(quiz_id);
create index idx_questions_position on public.questions(quiz_id, position);

-- Options table
create table public.options (
    id uuid primary key default gen_random_uuid(),
    question_id uuid not null references public.questions(id) on delete cascade,
    text text not null,
    position int not null
);

create index idx_options_question_id on public.options(question_id);
create index idx_options_position on public.options(question_id, position);

-- Correct options (one per question)
create table public.correct_options (
    question_id uuid primary key references public.questions(id) on delete cascade,
    option_id uuid not null references public.options(id) on delete cascade
);

-- Attempts table
create table public.attempts (
    id uuid primary key default gen_random_uuid(),
    quiz_id uuid not null references public.quizzes(id) on delete cascade,
    student_id uuid not null references public.profiles(id) on delete cascade,
    started_at timestamptz not null,
    ends_at timestamptz not null,
    extra_minutes int not null default 0,
    submitted_at timestamptz,
    score numeric,
    shuffle_seed int not null,
    unique (quiz_id, student_id)
);

create index idx_attempts_quiz_id on public.attempts(quiz_id);
create index idx_attempts_student_id on public.attempts(student_id);
create index idx_attempts_status on public.attempts(submitted_at, ends_at);

-- Answers table
create table public.answers (
    attempt_id uuid not null references public.attempts(id) on delete cascade,
    question_id uuid not null references public.questions(id) on delete cascade,
    option_id uuid not null references public.options(id) on delete cascade,
    answered_at timestamptz not null default now(),
    primary key (attempt_id, question_id)
);

create index idx_answers_attempt_id on public.answers(attempt_id);
create index idx_answers_question_id on public.answers(question_id);

-- Events (anti-cheat logging)
create table public.events (
    id bigserial primary key,
    attempt_id uuid not null references public.attempts(id) on delete cascade,
    type text not null,
    details jsonb not null default '{}',
    created_at timestamptz not null default now()
);

create index idx_events_attempt_id on public.events(attempt_id);
create index idx_events_created_at on public.events(created_at);

-- Notifications table
create table public.notifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    type text not null,
    title text not null,
    body text not null,
    href text not null,
    source_key text not null unique,
    created_at timestamptz not null default now(),
    read_at timestamptz
);

create index idx_notifications_user_id on public.notifications(user_id);
create index idx_notifications_source_key on public.notifications(source_key);
create index idx_notifications_created_at on public.notifications(created_at);

-- ============================================================================
-- HELPER FUNCTIONS (Security Definer)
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

-- Question bank ownership (legacy)
create or replace function public.is_question_bank_owner(p_question_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select false;
$$;

-- ============================================================================
-- SERVER-SIDE RPC FUNCTIONS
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

-- Get student's quiz attempt data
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
  v_class_name text;
begin
  if not public.is_class_owner(p_class_id) then
    raise exception using errcode = '42501', message = 'class_owner_only';
  end if;

  if p_email is null or btrim(p_email) = '' then
    raise exception using errcode = '22023', message = 'instructor_email_required';
  end if;

  select p.id into v_instructor_id
  from public.profiles p
  where lower(p.email) = lower(btrim(p_email))
    and p.role = 'instructor';

  if v_instructor_id is null then
    raise exception using errcode = 'P0002', message = 'instructor_email_not_found';
  end if;

  if exists (
    select 1 from public.classes c
    where c.id = p_class_id and c.instructor_id = v_instructor_id
  ) or exists (
    select 1 from public.class_instructors ci
    where ci.class_id = p_class_id and ci.instructor_id = v_instructor_id
  ) then
    raise exception using errcode = '23505', message = 'already_class_instructor';
  end if;

  if exists (
    select 1 from public.class_instructor_invites inv
    where inv.class_id = p_class_id and inv.instructor_id = v_instructor_id
  ) then
    raise exception using errcode = '23505', message = 'instructor_already_invited';
  end if;

  insert into public.class_instructor_invites (class_id, instructor_id, invited_by)
  values (p_class_id, v_instructor_id, auth.uid())
  on conflict (class_id, instructor_id) do nothing;

  select c.name into v_class_name
  from public.classes c
  where c.id = p_class_id;

  insert into public.notifications (user_id, type, title, body, href, source_key)
  values (
    v_instructor_id,
    'class_invite',
    'Class admin invitation',
    'You were invited to be an admin of "' || coalesce(v_class_name, 'a class') || '". Open invitations to accept or decline.',
    '/instructor/invitations',
    'class-invite:' || p_class_id::text || ':' || v_instructor_id::text || ':' || gen_random_uuid()::text
  )
  on conflict (source_key) do nothing;
end;
$$;

create or replace function public.accept_class_invite(p_class_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if public.current_user_role() is distinct from 'instructor' then
    raise exception using errcode = '42501', message = 'instructor_only';
  end if;

  if not exists (
    select 1 from public.class_instructor_invites inv
    where inv.class_id = p_class_id and inv.instructor_id = v_user_id
  ) then
    raise exception using errcode = 'P0002', message = 'class_invite_not_found';
  end if;

  insert into public.class_instructors (class_id, instructor_id)
  values (p_class_id, v_user_id)
  on conflict (class_id, instructor_id) do nothing;

  delete from public.class_instructor_invites inv
  where inv.class_id = p_class_id and inv.instructor_id = v_user_id;
end;
$$;

create or replace function public.decline_class_invite(p_class_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  delete from public.class_instructor_invites inv
  where inv.class_id = p_class_id and inv.instructor_id = v_user_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'class_invite_not_found';
  end if;
end;
$$;

create or replace function public.cancel_class_invite(p_class_id uuid, p_instructor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_class_owner(p_class_id) then
    raise exception using errcode = '42501', message = 'class_owner_only';
  end if;

  delete from public.class_instructor_invites inv
  where inv.class_id = p_class_id and inv.instructor_id = p_instructor_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'class_invite_not_found';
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
    delete from public.class_instructor_invites
    where class_id = p_class_id and instructor_id = p_instructor_id;
    if not found then
      raise exception using errcode = 'P0002', message = 'class_instructor_not_found';
    end if;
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

-- ============================================================================
-- RLS POLICIES
-- ============================================================================

-- Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.enrollments enable row level security;
alter table public.class_instructors enable row level security;
alter table public.quizzes enable row level security;
alter table public.questions enable row level security;
alter table public.options enable row level security;
alter table public.correct_options enable row level security;
alter table public.attempts enable row level security;
alter table public.answers enable row level security;
alter table public.events enable row level security;
alter table public.notifications enable row level security;
alter table public.notifications replica identity full;

-- Grants
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.classes to authenticated;
grant select, insert, delete on public.enrollments to authenticated;
grant select on public.class_instructors to authenticated;
grant select, insert, update, delete on public.quizzes to authenticated;
grant select, insert, update, delete on public.questions to authenticated;
grant select, insert, update, delete on public.options to authenticated;
grant select, insert, update, delete on public.correct_options to authenticated;
grant select, update on public.attempts to authenticated;
grant select, insert, update on public.answers to authenticated;
grant select, insert on public.events to authenticated;
grant select, update on public.notifications to authenticated;

revoke all on public.profiles from anon;
revoke all on public.classes from anon;
revoke all on public.enrollments from anon;
revoke all on public.class_instructors from anon;
revoke all on public.quizzes from anon;
revoke all on public.questions from anon;
revoke all on public.options from anon;
revoke all on public.correct_options from anon;
revoke all on public.attempts from anon;
revoke all on public.answers from anon;
revoke all on public.events from anon;
revoke all on public.notifications from anon;

-- Profiles policies
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select"
  on public.profiles for select
  to authenticated
  using (
    id = auth.uid()
    or public.is_instructor_of_student(id)
  );

drop policy if exists "profiles_insert_trigger" on public.profiles;
drop policy if exists "profiles_insert_own_student" on public.profiles;
create policy "profiles_insert_own_student"
  on public.profiles for insert
  to authenticated
  with check (
    id = auth.uid()
    and role = 'student'
  );

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (
    id = auth.uid()
    and role = public.current_user_role()
    and (
      role = 'instructor'
      or (role = 'student' and (full_name is null or student_id is null))
    )
  )
  with check (
    id = auth.uid()
    and role = public.current_user_role()
    and (
      role = 'instructor'
      or (role = 'student' and nullif(trim(full_name), '') is not null and nullif(trim(student_id), '') is not null)
    )
  );

-- Classes policies
drop policy if exists "classes_select" on public.classes;
create policy "classes_select"
  on public.classes for select
  to authenticated
  using (
    public.is_class_instructor(id)
    or public.is_enrolled(id)
  );

drop policy if exists "classes_insert_instructor" on public.classes;
create policy "classes_insert_instructor"
  on public.classes for insert
  to authenticated
  with check (
    instructor_id = auth.uid()
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "classes_update_instructor" on public.classes;
create policy "classes_update_instructor"
  on public.classes for update
  to authenticated
  using (
    public.is_class_owner(id)
    and public.current_user_role() = 'instructor'
  )
  with check (
    public.is_class_owner(id)
    and instructor_id = auth.uid()
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "classes_delete_instructor" on public.classes;
create policy "classes_delete_instructor"
  on public.classes for delete
  to authenticated
  using (
    public.is_class_owner(id)
    and public.current_user_role() = 'instructor'
  );

-- Enrollments policies
drop policy if exists "enrollments_select" on public.enrollments;
create policy "enrollments_select"
  on public.enrollments for select
  to authenticated
  using (
    student_id = auth.uid()
    or public.is_class_instructor(class_id)
  );

drop policy if exists "enrollments_insert_student" on public.enrollments;
create policy "enrollments_insert_student"
  on public.enrollments for insert
  to authenticated
  with check (
    student_id = auth.uid()
    and public.current_user_role() = 'student'
  );

drop policy if exists "enrollments_delete" on public.enrollments;
create policy "enrollments_delete"
  on public.enrollments for delete
  to authenticated
  using (
    student_id = auth.uid()
    or public.is_class_instructor(class_id)
  );

-- Class instructors policies
drop policy if exists "class_instructors_select" on public.class_instructors;
create policy "class_instructors_select"
  on public.class_instructors for select
  to authenticated
  using (
    instructor_id = auth.uid()
    or public.is_class_owner(class_id)
  );

drop policy if exists "class_instructors_insert_owner" on public.class_instructors;
create policy "class_instructors_insert_owner"
  on public.class_instructors for insert
  to authenticated
  with check (
    public.is_class_owner(class_id)
  );

drop policy if exists "class_instructors_delete_owner" on public.class_instructors;
create policy "class_instructors_delete_owner"
  on public.class_instructors for delete
  to authenticated
  using (
    public.is_class_owner(class_id)
  );

-- Pending class admin invitations policies
drop policy if exists "class_instructor_invites_select" on public.class_instructor_invites;
create policy "class_instructor_invites_select"
  on public.class_instructor_invites for select
  to authenticated
  using (
    instructor_id = auth.uid()
    or public.is_class_owner(class_id)
  );

-- Selected students policies
drop policy if exists "quiz_students_select" on public.quiz_students;
create policy "quiz_students_select"
  on public.quiz_students for select
  to authenticated
  using (
    student_id = auth.uid()
    or public.is_quiz_instructor(quiz_id)
  );

-- Quizzes policies
drop policy if exists "quizzes_select" on public.quizzes;
create policy "quizzes_select"
  on public.quizzes for select
  to authenticated
  using (
    public.is_class_instructor(class_id)
    or (status = 'published' and public.is_enrolled(class_id))
  );

drop policy if exists "quizzes_insert_instructor" on public.quizzes;
create policy "quizzes_insert_instructor"
  on public.quizzes for insert
  to authenticated
  with check (
    public.is_class_instructor(class_id)
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "quizzes_update_instructor" on public.quizzes;
create policy "quizzes_update_instructor"
  on public.quizzes for update
  to authenticated
  using (
    public.is_class_instructor(class_id)
    and public.current_user_role() = 'instructor'
  )
  with check (
    public.is_class_instructor(class_id)
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "quizzes_delete_instructor" on public.quizzes;
create policy "quizzes_delete_instructor"
  on public.quizzes for delete
  to authenticated
  using (
    public.is_class_instructor(class_id)
    and public.current_user_role() = 'instructor'
  );

-- Questions policies
drop policy if exists "questions_select" on public.questions;
create policy "questions_select"
  on public.questions for select
  to authenticated
  using (
    public.is_quiz_instructor(quiz_id)
    or public.has_quiz_attempt(quiz_id)
  );

drop policy if exists "questions_insert_instructor" on public.questions;
create policy "questions_insert_instructor"
  on public.questions for insert
  to authenticated
  with check (
    public.is_quiz_instructor(quiz_id)
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "questions_update_instructor" on public.questions;
create policy "questions_update_instructor"
  on public.questions for update
  to authenticated
  using (
    public.is_quiz_instructor(quiz_id)
    and public.current_user_role() = 'instructor'
  )
  with check (
    public.is_quiz_instructor(quiz_id)
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "questions_delete_instructor" on public.questions;
create policy "questions_delete_instructor"
  on public.questions for delete
  to authenticated
  using (
    public.is_quiz_instructor(quiz_id)
    and public.current_user_role() = 'instructor'
  );

-- Options policies
drop policy if exists "options_select" on public.options;
create policy "options_select"
  on public.options for select
  to authenticated
  using (
    public.is_question_instructor(question_id)
    or public.is_question_in_attempt_quiz(question_id)
  );

drop policy if exists "options_insert_instructor" on public.options;
create policy "options_insert_instructor"
  on public.options for insert
  to authenticated
  with check (
    public.is_question_instructor(question_id)
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "options_update_instructor" on public.options;
create policy "options_update_instructor"
  on public.options for update
  to authenticated
  using (
    public.is_question_instructor(question_id)
    and public.current_user_role() = 'instructor'
  )
  with check (
    public.is_question_instructor(question_id)
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "options_delete_instructor" on public.options;
create policy "options_delete_instructor"
  on public.options for delete
  to authenticated
  using (
    public.is_question_instructor(question_id)
    and public.current_user_role() = 'instructor'
  );

-- Correct options policies (instructor only)
drop policy if exists "correct_options_select_instructor" on public.correct_options;
create policy "correct_options_select_instructor"
  on public.correct_options for select
  to authenticated
  using (
    public.is_question_instructor(question_id)
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "correct_options_insert_instructor" on public.correct_options;
create policy "correct_options_insert_instructor"
  on public.correct_options for insert
  to authenticated
  with check (
    public.is_question_instructor(question_id)
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "correct_options_update_instructor" on public.correct_options;
create policy "correct_options_update_instructor"
  on public.correct_options for update
  to authenticated
  using (
    public.is_question_instructor(question_id)
    and public.current_user_role() = 'instructor'
  )
  with check (
    public.is_question_instructor(question_id)
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "correct_options_delete_instructor" on public.correct_options;
create policy "correct_options_delete_instructor"
  on public.correct_options for delete
  to authenticated
  using (
    public.is_question_instructor(question_id)
    and public.current_user_role() = 'instructor'
  );

-- Attempts policies
drop policy if exists "attempts_select" on public.attempts;
create policy "attempts_select"
  on public.attempts for select
  to authenticated
  using (
    student_id = auth.uid()
    or public.is_quiz_instructor(quiz_id)
  );

drop policy if exists "attempts_insert_student" on public.attempts;
create policy "attempts_insert_student"
  on public.attempts for insert
  to authenticated
  with check (
    student_id = auth.uid()
    and public.current_user_role() = 'student'
  );

drop policy if exists "attempts_update_instructor" on public.attempts;
create policy "attempts_update_instructor"
  on public.attempts for update
  to authenticated
  using (
    public.is_quiz_instructor(quiz_id)
    and public.current_user_role() = 'instructor'
  )
  with check (
    public.is_quiz_instructor(quiz_id)
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "attempts_update_student" on public.attempts;
create policy "attempts_update_student"
  on public.attempts for update
  to authenticated
  using (
    student_id = auth.uid()
    and public.current_user_role() = 'student'
    and submitted_at is null
    and ends_at > now()
  )
  with check (
    student_id = auth.uid()
    and public.current_user_role() = 'student'
    and submitted_at is null
    and ends_at > now()
  );

-- Answers policies
drop policy if exists "answers_select" on public.answers;
create policy "answers_select"
  on public.answers for select
  to authenticated
  using (
    public.is_own_attempt(attempt_id)
    or public.is_attempt_instructor(attempt_id)
  );

drop policy if exists "answers_insert_student" on public.answers;
create policy "answers_insert_student"
  on public.answers for insert
  to authenticated
  with check (public.is_valid_own_answer(attempt_id, question_id, option_id));

drop policy if exists "answers_update_student" on public.answers;
create policy "answers_update_student"
  on public.answers for update
  to authenticated
  using (public.is_valid_own_answer(attempt_id, question_id, option_id))
  with check (public.is_valid_own_answer(attempt_id, question_id, option_id));

-- Events policies
drop policy if exists "events_select_instructor" on public.events;
create policy "events_select_instructor"
  on public.events for select
  to authenticated
  using (
    public.is_attempt_instructor(attempt_id)
    and public.current_user_role() = 'instructor'
  );

drop policy if exists "events_insert_student" on public.events;
create policy "events_insert_student"
  on public.events for insert
  to authenticated
  with check (public.is_own_active_attempt(attempt_id));

-- Notifications policies
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own"
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own"
  on public.notifications for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ============================================================================
-- TRIGGERS
-- ============================================================================

-- Auto-create profile on user signup
-- Clerk owns the user record. Profiles are created by the server on first
-- sign-in and linked through profiles.clerk_user_id.

-- Protect class owner change
create or replace function public.protect_class_owner_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.instructor_id is distinct from new.instructor_id
    and old.instructor_id is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'class_owner_only';
  end if;

  if old.instructor_id is distinct from new.instructor_id then
    if not exists (
      select 1
      from public.class_instructors ci
      where ci.class_id = old.id
        and ci.instructor_id = new.instructor_id
    ) then
      raise exception using errcode = 'P0002', message = 'transfer_target_not_class_admin';
    end if;

    delete from public.class_instructors
     where class_id = old.id
       and instructor_id = new.instructor_id;
    insert into public.class_instructors (class_id, instructor_id)
    values (old.id, old.instructor_id)
    on conflict (class_id, instructor_id) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists protect_class_owner_change on public.classes;
create trigger protect_class_owner_change
  before update of instructor_id on public.classes
  for each row execute function public.protect_class_owner_change();

-- Lock quiz content after attempt starts
CREATE OR REPLACE FUNCTION public.guard_quiz_content_before_attempt()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_quiz_id uuid;
  v_question_id uuid;
  v_quiz_exists boolean;
begin
  if tg_table_name = 'quizzes' then
    v_quiz_id := old.id;
  elsif tg_table_name = 'questions' then
    if tg_op = 'UPDATE' and new.quiz_id is distinct from old.quiz_id then
      raise exception 'A question cannot be moved between quizzes.';
    end if;
    v_quiz_id := case when tg_op = 'DELETE' then old.quiz_id else new.quiz_id end;
  elsif tg_table_name = 'options' then
    if tg_op = 'UPDATE' and new.question_id is distinct from old.question_id then
      raise exception 'An answer option cannot be moved between questions.';
    end if;
    v_question_id := case when tg_op = 'DELETE' then old.question_id else new.question_id end;
    select q.quiz_id into v_quiz_id from public.questions q where q.id = v_question_id;
  else
    if tg_op = 'UPDATE' and new.question_id is distinct from old.question_id then
      raise exception 'A correct option cannot be moved between questions.';
    end if;
    v_question_id := case when tg_op = 'DELETE' then old.question_id else new.question_id end;
    select q.quiz_id into v_quiz_id from public.questions q where q.id = v_question_id;
  end if;

  perform 1 from public.quizzes z where z.id = v_quiz_id for update;
  v_quiz_exists := found;

  if not v_quiz_exists then
    if tg_op = 'DELETE' then
      return old;
    end if;
    raise exception 'The quiz no longer exists.';
  end if;

  if tg_table_name = 'quizzes' and tg_op = 'DELETE' then
    if exists (select 1 from public.attempts a where a.quiz_id = v_quiz_id) then
      if old.status <> 'published'
        or old.start_at + make_interval(mins => old.join_window_minutes + old.duration_minutes) > clock_timestamp()
      then
        raise exception 'A quiz with attempts can only be deleted after it has finished.';
      end if;
      if exists (
        select 1 from public.attempts a
         where a.quiz_id = v_quiz_id and a.submitted_at is null and a.ends_at > clock_timestamp()
      ) then
        raise exception 'A quiz cannot be deleted while a student attempt is active.';
      end if;
    end if;
  elsif exists (select 1 from public.attempts a where a.quiz_id = v_quiz_id) then
    if tg_table_name = 'correct_options' and tg_op = 'UPDATE' then
      if new.question_id is distinct from old.question_id then
        raise exception 'Quiz content is locked after an attempt has started.';
      end if;
      if not exists (
        select 1 from public.options o
         where o.id = new.option_id and o.question_id = new.question_id
      ) then
        raise exception 'Quiz content is locked after an attempt has started.';
      end if;
      return new;
    end if;
    if tg_table_name = 'quizzes' and tg_op = 'UPDATE' then
      if new.class_id is not distinct from old.class_id
        and new.title is not distinct from old.title
        and new.start_at is not distinct from old.start_at
        and new.duration_minutes is not distinct from old.duration_minutes
        and new.shuffle_questions is not distinct from old.shuffle_questions
        and new.shuffle_options is not distinct from old.shuffle_options
        and new.one_per_page is not distinct from old.one_per_page
        and new.status is not distinct from old.status
        and new.created_at is not distinct from old.created_at
      then
        return new;
      end if;
    end if;
    raise exception 'Quiz content is locked after an attempt has started.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

drop trigger if exists quizzes_lock_after_attempt on public.quizzes;
create trigger quizzes_lock_after_attempt
  before update or delete on public.quizzes
  for each row execute function public.guard_quiz_content_before_attempt();

drop trigger if exists questions_lock_after_attempt on public.questions;
create trigger questions_lock_after_attempt
  before insert or update or delete on public.questions
  for each row execute function public.guard_quiz_content_before_attempt();

drop trigger if exists options_lock_after_attempt on public.options;
create trigger options_lock_after_attempt
  before insert or update or delete on public.options
  for each row execute function public.guard_quiz_content_before_attempt();

drop trigger if exists correct_options_lock_after_attempt on public.correct_options;
create trigger correct_options_lock_after_attempt
  before insert or update or delete on public.correct_options
  for each row execute function public.guard_quiz_content_before_attempt();

-- Lock quiz row before attempt insert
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

drop trigger if exists attempts_lock_quiz_before_insert on public.attempts;
create trigger attempts_lock_quiz_before_insert
  before insert on public.attempts
  for each row execute function public.lock_quiz_before_attempt_insert();

-- Enforce quiz question option count (2-6)
create or replace function public.enforce_quiz_question_option_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_question_ids uuid[];
  v_question_id uuid;
  v_option_count integer;
begin
  if tg_table_name = 'questions' then
    if tg_op = 'DELETE' then
      v_question_ids := array[old.id];
    else
      v_question_ids := array[new.id];
    end if;
  elsif tg_op = 'UPDATE' then
    v_question_ids := array[old.question_id, new.question_id];
  elsif tg_op = 'DELETE' then
    v_question_ids := array[old.question_id];
  else
    v_question_ids := array[new.question_id];
  end if;

  foreach v_question_id in array v_question_ids loop
    if exists (
      select 1 from public.questions q where q.id = v_question_id
    ) then
      select count(*) into v_option_count
      from public.options o
      where o.question_id = v_question_id;

      if v_option_count < 2 or v_option_count > 6 then
        raise exception 'A quiz question must have between two and six options.';
      end if;
    end if;
  end loop;

  return null;
end;
$$;

revoke all on function public.enforce_quiz_question_option_count()
  from public, anon, authenticated;

drop trigger if exists questions_option_count_check on public.questions;
create constraint trigger questions_option_count_check
  after insert or update or delete on public.questions
  deferrable initially deferred
  for each row execute function public.enforce_quiz_question_option_count();

drop trigger if exists options_option_count_check on public.options;
create constraint trigger options_option_count_check
  after insert or update or delete on public.options
  deferrable initially deferred
  for each row execute function public.enforce_quiz_question_option_count();

-- Notify students when quiz is published/rescheduled/cancelled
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
    e.student_id, v_type, v_title, v_body, '/student/classes',
    v_key || ':' || e.student_id::text
  from public.enrollments e
  where e.class_id = new.class_id
  on conflict (source_key) do nothing;

  return new;
end;
$$;

drop trigger if exists quizzes_notify_students on public.quizzes;
create trigger quizzes_notify_students
  after update of status, start_at on public.quizzes
  for each row execute function public.notify_students_about_quiz();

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
    on conflict (source_key) do nothing;
  end if;

  return old;
end;
$$;

drop trigger if exists quizzes_notify_cancellation on public.quizzes;
create trigger quizzes_notify_cancellation
  after delete on public.quizzes
  for each row execute function public.notify_students_about_quiz_cancellation();

-- Notify instructor when student submits quiz
create or replace function public.notify_instructor_about_submission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_instructor_id uuid;
  v_quiz_title text;
  v_student_name text;
begin
  if old.submitted_at is not null or new.submitted_at is null then
    return new;
  end if;

  select c.instructor_id, z.title, p.full_name
  into v_instructor_id, v_quiz_title, v_student_name
  from public.quizzes z
  join public.classes c on c.id = z.class_id
  join public.profiles p on p.id = new.student_id
  where z.id = new.quiz_id;

  if v_instructor_id is not null then
    insert into public.notifications (user_id, type, title, body, href, source_key)
    values (
      v_instructor_id, 'quiz_submitted', 'Quiz submitted',
      coalesce(v_student_name, 'A student') || ' submitted "' || v_quiz_title || '".',
      '/instructor/quizzes/' || new.quiz_id::text,
      'attempt-submitted:' || new.id::text
    )
    on conflict (source_key) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists attempts_notify_instructor on public.attempts;
create trigger attempts_notify_instructor
  after update of submitted_at on public.attempts
  for each row execute function public.notify_instructor_about_submission();

-- ============================================================================
-- SCHEDULED JOBS (pg_cron)
-- ============================================================================

-- Finalize attempts at their deadline, including attempts whose student device is offline.
do $$
declare
  v_job_id bigint;
begin
  if to_regnamespace('cron') is null then
    raise notice 'pg_cron is not enabled; schedule public.submit_expired_quiz_attempts() with a server-side scheduler.';
    return;
  end if;

  for v_job_id in
    select jobid from cron.job where jobname = 'uniphi-submit-expired-attempts'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'uniphi-submit-expired-attempts',
    '* * * * *',
    'select public.submit_expired_quiz_attempts();'
  );
end;
$$;

-- Purge old anti-cheat events daily at 03:00 UTC
do $$
declare
  v_job_id bigint;
begin
  if to_regnamespace('cron') is null then
    raise notice 'pg_cron is not enabled; configure Neon Function Triggers for event retention.';
    return;
  end if;

  for v_job_id in
    select jobid from cron.job where jobname = 'purge-old-quiz-events'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'purge-old-quiz-events',
    '0 3 * * *',
    'select public.purge_old_quiz_events();'
  );
end;
$$;

-- Create quiz start reminders every minute
do $$
declare
  v_job_id bigint;
begin
  if to_regnamespace('cron') is null then
    raise notice 'pg_cron is not enabled; configure Neon Function Triggers for quiz reminders.';
    return;
  end if;

  for v_job_id in
    select jobid from cron.job where jobname = 'uniphi-quiz-start-reminders'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'uniphi-quiz-start-reminders',
    '* * * * *',
    'select public.create_quiz_start_reminders()'
  );
end;
$$;

-- ============================================================================
-- GRANT FUNCTION EXECUTION TO authenticated
-- ============================================================================

grant execute on function public.start_quiz_attempt(uuid) to authenticated;
grant execute on function public.save_quiz_answer(uuid, uuid, uuid, integer) to authenticated;
grant execute on function public.submit_quiz_attempt(uuid) to authenticated;
grant execute on function public.grant_attempt_extra_time(uuid, int) to authenticated;
grant execute on function public.record_attempt_events(uuid, jsonb) to authenticated;
grant execute on function public.create_quiz_question(uuid, text, numeric, integer, text[], integer, text) to authenticated;
grant execute on function public.update_quiz_question(uuid, text, numeric, text[], integer, text) to authenticated;
grant execute on function public.get_student_quiz_attempt_data(uuid) to authenticated;
grant execute on function public.get_student_quiz_submission_summary(uuid, uuid) to authenticated;
grant execute on function public.get_instructor_dashboard_stats(uuid[]) to authenticated;
grant execute on function public.get_instructor_quiz_analytics(uuid) to authenticated;
grant execute on function public.count_instructor_quiz_attempts(uuid, text) to authenticated;
grant execute on function public.get_instructor_quiz_attempt_page(uuid, text, integer) to authenticated;
grant execute on function public.get_student_class_instructors() to authenticated;
grant execute on function public.get_class_instructors(uuid) to authenticated;
grant execute on function public.add_class_instructor(uuid, text) to authenticated;
grant execute on function public.remove_class_instructor(uuid, uuid) to authenticated;
grant execute on function public.transfer_class_ownership(uuid, uuid) to authenticated;
grant execute on function public.get_student_quiz_attempt_data(uuid) to authenticated;
grant execute on function public.get_student_quiz_submission_summary(uuid, uuid) to authenticated;


-- ==========================================================================
-- PLATFORM UPDATES (merged from 04-11)
-- ==========================================================================


-- --------------------------------------------------------------------------
-- Source: 04_platform_updates.sql
-- --------------------------------------------------------------------------
-- ============================================================================
-- UniPhi platform updates
-- Run this AFTER 00_complete_schema.sql (or after 01-03) in the PostgreSQL.
-- Adds: notification preferences, option images, grade release, class join
-- requirements, lesson XP, and the global leaderboard opt-in.
-- Safe to run more than once.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Notification preferences (one row per account)
-- ---------------------------------------------------------------------------
create table if not exists public.notification_preferences (
    user_id uuid primary key references public.profiles(id) on delete cascade,
    quiz_published boolean not null default true,
    quiz_reminder boolean not null default true,
    class_joined boolean not null default false,
    grade_released boolean not null default true,
    -- Submission alerts are noisy for instructors, so they are off by default.
    quiz_submitted boolean not null default false,
    browser_push boolean not null default false,
    updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;
grant select, insert, update on public.notification_preferences to authenticated;
revoke all on public.notification_preferences from anon;

drop policy if exists "notification_preferences_select" on public.notification_preferences;
create policy "notification_preferences_select"
  on public.notification_preferences for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "notification_preferences_update" on public.notification_preferences;
create policy "notification_preferences_update"
  on public.notification_preferences for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "notification_preferences_insert" on public.notification_preferences;
create policy "notification_preferences_insert"
  on public.notification_preferences for insert
  to authenticated
  with check (user_id = auth.uid());

-- Default submission alerts off for instructors, on for students.
insert into public.notification_preferences (user_id, quiz_submitted)
select p.id, p.role <> 'instructor'
from public.profiles p
on conflict (user_id) do nothing;

create or replace function public.notification_allowed(p_user_id uuid, p_type text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    case p_type
      when 'quiz_published' then pref.quiz_published
      when 'quiz_rescheduled' then pref.quiz_published
      when 'quiz_cancelled' then pref.quiz_published
      when 'quiz_reminder' then pref.quiz_reminder
      when 'quiz_submitted' then pref.quiz_submitted
      when 'grade_released' then pref.grade_released
      when 'class_joined' then pref.class_joined
      else true
    end,
    p_type <> 'quiz_submitted'
  )
  from (select p_user_id as id) target
  left join public.notification_preferences pref on pref.user_id = target.id;
$$;

revoke all on function public.notification_allowed(uuid, text) from public, anon;
grant execute on function public.notification_allowed(uuid, text) to authenticated;

-- Filter student quiz notifications through preferences.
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
    and public.notification_allowed(e.student_id, v_type)
  on conflict (source_key) do nothing;

  return new;
end;
$$;

-- Submission alerts respect the instructor preference (off by default).
create or replace function public.notify_instructor_about_submission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_instructor_id uuid;
  v_class_id uuid;
  v_quiz_title text;
  v_student_name text;
begin
  if old.submitted_at is not null or new.submitted_at is null then
    return new;
  end if;

  select c.instructor_id, c.id, z.title, p.full_name
  into v_instructor_id, v_class_id, v_quiz_title, v_student_name
  from public.quizzes z
  join public.classes c on c.id = z.class_id
  join public.profiles p on p.id = new.student_id
  where z.id = new.quiz_id;

  if v_instructor_id is not null
    and public.notification_allowed(v_instructor_id, 'quiz_submitted') then
    insert into public.notifications (user_id, type, title, body, href, source_key)
    values (
      v_instructor_id, 'quiz_submitted', 'Quiz submitted',
      coalesce(v_student_name, 'A student') || ' submitted "' || v_quiz_title || '".',
      '/instructor/quizzes/' || new.quiz_id::text || '/results',
      'attempt-submitted:' || new.id::text
    )
    on conflict (source_key) do nothing;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- XP ("Phi") earned when an attempt is graded
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists xp integer not null default 0;
alter table public.profiles add column if not exists leaderboard_opt_in boolean not null default false;
alter table public.profiles add column if not exists leaderboard_name text;
alter table public.profiles add column if not exists leaderboard_joined_at timestamptz;

create index if not exists idx_profiles_leaderboard
  on public.profiles(leaderboard_opt_in, xp desc);

create or replace function public.award_attempt_xp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_points integer;
begin
  if old.submitted_at is not null or new.submitted_at is null then
    return new;
  end if;
  if new.score is null then
    return new;
  end if;

  -- 10 Phi per earned point, plus a 20 Phi completion bonus.
  v_points := greatest(0, round(new.score)::integer) * 10 + 20;

  update public.profiles
     set xp = xp + v_points
   where id = new.student_id;

  return new;
end;
$$;

drop trigger if exists attempts_award_xp on public.attempts;
create trigger attempts_award_xp
  after update of submitted_at on public.attempts
  for each row execute function public.award_attempt_xp();

-- ---------------------------------------------------------------------------
-- Option images
-- ---------------------------------------------------------------------------
alter table public.options add column if not exists image_url text;

-- ---------------------------------------------------------------------------
-- Grade release: immediate after submit, or when the instructor sends grades
-- ---------------------------------------------------------------------------
alter table public.quizzes add column if not exists grade_release text
  not null default 'immediate';
alter table public.quizzes add column if not exists grades_released_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'quizzes_grade_release_check'
  ) then
    alter table public.quizzes
      add constraint quizzes_grade_release_check
      check (grade_release in ('immediate', 'manual'));
  end if;
end;
$$;

create or replace function public.student_can_see_grade(p_quiz_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select q.grade_release = 'immediate' or q.grades_released_at is not null
      from public.quizzes q
      where q.id = p_quiz_id
    ),
    false
  );
$$;

revoke all on function public.student_can_see_grade(uuid) from public, anon;
grant execute on function public.student_can_see_grade(uuid) to authenticated;

-- Hide an unreleased score in the student submission summary.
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
      'id', a.id,
      'submitted_at', a.submitted_at,
      'score', case
        when public.student_can_see_grade(q.id) then a.score
        else null
      end
    ),
    'grade_released', public.student_can_see_grade(q.id),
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
  group by a.id, a.submitted_at, a.score, q.id, q.title;

  return v_result;
end;
$$;

revoke all on function public.get_student_quiz_submission_summary(uuid, uuid)
  from public, anon;
grant execute on function public.get_student_quiz_submission_summary(uuid, uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Class join requirements
-- ---------------------------------------------------------------------------
alter table public.classes add column if not exists required_fields jsonb
  not null default '[]'::jsonb;
alter table public.classes add column if not exists allowed_email_domains text[]
  not null default '{}';
alter table public.classes add column if not exists student_id_min bigint;
alter table public.classes add column if not exists student_id_max bigint;

alter table public.enrollments add column if not exists extra_info jsonb
  not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- Class details for students (instructors, creation date, enrollment count)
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
      where q.class_id = c.id and q.status in ('published', 'cancelled')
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
-- Global leaderboard (only accounts that opted in are visible)
-- ---------------------------------------------------------------------------
create or replace function public.get_leaderboard(p_limit integer default 100)
returns table (
  rank bigint,
  display_name text,
  xp integer,
  level integer,
  avatar_url text,
  is_current_user boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with ranked as (
    select
      p.id,
      coalesce(
        nullif(btrim(p.leaderboard_name), ''),
        'Anonymous Phi'
      ) as display_name,
      p.xp,
      -- Same curve as the app: 50 Phi per level, quadratic growth.
      floor(sqrt(greatest(p.xp, 0)::numeric / 50))::integer + 1 as level,
      p.avatar_url,
      row_number() over (order by p.xp desc, p.leaderboard_joined_at asc nulls last, p.id) as rank
    from public.profiles p
    where p.leaderboard_opt_in = true
  )
  select
    ranked.rank,
    ranked.display_name,
    ranked.xp,
    ranked.level,
    ranked.avatar_url,
    ranked.id = auth.uid()
  from ranked
  order by ranked.rank
  limit greatest(1, least(coalesce(p_limit, 100), 200));
$$;

revoke all on function public.get_leaderboard(integer) from public, anon;
grant execute on function public.get_leaderboard(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Quiz duplication / question import helpers (permission checked in the app)
-- ---------------------------------------------------------------------------
create or replace function public.duplicate_quiz_question(
  p_source_question_id uuid,
  p_target_quiz_id uuid,
  p_position integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new_question_id uuid;
  v_option record;
  v_new_option_id uuid;
  v_correct_option_id uuid;
begin
  -- Trusted server code calls this with no JWT; signed-in users must manage both quizzes.
  if auth.uid() is not null then
    if not public.is_quiz_instructor(p_target_quiz_id)
      or not public.is_question_instructor(p_source_question_id) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  end if;

  insert into public.questions (quiz_id, text, points, position, image_url)
  select p_target_quiz_id, q.text, q.points, p_position, q.image_url
  from public.questions q
  where q.id = p_source_question_id
  returning id into v_new_question_id;

  if v_new_question_id is null then
    raise exception 'Source question not found.';
  end if;

  for v_option in
    select id, text, position, image_url
    from public.options
    where question_id = p_source_question_id
    order by position
  loop
    insert into public.options (question_id, text, position, image_url)
    values (v_new_question_id, v_option.text, v_option.position, v_option.image_url)
    returning id into v_new_option_id;

    if exists (
      select 1 from public.correct_options co
      where co.question_id = p_source_question_id
        and co.option_id = v_option.id
    ) then
      v_correct_option_id := v_new_option_id;
    end if;
  end loop;

  if v_correct_option_id is not null then
    insert into public.correct_options (question_id, option_id)
    values (v_new_question_id, v_correct_option_id);
  end if;

  return v_new_question_id;
end;
$$;

revoke all on function public.duplicate_quiz_question(uuid, uuid, integer)
  from public, anon;
grant execute on function public.duplicate_quiz_question(uuid, uuid, integer)
  to authenticated;



-- --------------------------------------------------------------------------
-- Source: 05_phi_progression.sql
-- --------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- Phi progression: reward correct answers and fast answers, not only score.
--
-- Per graded attempt a student earns:
--   10  participation
--    6  per correct answer
--   40  accuracy  (share of the quiz points earned)
--   30  speed     (average share of time still left when a correct answer was
--                  given; answering correctly late gives less)
-- The level curve stays quadratic: level L starts at 50 * (L - 1)^2 Phi.
-- ---------------------------------------------------------------------------

create or replace function public.award_attempt_xp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total_points numeric := 0;
  v_correct_points numeric := 0;
  v_correct_count integer := 0;
  v_accuracy numeric := 0;
  v_speed numeric := 0;
  v_points integer := 0;
  v_seconds numeric := 1;
begin
  if old.submitted_at is not null or new.submitted_at is null then
    return new;
  end if;
  if new.score is null then
    return new;
  end if;

  select coalesce(sum(q.points), 0)
    into v_total_points
    from public.questions q
   where q.quiz_id = new.quiz_id;

  select coalesce(sum(q.points), 0), count(*)
    into v_correct_points, v_correct_count
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
    join public.questions q on q.id = a.question_id
   where a.attempt_id = new.id;

  v_seconds := greatest(
    1,
    extract(epoch from (new.ends_at - new.started_at))
  );

  -- Correct answers given early earn up to the full speed bonus.
  select coalesce(
           avg(
             greatest(
               0,
               least(
                 1,
                 1 - (
                   extract(epoch from (a.answered_at - new.started_at))
                   / v_seconds
                 )
               )
             )
           ),
           0
         )
    into v_speed
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
   where a.attempt_id = new.id;

  if v_total_points > 0 then
    v_accuracy := least(1, greatest(0, v_correct_points / v_total_points));
  end if;

  v_points :=
    10
    + v_correct_count * 6
    + round(v_accuracy * 40)
    + round(greatest(0, least(1, v_speed)) * 30);

  update public.profiles
     set xp = xp + greatest(0, v_points)
   where id = new.student_id;

  return new;
end;
$$;



-- --------------------------------------------------------------------------
-- Source: 06_phi_formula.sql
-- --------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- Phi progression, second pass.
--
-- A short quiz must still separate students, so the reward uses many factors:
--   * participation
--   * correct answers
--   * accuracy (share of points earned)
--   * speed (time left when each correct answer was given)
--   * consistency (share of the quiz that was answered)
--   * streak (longest run of correct answers)
--   * pace (answers per minute compared with the attempt length)
--   * a small per-attempt variation so equal answers do not always give
--     the same total.
-- The level curve stays quadratic: level L starts at 50 * (L - 1)^2 Phi.
-- ---------------------------------------------------------------------------

create or replace function public.award_attempt_xp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total_points numeric := 0;
  v_correct_points numeric := 0;
  v_correct_count integer := 0;
  v_answered_count integer := 0;
  v_question_count integer := 0;
  v_accuracy numeric := 0;
  v_speed numeric := 0;
  v_consistency numeric := 0;
  v_streak integer := 0;
  v_streak_ratio numeric := 0;
  v_pace numeric := 0;
  v_points integer := 0;
  v_seconds numeric := 1;
  v_used_seconds numeric := 1;
  v_answered_per_minute numeric := 0;
  v_jitter integer := 0;
begin
  if old.submitted_at is not null or new.submitted_at is null then
    return new;
  end if;
  if new.score is null then
    return new;
  end if;

  select coalesce(sum(q.points), 0), count(*)
    into v_total_points, v_question_count
    from public.questions q
   where q.quiz_id = new.quiz_id;

  select coalesce(sum(q.points), 0), count(*)
    into v_correct_points, v_correct_count
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
    join public.questions q on q.id = a.question_id
   where a.attempt_id = new.id;

  select count(*) into v_answered_count
    from public.answers a
   where a.attempt_id = new.id;

  v_seconds := greatest(
    1,
    extract(epoch from (new.ends_at - new.started_at))
  );
  v_used_seconds := greatest(
    1,
    extract(epoch from (coalesce(new.submitted_at, now()) - new.started_at))
  );

  -- Correct answers given early earn up to the full speed bonus.
  select coalesce(
           avg(
             greatest(
               0,
               least(
                 1,
                 1 - (
                   extract(epoch from (a.answered_at - new.started_at))
                   / v_seconds
                 )
               )
             )
           ),
           0
         )
    into v_speed
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
   where a.attempt_id = new.id;

  if v_total_points > 0 then
    v_accuracy := least(1, greatest(0, v_correct_points / v_total_points));
  end if;

  if v_question_count > 0 then
    v_consistency := least(1, v_answered_count::numeric / v_question_count);
  end if;

  v_answered_per_minute := v_answered_count / (v_used_seconds / 60);
  -- Four answers per minute earns the full pace bonus.
  v_pace := least(1, greatest(0, v_answered_per_minute / 4));

  -- Longest run of correct answers, in the order the answers were given.
  with ordered as (
    select a.question_id,
           a.answered_at,
           exists (
             select 1 from public.correct_options co
              where co.question_id = a.question_id
                and co.option_id = a.option_id
           ) as is_right
      from public.answers a
     where a.attempt_id = new.id
  ),
  grouped as (
    select is_right,
           row_number() over (order by answered_at, question_id)
             - row_number() over (
                 partition by is_right order by answered_at, question_id
               ) as run_key
      from ordered
  ),
  runs as (
    select count(*) as run_length
      from grouped
     where is_right
     group by run_key
  )
  select coalesce(max(run_length), 0) into v_streak from runs;

  if v_question_count > 0 then
    v_streak_ratio := least(1, v_streak::numeric / v_question_count);
  end if;

  -- Small variation so two students with the same answers differ.
  v_jitter :=
    abs(('x' || substr(md5(new.id::text), 1, 8))::bit(32)::bigint % 9)::integer;

  v_points :=
    10
    + v_correct_count * 5
    + round(v_accuracy * 30)
    + round(greatest(0, least(1, v_speed)) * 25)
    + round(v_consistency * 10)
    + round(v_streak_ratio * 10)
    + round(v_pace * 10)
    + v_jitter;

  update public.profiles
     set xp = xp + greatest(0, v_points)
   where id = new.student_id;

  return new;
end;
$$;



-- --------------------------------------------------------------------------
-- Source: 07_grade_release_xp.sql
-- --------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- Grade release also controls Phi (XP).
--
-- A student must not earn Phi before the instructor releases the grade.
-- Immediate quizzes keep the old behavior. Manual quizzes earn Phi only
-- when grades_released_at is set.
--
-- Run this in the PostgreSQL.
-- ---------------------------------------------------------------------------

alter table public.attempts
  add column if not exists xp_awarded_at timestamptz;

-- Choices may be image-only, so option text is optional.
alter table public.options
  alter column text drop not null;

-- Attempts submitted before this migration already earned Phi under the
-- old trigger, so mark them awarded. New manual attempts start with
-- xp_awarded_at null and earn Phi only when grades are released.
update public.attempts
   set xp_awarded_at = submitted_at
 where submitted_at is not null
   and score is not null
   and xp_awarded_at is null;

create or replace function public.award_attempt_xp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_grade_visible boolean := false;
  v_total_points numeric := 0;
  v_correct_points numeric := 0;
  v_correct_count integer := 0;
  v_answered_count integer := 0;
  v_question_count integer := 0;
  v_accuracy numeric := 0;
  v_speed numeric := 0;
  v_consistency numeric := 0;
  v_streak integer := 0;
  v_streak_ratio numeric := 0;
  v_pace numeric := 0;
  v_points integer := 0;
  v_seconds numeric := 1;
  v_used_seconds numeric := 1;
  v_answered_per_minute numeric := 0;
  v_jitter integer := 0;
begin
  -- Award only once the attempt is submitted and the grade is visible.
  -- This covers both the first submit (immediate grades) and the later
  -- touch on an already-submitted attempt when grades are released.
  if new.submitted_at is null then
    return new;
  end if;
  if new.score is null or new.xp_awarded_at is not null then
    return new;
  end if;

  select q.grade_release = 'immediate' or q.grades_released_at is not null
    into v_grade_visible
    from public.quizzes q
   where q.id = new.quiz_id;

  if not coalesce(v_grade_visible, false) then
    return new;
  end if;

  select coalesce(sum(q.points), 0), count(*)
    into v_total_points, v_question_count
    from public.questions q
   where q.quiz_id = new.quiz_id;

  select coalesce(sum(q.points), 0), count(*)
    into v_correct_points, v_correct_count
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
    join public.questions q on q.id = a.question_id
   where a.attempt_id = new.id;

  select count(*) into v_answered_count
    from public.answers a
   where a.attempt_id = new.id;

  v_seconds := greatest(
    1,
    extract(epoch from (new.ends_at - new.started_at))
  );
  v_used_seconds := greatest(
    1,
    extract(epoch from (coalesce(new.submitted_at, now()) - new.started_at))
  );

  select coalesce(
           avg(
             greatest(
               0,
               least(
                 1,
                 1 - (
                   extract(epoch from (a.answered_at - new.started_at))
                   / v_seconds
                 )
               )
             )
           ),
           0
         )
    into v_speed
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
   where a.attempt_id = new.id;

  if v_total_points > 0 then
    v_accuracy := least(1, greatest(0, v_correct_points / v_total_points));
  end if;

  if v_question_count > 0 then
    v_consistency := least(1, v_answered_count::numeric / v_question_count);
  end if;

  v_answered_per_minute := v_answered_count / (v_used_seconds / 60);
  v_pace := least(1, greatest(0, v_answered_per_minute / 4));

  with ordered as (
    select a.question_id,
           a.answered_at,
           exists (
             select 1 from public.correct_options co
              where co.question_id = a.question_id
                and co.option_id = a.option_id
           ) as is_right
      from public.answers a
     where a.attempt_id = new.id
  ),
  grouped as (
    select is_right,
           row_number() over (order by answered_at, question_id)
             - row_number() over (
                 partition by is_right order by answered_at, question_id
               ) as run_key
      from ordered
  ),
  runs as (
    select count(*) as run_length
      from grouped
     where is_right
     group by run_key
  )
  select coalesce(max(run_length), 0) into v_streak from runs;

  if v_question_count > 0 then
    v_streak_ratio := least(1, v_streak::numeric / v_question_count);
  end if;

  v_jitter :=
    abs(('x' || substr(md5(new.id::text), 1, 8))::bit(32)::bigint % 9)::integer;

  v_points :=
    10
    + v_correct_count * 5
    + round(v_accuracy * 30)
    + round(greatest(0, least(1, v_speed)) * 25)
    + round(v_consistency * 10)
    + round(v_streak_ratio * 10)
    + round(v_pace * 10)
    + v_jitter;

  update public.profiles
     set xp = xp + greatest(0, v_points)
   where id = new.student_id;

  update public.attempts
     set xp_awarded_at = clock_timestamp()
   where id = new.id;

  return new;
end;
$$;

drop trigger if exists attempts_award_xp on public.attempts;
create trigger attempts_award_xp
  after update of submitted_at on public.attempts
  for each row execute function public.award_attempt_xp();



-- --------------------------------------------------------------------------
-- Source: 08_correct_answer_change.sql
-- --------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- Instructors may change the correct option for a question after attempts
-- exist (during or after the quiz). Changing it re-scores every submitted
-- attempt for that quiz and adjusts Phi (XP) for attempts that already
-- earned it, so profiles stay correct and no Phi is awarded twice.
--
-- Run this in the PostgreSQL.
-- ---------------------------------------------------------------------------

-- Record exactly how much Phi each submitted attempt earned. New awards
-- fill this in. Existing awarded attempts are backfilled from the current
-- formula in the application migration step (see 08 notes at the end).
alter table public.attempts
  add column if not exists xp_awarded int not null default 0;

-- Allowlist correct_options writes in the quiz content guard: an instructor
-- changing only which option is correct stays allowed after attempts exist.
-- All other content changes remain locked.
CREATE OR REPLACE FUNCTION public.guard_quiz_content_before_attempt()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_quiz_id uuid;
  v_question_id uuid;
  v_quiz_exists boolean;
begin
  if tg_table_name = 'quizzes' then
    v_quiz_id := old.id;
  elsif tg_table_name = 'questions' then
    if tg_op = 'UPDATE' and new.quiz_id is distinct from old.quiz_id then
      raise exception 'A question cannot be moved between quizzes.';
    end if;
    v_quiz_id := case when tg_op = 'DELETE' then old.quiz_id else new.quiz_id end;
  elsif tg_table_name = 'options' then
    if tg_op = 'UPDATE' and new.question_id is distinct from old.question_id then
      raise exception 'An answer option cannot be moved between questions.';
    end if;
    v_question_id := case when tg_op = 'DELETE' then old.question_id else new.question_id end;
    select q.quiz_id into v_quiz_id from public.questions q where q.id = v_question_id;
  else
    if tg_op = 'UPDATE' and new.question_id is distinct from old.question_id then
      raise exception 'A correct option cannot be moved between questions.';
    end if;
    v_question_id := case when tg_op = 'DELETE' then old.question_id else new.question_id end;
    select q.quiz_id into v_quiz_id from public.questions q where q.id = v_question_id;
  end if;

  perform 1 from public.quizzes z where z.id = v_quiz_id for update;
  v_quiz_exists := found;

  if not v_quiz_exists then
    if tg_op = 'DELETE' then
      return old;
    end if;
    raise exception 'The quiz no longer exists.';
  end if;

  if tg_table_name = 'quizzes' and tg_op = 'DELETE' then
    if exists (select 1 from public.attempts a where a.quiz_id = v_quiz_id) then
      if old.status <> 'published'
        or old.start_at + make_interval(mins => old.join_window_minutes + old.duration_minutes) > clock_timestamp()
      then
        raise exception 'A quiz with attempts can only be deleted after it has finished.';
      end if;
      if exists (
        select 1 from public.attempts a
         where a.quiz_id = v_quiz_id and a.submitted_at is null and a.ends_at > clock_timestamp()
      ) then
        raise exception 'A quiz cannot be deleted while a student attempt is active.';
      end if;
    end if;
  elsif exists (select 1 from public.attempts a where a.quiz_id = v_quiz_id) then
    if tg_table_name = 'correct_options' and tg_op = 'UPDATE' then
      if new.question_id is distinct from old.question_id then
        raise exception 'Quiz content is locked after an attempt has started.';
      end if;
      if not exists (
        select 1 from public.options o
         where o.id = new.option_id and o.question_id = new.question_id
      ) then
        raise exception 'Quiz content is locked after an attempt has started.';
      end if;
      return new;
    end if;
    if tg_table_name = 'quizzes' and tg_op = 'UPDATE' then
      if new.class_id is not distinct from old.class_id
        and new.title is not distinct from old.title
        and new.start_at is not distinct from old.start_at
        and new.duration_minutes is not distinct from old.duration_minutes
        and new.shuffle_questions is not distinct from old.shuffle_questions
        and new.shuffle_options is not distinct from old.shuffle_options
        and new.one_per_page is not distinct from old.one_per_page
        and new.status is not distinct from old.status
        and new.created_at is not distinct from old.created_at
      then
        return new;
      end if;
    end if;
    raise exception 'Quiz content is locked after an attempt has started.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

-- ---------------------------------------------------------------------------
-- Phi (XP) now records what it awarded, and a re-score can fix it exactly.
--
-- award_attempt_xp() stores the amount it adds in attempts.xp_awarded.
-- recompute_attempt_xp() removes that stored amount and adds the amount
-- computed under the new answer key. Attempts awarded before this file
-- have xp_awarded = 0; the migration step backfills them from the stored
-- formula value so the first correction after this file is also exact.
-- ---------------------------------------------------------------------------

create or replace function public.award_attempt_xp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_grade_visible boolean := false;
  v_total_points numeric := 0;
  v_correct_points numeric := 0;
  v_correct_count integer := 0;
  v_answered_count integer := 0;
  v_question_count integer := 0;
  v_accuracy numeric := 0;
  v_speed numeric := 0;
  v_consistency numeric := 0;
  v_streak integer := 0;
  v_streak_ratio numeric := 0;
  v_pace numeric := 0;
  v_points integer := 0;
  v_seconds numeric := 1;
  v_used_seconds numeric := 1;
  v_answered_per_minute numeric := 0;
  v_jitter integer := 0;
begin
  -- Award only once the attempt is submitted and the grade is visible.
  -- This covers both the first submit (immediate grades) and the later
  -- touch on an already-submitted attempt when grades are released.
  if new.submitted_at is null then
    return new;
  end if;
  if new.score is null or new.xp_awarded_at is not null then
    return new;
  end if;

  select q.grade_release = 'immediate' or q.grades_released_at is not null
    into v_grade_visible
    from public.quizzes q
   where q.id = new.quiz_id;

  if not coalesce(v_grade_visible, false) then
    return new;
  end if;

  select coalesce(sum(q.points), 0), count(*)
    into v_total_points, v_question_count
    from public.questions q
   where q.quiz_id = new.quiz_id;

  select coalesce(sum(q.points), 0), count(*)
    into v_correct_points, v_correct_count
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
    join public.questions q on q.id = a.question_id
   where a.attempt_id = new.id;

  select count(*) into v_answered_count
    from public.answers a
   where a.attempt_id = new.id;

  v_seconds := greatest(
    1,
    extract(epoch from (new.ends_at - new.started_at))
  );
  v_used_seconds := greatest(
    1,
    extract(epoch from (coalesce(new.submitted_at, now()) - new.started_at))
  );

  select coalesce(
           avg(
             greatest(
               0,
               least(
                 1,
                 1 - (
                   extract(epoch from (a.answered_at - new.started_at))
                   / v_seconds
                 )
               )
             )
           ),
           0
         )
    into v_speed
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
   where a.attempt_id = new.id;

  if v_total_points > 0 then
    v_accuracy := least(1, greatest(0, v_correct_points / v_total_points));
  end if;

  if v_question_count > 0 then
    v_consistency := least(1, v_answered_count::numeric / v_question_count);
  end if;

  v_answered_per_minute := v_answered_count / (v_used_seconds / 60);
  v_pace := least(1, greatest(0, v_answered_per_minute / 4));

  with ordered as (
    select a.question_id,
           a.answered_at,
           exists (
             select 1 from public.correct_options co
              where co.question_id = a.question_id
                and co.option_id = a.option_id
           ) as is_right
      from public.answers a
     where a.attempt_id = new.id
  ),
  grouped as (
    select is_right,
           row_number() over (order by answered_at, question_id)
             - row_number() over (
                 partition by is_right order by answered_at, question_id
               ) as run_key
      from ordered
  ),
  runs as (
    select count(*) as run_length
      from grouped
     where is_right
     group by run_key
  )
  select coalesce(max(run_length), 0) into v_streak from runs;

  if v_question_count > 0 then
    v_streak_ratio := least(1, v_streak::numeric / v_question_count);
  end if;

  v_jitter :=
    abs(('x' || substr(md5(new.id::text), 1, 8))::bit(32)::bigint % 9)::integer;

  v_points :=
    10
    + v_correct_count * 5
    + round(v_accuracy * 30)
    + round(greatest(0, least(1, v_speed)) * 25)
    + round(v_consistency * 10)
    + round(v_streak_ratio * 10)
    + round(v_pace * 10)
    + v_jitter;

  v_points := greatest(0, v_points);

  update public.profiles
     set xp = xp + v_points
   where id = new.student_id;

  update public.attempts
     set xp_awarded_at = clock_timestamp(),
         xp_awarded = v_points
   where id = new.id;

  return new;
end;
$$;

drop trigger if exists attempts_award_xp on public.attempts;
create trigger attempts_award_xp
  after update of submitted_at on public.attempts
  for each row execute function public.award_attempt_xp();

-- Re-score one already-awarded submitted attempt under the current answer
-- key: take back the Phi stored for it, then add the new amount. Attempts
-- that never earned Phi (grade still hidden) are left for the release step.
create or replace function public.recompute_attempt_xp(p_attempt_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts%rowtype;
  v_grade_visible boolean := false;
  v_total_points numeric := 0;
  v_correct_points numeric := 0;
  v_correct_count integer := 0;
  v_answered_count integer := 0;
  v_question_count integer := 0;
  v_accuracy numeric := 0;
  v_speed numeric := 0;
  v_consistency numeric := 0;
  v_streak integer := 0;
  v_streak_ratio numeric := 0;
  v_pace numeric := 0;
  v_points integer := 0;
  v_seconds numeric := 1;
  v_used_seconds numeric := 1;
  v_answered_per_minute numeric := 0;
  v_jitter integer := 0;
begin
  select *
    into v_attempt
    from public.attempts a
   where a.id = p_attempt_id
   for update;

  if not found or v_attempt.submitted_at is null or v_attempt.score is null then
    return;
  end if;

  -- No Phi was earned while the grade is hidden, so there is nothing to fix.
  if v_attempt.xp_awarded_at is null then
    return;
  end if;

  select q.grade_release = 'immediate' or q.grades_released_at is not null
    into v_grade_visible
    from public.quizzes q
   where q.id = v_attempt.quiz_id;

  if not coalesce(v_grade_visible, false) then
    return;
  end if;

  select coalesce(sum(q.points), 0), count(*)
    into v_total_points, v_question_count
    from public.questions q
   where q.quiz_id = v_attempt.quiz_id;

  select coalesce(sum(q.points), 0), count(*)
    into v_correct_points, v_correct_count
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
    join public.questions q on q.id = a.question_id
   where a.attempt_id = v_attempt.id;

  select count(*) into v_answered_count
    from public.answers a
   where a.attempt_id = v_attempt.id;

  v_seconds := greatest(
    1,
    extract(epoch from (v_attempt.ends_at - v_attempt.started_at))
  );
  v_used_seconds := greatest(
    1,
    extract(epoch from (coalesce(v_attempt.submitted_at, now()) - v_attempt.started_at))
  );

  select coalesce(
           avg(
             greatest(
               0,
               least(
                 1,
                 1 - (
                   extract(epoch from (a.answered_at - v_attempt.started_at))
                   / v_seconds
                 )
               )
             )
           ),
           0
         )
    into v_speed
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
   where a.attempt_id = v_attempt.id;

  if v_total_points > 0 then
    v_accuracy := least(1, greatest(0, v_correct_points / v_total_points));
  end if;

  if v_question_count > 0 then
    v_consistency := least(1, v_answered_count::numeric / v_question_count);
  end if;

  v_answered_per_minute := v_answered_count / (v_used_seconds / 60);
  v_pace := least(1, greatest(0, v_answered_per_minute / 4));

  with ordered as (
    select a.question_id,
           a.answered_at,
           exists (
             select 1 from public.correct_options co
              where co.question_id = a.question_id
                and co.option_id = a.option_id
           ) as is_right
      from public.answers a
     where a.attempt_id = v_attempt.id
  ),
  grouped as (
    select is_right,
           row_number() over (order by answered_at, question_id)
             - row_number() over (
                 partition by is_right order by answered_at, question_id
               ) as run_key
      from ordered
  ),
  runs as (
    select count(*) as run_length
      from grouped
     where is_right
     group by run_key
  )
  select coalesce(max(run_length), 0) into v_streak from runs;

  if v_question_count > 0 then
    v_streak_ratio := least(1, v_streak::numeric / v_question_count);
  end if;

  v_jitter :=
    abs(('x' || substr(md5(v_attempt.id::text), 1, 8))::bit(32)::bigint % 9)::integer;

  v_points :=
    10
    + v_correct_count * 5
    + round(v_accuracy * 30)
    + round(greatest(0, least(1, v_speed)) * 25)
    + round(v_consistency * 10)
    + round(v_streak_ratio * 10)
    + round(v_pace * 10)
    + v_jitter;

  v_points := greatest(0, v_points);

  update public.profiles
     set xp = greatest(0, xp - v_attempt.xp_awarded + v_points)
   where id = v_attempt.student_id;

  update public.attempts
     set xp_awarded = v_points
   where id = v_attempt.id;
end;
$$;

revoke all on function public.recompute_attempt_xp(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Backfill for attempts awarded before xp_awarded existed.
--
-- Each such attempt earned Phi under the formula in award_attempt_xp() at
-- submit time. Compute that same amount now (the answers and answer key
-- have not changed since submit for these rows) and store it, without
-- touching profile totals. This runs once; the guard keeps it idempotent.
-- ---------------------------------------------------------------------------

do $$
declare
  v_attempt public.attempts%rowtype;
  v_total_points numeric := 0;
  v_correct_points numeric := 0;
  v_correct_count integer := 0;
  v_answered_count integer := 0;
  v_question_count integer := 0;
  v_accuracy numeric := 0;
  v_speed numeric := 0;
  v_consistency numeric := 0;
  v_streak integer := 0;
  v_streak_ratio numeric := 0;
  v_pace numeric := 0;
  v_points integer := 0;
  v_seconds numeric := 1;
  v_used_seconds numeric := 1;
  v_answered_per_minute numeric := 0;
  v_jitter integer := 0;
begin
  for v_attempt in
    select *
      from public.attempts a
     where a.submitted_at is not null
       and a.score is not null
       and a.xp_awarded_at is not null
       and a.xp_awarded = 0
  loop
    select coalesce(sum(q.points), 0), count(*)
      into v_total_points, v_question_count
      from public.questions q
     where q.quiz_id = v_attempt.quiz_id;

    select coalesce(sum(q.points), 0), count(*)
      into v_correct_points, v_correct_count
      from public.answers a
      join public.correct_options co
        on co.question_id = a.question_id
       and co.option_id = a.option_id
      join public.questions q on q.id = a.question_id
     where a.attempt_id = v_attempt.id;

    select count(*) into v_answered_count
      from public.answers a
     where a.attempt_id = v_attempt.id;

    v_seconds := greatest(
      1,
      extract(epoch from (v_attempt.ends_at - v_attempt.started_at))
    );
    v_used_seconds := greatest(
      1,
      extract(epoch from (coalesce(v_attempt.submitted_at, now()) - v_attempt.started_at))
    );

    select coalesce(
             avg(
               greatest(
                 0,
                 least(
                   1,
                   1 - (
                     extract(epoch from (a.answered_at - v_attempt.started_at))
                     / v_seconds
                   )
                 )
               )
             ),
             0
           )
      into v_speed
      from public.answers a
      join public.correct_options co
        on co.question_id = a.question_id
       and co.option_id = a.option_id
     where a.attempt_id = v_attempt.id;

    if v_total_points > 0 then
      v_accuracy := least(1, greatest(0, v_correct_points / v_total_points));
    end if;

    if v_question_count > 0 then
      v_consistency := least(1, v_answered_count::numeric / v_question_count);
    end if;

    v_answered_per_minute := v_answered_count / (v_used_seconds / 60);
    v_pace := least(1, greatest(0, v_answered_per_minute / 4));

    with ordered as (
      select a.question_id,
             a.answered_at,
             exists (
               select 1 from public.correct_options co
                where co.question_id = a.question_id
                  and co.option_id = a.option_id
             ) as is_right
        from public.answers a
       where a.attempt_id = v_attempt.id
    ),
    grouped as (
      select is_right,
             row_number() over (order by answered_at, question_id)
               - row_number() over (
                   partition by is_right order by answered_at, question_id
                 ) as run_key
        from ordered
    ),
    runs as (
      select count(*) as run_length
        from grouped
       where is_right
       group by run_key
    )
    select coalesce(max(run_length), 0) into v_streak from runs;

    if v_question_count > 0 then
      v_streak_ratio := least(1, v_streak::numeric / v_question_count);
    end if;

    v_jitter :=
      abs(('x' || substr(md5(v_attempt.id::text), 1, 8))::bit(32)::bigint % 9)::integer;

    v_points :=
      10
      + v_correct_count * 5
      + round(v_accuracy * 30)
      + round(greatest(0, least(1, v_speed)) * 25)
      + round(v_consistency * 10)
      + round(v_streak_ratio * 10)
      + round(v_pace * 10)
      + v_jitter;

    update public.attempts
       set xp_awarded = greatest(0, v_points)
     where id = v_attempt.id;
  end loop;
end;
$$;



-- --------------------------------------------------------------------------
-- Source: 09_cancel_question.sql
-- --------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- Cancel a question entirely. A cancelled question stays in the quiz record
-- (so answers keep their history), but it does not count: students no longer
-- see it, it gives no points at submit, it is left out of every total, and
-- Phi is calculated without it. Cancelling or restoring a question
-- re-scores submitted attempts and fixes Phi, like changing the answer key.
-- Instructors can restore a cancelled question from the quiz builder.
-- Run this in the PostgreSQL.
-- ---------------------------------------------------------------------------

alter table public.questions
  add column if not exists cancelled_at timestamptz;

CREATE OR REPLACE FUNCTION public.guard_quiz_content_before_attempt()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_quiz_id uuid;
  v_question_id uuid;
  v_quiz_exists boolean;
begin
  if tg_table_name = 'quizzes' then
    v_quiz_id := old.id;
  elsif tg_table_name = 'questions' then
    if tg_op = 'UPDATE' and new.quiz_id is distinct from old.quiz_id then
      raise exception 'A question cannot be moved between quizzes.';
    end if;
    v_quiz_id := case when tg_op = 'DELETE' then old.quiz_id else new.quiz_id end;
  elsif tg_table_name = 'options' then
    if tg_op = 'UPDATE' and new.question_id is distinct from old.question_id then
      raise exception 'An answer option cannot be moved between questions.';
    end if;
    v_question_id := case when tg_op = 'DELETE' then old.question_id else new.question_id end;
    select q.quiz_id into v_quiz_id from public.questions q where q.id = v_question_id;
  else
    if tg_op = 'UPDATE' and new.question_id is distinct from old.question_id then
      raise exception 'A correct option cannot be moved between questions.';
    end if;
    v_question_id := case when tg_op = 'DELETE' then old.question_id else new.question_id end;
    select q.quiz_id into v_quiz_id from public.questions q where q.id = v_question_id;
  end if;

  perform 1 from public.quizzes z where z.id = v_quiz_id for update;
  v_quiz_exists := found;

  if not v_quiz_exists then
    if tg_op = 'DELETE' then
      return old;
    end if;
    raise exception 'The quiz no longer exists.';
  end if;

  if tg_table_name = 'quizzes' and tg_op = 'DELETE' then
    if exists (select 1 from public.attempts a where a.quiz_id = v_quiz_id) then
      if old.status <> 'published'
        or old.start_at + make_interval(mins => old.join_window_minutes + old.duration_minutes) > clock_timestamp()
      then
        raise exception 'A quiz with attempts can only be deleted after it has finished.';
      end if;
      if exists (
        select 1 from public.attempts a
         where a.quiz_id = v_quiz_id and a.submitted_at is null and a.ends_at > clock_timestamp()
      ) then
        raise exception 'A quiz cannot be deleted while a student attempt is active.';
      end if;
    end if;
  elsif exists (select 1 from public.attempts a where a.quiz_id = v_quiz_id) then
    if tg_table_name = 'correct_options' and tg_op = 'UPDATE' then
      if new.question_id is distinct from old.question_id then
        raise exception 'Quiz content is locked after an attempt has started.';
      end if;
      if not exists (
        select 1 from public.options o
         where o.id = new.option_id and o.question_id = new.question_id
      ) then
        raise exception 'Quiz content is locked after an attempt has started.';
      end if;
      return new;
    end if;
    if tg_table_name = 'questions' and tg_op = 'UPDATE' then
      if new.quiz_id is not distinct from old.quiz_id
        and new.text is not distinct from old.text
        and new.points is not distinct from old.points
        and new.position is not distinct from old.position
        and new.image_url is not distinct from old.image_url
      then
        return new;
      end if;
    end if;
    if tg_table_name = 'quizzes' and tg_op = 'UPDATE' then
      if new.class_id is not distinct from old.class_id
        and new.title is not distinct from old.title
        and new.start_at is not distinct from old.start_at
        and new.duration_minutes is not distinct from old.duration_minutes
        and new.shuffle_questions is not distinct from old.shuffle_questions
        and new.shuffle_options is not distinct from old.shuffle_options
        and new.one_per_page is not distinct from old.one_per_page
        and new.status is not distinct from old.status
        and new.created_at is not distinct from old.created_at
      then
        return new;
      end if;
    end if;
    raise exception 'Quiz content is locked after an attempt has started.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_quiz_attempt(p_attempt_id uuid)
 RETURNS TABLE(attempt_id uuid, submitted_at timestamp with time zone, score numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      on q.id = a.question_id and q.cancelled_at is null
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
$function$;

CREATE OR REPLACE FUNCTION public.submit_expired_quiz_attempts()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      left join public.questions q on q.id = ans.question_id and q.quiz_id = e.quiz_id and q.cancelled_at is null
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
$function$;

CREATE OR REPLACE FUNCTION public.get_student_quiz_attempt_data(p_quiz_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
      where question.quiz_id = p_quiz_id and question.cancelled_at is null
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
$function$;

CREATE OR REPLACE FUNCTION public.get_student_quiz_submission_summary(p_quiz_id uuid, p_attempt_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
      'id', a.id,
      'submitted_at', a.submitted_at,
      'score', case
        when public.student_can_see_grade(q.id) then a.score
        else null
      end
    ),
    'grade_released', public.student_can_see_grade(q.id),
    'quiz_title', q.title,
    'total_points', coalesce(sum(question.points), 0)
  )
  into v_result
  from public.attempts as a
  join public.quizzes as q on q.id = a.quiz_id
  left join public.questions as question on question.quiz_id = q.id and question.cancelled_at is null
  where a.id = p_attempt_id
    and a.quiz_id = p_quiz_id
    and a.student_id = v_user_id
  group by a.id, a.submitted_at, a.score, q.id, q.title;

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_instructor_quiz_analytics(p_quiz_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  where q.quiz_id = p_quiz_id and q.cancelled_at is null;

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
    where q.quiz_id = p_quiz_id and q.cancelled_at is null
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
$function$;

CREATE OR REPLACE FUNCTION public.award_attempt_xp()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_grade_visible boolean := false;
  v_total_points numeric := 0;
  v_correct_points numeric := 0;
  v_correct_count integer := 0;
  v_answered_count integer := 0;
  v_question_count integer := 0;
  v_accuracy numeric := 0;
  v_speed numeric := 0;
  v_consistency numeric := 0;
  v_streak integer := 0;
  v_streak_ratio numeric := 0;
  v_pace numeric := 0;
  v_points integer := 0;
  v_seconds numeric := 1;
  v_used_seconds numeric := 1;
  v_answered_per_minute numeric := 0;
  v_jitter integer := 0;
begin
  -- Award only once the attempt is submitted and the grade is visible.
  -- This covers both the first submit (immediate grades) and the later
  -- touch on an already-submitted attempt when grades are released.
  if new.submitted_at is null then
    return new;
  end if;
  if new.score is null or new.xp_awarded_at is not null then
    return new;
  end if;

  select q.grade_release = 'immediate' or q.grades_released_at is not null
    into v_grade_visible
    from public.quizzes q
   where q.id = new.quiz_id;

  if not coalesce(v_grade_visible, false) then
    return new;
  end if;

  select coalesce(sum(q.points), 0), count(*)
    into v_total_points, v_question_count
    from public.questions q
   where q.quiz_id = new.quiz_id and q.cancelled_at is null;

  select coalesce(sum(q.points), 0), count(*)
    into v_correct_points, v_correct_count
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
    join public.questions q on q.id = a.question_id and q.cancelled_at is null
   where a.attempt_id = new.id;

  select count(*) into v_answered_count
    from public.answers a
   where a.attempt_id = new.id
     and exists (select 1 from public.questions q where q.id = a.question_id and q.cancelled_at is null);

  v_seconds := greatest(
    1,
    extract(epoch from (new.ends_at - new.started_at))
  );
  v_used_seconds := greatest(
    1,
    extract(epoch from (coalesce(new.submitted_at, now()) - new.started_at))
  );

  select coalesce(
           avg(
             greatest(
               0,
               least(
                 1,
                 1 - (
                   extract(epoch from (a.answered_at - new.started_at))
                   / v_seconds
                 )
               )
             )
           ),
           0
         )
    into v_speed
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
    join public.questions q on q.id = a.question_id and q.cancelled_at is null
   where a.attempt_id = new.id;

  if v_total_points > 0 then
    v_accuracy := least(1, greatest(0, v_correct_points / v_total_points));
  end if;

  if v_question_count > 0 then
    v_consistency := least(1, v_answered_count::numeric / v_question_count);
  end if;

  v_answered_per_minute := v_answered_count / (v_used_seconds / 60);
  v_pace := least(1, greatest(0, v_answered_per_minute / 4));

  with ordered as (
    select a.question_id,
           a.answered_at,
           exists (
             select 1 from public.correct_options co
              where co.question_id = a.question_id
                and co.option_id = a.option_id
           ) as is_right
      from public.answers a
     where a.attempt_id = new.id
       and exists (select 1 from public.questions q where q.id = a.question_id and q.cancelled_at is null)
  ),
  grouped as (
    select is_right,
           row_number() over (order by answered_at, question_id)
             - row_number() over (
                 partition by is_right order by answered_at, question_id
               ) as run_key
      from ordered
  ),
  runs as (
    select count(*) as run_length
      from grouped
     where is_right
     group by run_key
  )
  select coalesce(max(run_length), 0) into v_streak from runs;

  if v_question_count > 0 then
    v_streak_ratio := least(1, v_streak::numeric / v_question_count);
  end if;

  v_jitter :=
    abs(('x' || substr(md5(new.id::text), 1, 8))::bit(32)::bigint % 9)::integer;

  v_points :=
    10
    + v_correct_count * 5
    + round(v_accuracy * 30)
    + round(greatest(0, least(1, v_speed)) * 25)
    + round(v_consistency * 10)
    + round(v_streak_ratio * 10)
    + round(v_pace * 10)
    + v_jitter;

  v_points := greatest(0, v_points);

  update public.profiles
     set xp = xp + v_points
   where id = new.student_id;

  update public.attempts
     set xp_awarded_at = clock_timestamp(),
         xp_awarded = v_points
   where id = new.id;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.recompute_attempt_xp(p_attempt_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_attempt public.attempts%rowtype;
  v_grade_visible boolean := false;
  v_total_points numeric := 0;
  v_correct_points numeric := 0;
  v_correct_count integer := 0;
  v_answered_count integer := 0;
  v_question_count integer := 0;
  v_accuracy numeric := 0;
  v_speed numeric := 0;
  v_consistency numeric := 0;
  v_streak integer := 0;
  v_streak_ratio numeric := 0;
  v_pace numeric := 0;
  v_points integer := 0;
  v_seconds numeric := 1;
  v_used_seconds numeric := 1;
  v_answered_per_minute numeric := 0;
  v_jitter integer := 0;
begin
  select *
    into v_attempt
    from public.attempts a
   where a.id = p_attempt_id
   for update;

  if not found or v_attempt.submitted_at is null or v_attempt.score is null then
    return;
  end if;

  -- No Phi was earned while the grade is hidden, so there is nothing to fix.
  if v_attempt.xp_awarded_at is null then
    return;
  end if;

  select q.grade_release = 'immediate' or q.grades_released_at is not null
    into v_grade_visible
    from public.quizzes q
   where q.id = v_attempt.quiz_id;

  if not coalesce(v_grade_visible, false) then
    return;
  end if;

  select coalesce(sum(q.points), 0), count(*)
    into v_total_points, v_question_count
    from public.questions q
   where q.quiz_id = v_attempt.quiz_id and q.cancelled_at is null;

  select coalesce(sum(q.points), 0), count(*)
    into v_correct_points, v_correct_count
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
    join public.questions q on q.id = a.question_id and q.cancelled_at is null
   where a.attempt_id = v_attempt.id;

  select count(*) into v_answered_count
    from public.answers a
   where a.attempt_id = v_attempt.id
     and exists (select 1 from public.questions q where q.id = a.question_id and q.cancelled_at is null);

  v_seconds := greatest(
    1,
    extract(epoch from (v_attempt.ends_at - v_attempt.started_at))
  );
  v_used_seconds := greatest(
    1,
    extract(epoch from (coalesce(v_attempt.submitted_at, now()) - v_attempt.started_at))
  );

  select coalesce(
           avg(
             greatest(
               0,
               least(
                 1,
                 1 - (
                   extract(epoch from (a.answered_at - v_attempt.started_at))
                   / v_seconds
                 )
               )
             )
           ),
           0
         )
    into v_speed
    from public.answers a
    join public.correct_options co
      on co.question_id = a.question_id
     and co.option_id = a.option_id
    join public.questions q on q.id = a.question_id and q.cancelled_at is null
   where a.attempt_id = v_attempt.id;

  if v_total_points > 0 then
    v_accuracy := least(1, greatest(0, v_correct_points / v_total_points));
  end if;

  if v_question_count > 0 then
    v_consistency := least(1, v_answered_count::numeric / v_question_count);
  end if;

  v_answered_per_minute := v_answered_count / (v_used_seconds / 60);
  v_pace := least(1, greatest(0, v_answered_per_minute / 4));

  with ordered as (
    select a.question_id,
           a.answered_at,
           exists (
             select 1 from public.correct_options co
              where co.question_id = a.question_id
                and co.option_id = a.option_id
           ) as is_right
      from public.answers a
     where a.attempt_id = v_attempt.id
       and exists (select 1 from public.questions q where q.id = a.question_id and q.cancelled_at is null)
  ),
  grouped as (
    select is_right,
           row_number() over (order by answered_at, question_id)
             - row_number() over (
                 partition by is_right order by answered_at, question_id
               ) as run_key
      from ordered
  ),
  runs as (
    select count(*) as run_length
      from grouped
     where is_right
     group by run_key
  )
  select coalesce(max(run_length), 0) into v_streak from runs;

  if v_question_count > 0 then
    v_streak_ratio := least(1, v_streak::numeric / v_question_count);
  end if;

  v_jitter :=
    abs(('x' || substr(md5(v_attempt.id::text), 1, 8))::bit(32)::bigint % 9)::integer;

  v_points :=
    10
    + v_correct_count * 5
    + round(v_accuracy * 30)
    + round(greatest(0, least(1, v_speed)) * 25)
    + round(v_consistency * 10)
    + round(v_streak_ratio * 10)
    + round(v_pace * 10)
    + v_jitter;

  v_points := greatest(0, v_points);

  update public.profiles
     set xp = greatest(0, xp - v_attempt.xp_awarded + v_points)
   where id = v_attempt.student_id;

  update public.attempts
     set xp_awarded = v_points
   where id = v_attempt.id;
end;
$function$;




-- --------------------------------------------------------------------------
-- Source: 10_platform_updates_v2.sql
-- --------------------------------------------------------------------------
-- ============================================================================
-- UniPhi platform updates v2
-- Run AFTER 09_cancel_question.sql in the PostgreSQL.
-- Adds: answer visibility, custom join windows, complaints, richer Phi,
-- unique student IDs, and tighter data-access policies.
-- Safe to run more than once (except the one-time duplicate cleanup block).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Let instructors choose whether students can review answers
-- ---------------------------------------------------------------------------
alter table public.quizzes
  add column if not exists show_answers_to_students boolean not null default false;

-- ---------------------------------------------------------------------------
-- 2. Join window can be any positive number of minutes
-- ---------------------------------------------------------------------------
alter table public.quizzes drop constraint if exists quizzes_join_window_minutes_check;
alter table public.quizzes
  add constraint quizzes_join_window_minutes_check
  check (join_window_minutes between 1 and 525600);

-- ---------------------------------------------------------------------------
-- 3. Complaint notifications (off by default for instructors)
-- ---------------------------------------------------------------------------
alter table public.notification_preferences
  add column if not exists new_complaint boolean not null default false;

create or replace function public.notification_allowed(p_user_id uuid, p_type text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    case p_type
      when 'quiz_published' then pref.quiz_published
      when 'quiz_rescheduled' then pref.quiz_published
      when 'quiz_cancelled' then pref.quiz_published
      when 'quiz_reminder' then pref.quiz_reminder
      when 'quiz_submitted' then pref.quiz_submitted
      when 'grade_released' then pref.grade_released
      when 'class_joined' then pref.class_joined
      when 'new_complaint' then pref.new_complaint
      when 'complaint_reply' then true
      else true
    end,
    case when p_type in ('quiz_submitted', 'new_complaint') then false else true end
  )
  from (select p_user_id as id) target
  left join public.notification_preferences pref on pref.user_id = target.id;
$$;

revoke all on function public.notification_allowed(uuid, text) from public, anon;
grant execute on function public.notification_allowed(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Complaints
-- ---------------------------------------------------------------------------
create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  attempt_id uuid references public.attempts(id) on delete set null,
  message text not null check (char_length(message) between 10 and 2000),
  status text not null default 'open' check (status in ('open', 'closed')),
  instructor_reply text,
  replied_by uuid references public.profiles(id) on delete set null,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_complaints_student on public.complaints(student_id, created_at desc);
create index if not exists idx_complaints_class on public.complaints(class_id, status, created_at desc);
create index if not exists idx_complaints_quiz on public.complaints(quiz_id, status, created_at desc);

alter table public.complaints enable row level security;
revoke all on public.complaints from anon;
grant select, insert on public.complaints to authenticated;
grant update (instructor_reply, replied_by, replied_at, status, updated_at)
  on public.complaints to authenticated;

drop policy if exists "complaints_student_select" on public.complaints;
create policy "complaints_student_select"
  on public.complaints for select
  to authenticated
  using (student_id = auth.uid());

drop policy if exists "complaints_student_insert" on public.complaints;
create policy "complaints_student_insert"
  on public.complaints for insert
  to authenticated
  with check (
    student_id = auth.uid()
    and exists (
      select 1 from public.attempts a
      where a.id = attempt_id
        and a.student_id = auth.uid()
        and a.quiz_id = quiz_id
        and a.submitted_at is not null
    )
  );

drop policy if exists "complaints_instructor_select" on public.complaints;
create policy "complaints_instructor_select"
  on public.complaints for select
  to authenticated
  using (
    exists (
      select 1 from public.classes c
      where c.id = class_id
        and (
          c.instructor_id = auth.uid()
          or exists (
            select 1 from public.class_instructors ci
            where ci.class_id = c.id and ci.instructor_id = auth.uid()
          )
        )
    )
  );

drop policy if exists "complaints_instructor_update" on public.complaints;
create policy "complaints_instructor_update"
  on public.complaints for update
  to authenticated
  using (
    exists (
      select 1 from public.classes c
      where c.id = class_id
        and (
          c.instructor_id = auth.uid()
          or exists (
            select 1 from public.class_instructors ci
            where ci.class_id = c.id and ci.instructor_id = auth.uid()
          )
        )
    )
  )
  with check (
    exists (
      select 1 from public.classes c
      where c.id = class_id
        and (
          c.instructor_id = auth.uid()
          or exists (
            select 1 from public.class_instructors ci
            where ci.class_id = c.id and ci.instructor_id = auth.uid()
          )
        )
    )
  );

-- ---------------------------------------------------------------------------
-- 5. Richer Phi: streaks, full marks, and no-missed-quiz bonus
-- ---------------------------------------------------------------------------
alter table public.attempts
  add column if not exists xp_bonus integer not null default 0;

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

  -- Consecutive full-mark attempts, newest first (including this one).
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

  -- Current correct-answer streak across the most recent answers.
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

  -- Quizzes whose join window closed without an attempt from this student.
  select count(*) into v_missed_quizzes
    from public.quizzes q
    join public.enrollments e on e.class_id = q.class_id and e.student_id = new.student_id
   where q.status = 'published'
     and q.start_at + (q.join_window_minutes * interval '1 minute') < now()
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

drop trigger if exists attempts_award_phi_bonus on public.attempts;
create trigger attempts_award_phi_bonus
  after update of submitted_at on public.attempts
  for each row execute function public.award_attempt_phi_bonus();

revoke all on function public.award_attempt_phi_bonus() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. One-time duplicate student ID cleanup + uniqueness
--    Keeps the college-email account, then the most recently used account.
--    Deletes the other duplicate accounts (and their profiles via cascade).
-- ---------------------------------------------------------------------------
do $$
declare
  v_student_id text;
  v_keep uuid;
  v_remove uuid[];
begin
  -- Skip on non-Neon (e.g. Clerk) setups where neon_auth is absent.
  if to_regnamespace('neon_auth') is null then
    return;
  end if;
  for v_student_id in
    select lower(btrim(student_id))
      from public.profiles
     where student_id is not null and btrim(student_id) <> ''
     group by lower(btrim(student_id))
    having count(*) > 1
  loop
    select p.id into v_keep
      from public.profiles p
      left join neon_auth."user" u on u.id = p.id
      left join lateral (
        select max(s."updatedAt") as last_seen
          from neon_auth.session s
         where s."userId" = p.id
      ) sess on true
     where lower(btrim(p.student_id)) = v_student_id
     order by
       case
         when u.email is null then 2
         when split_part(lower(u.email), '@', 2) in
           ('gmail.com','outlook.com','hotmail.com','yahoo.com','icloud.com','proton.me','protonmail.com')
           then 1
         else 0
       end asc,
       sess.last_seen desc nulls last,
       p.created_at desc
     limit 1;

    if v_keep is not null then
      select array_agg(p.id) into v_remove
        from public.profiles p
       where lower(btrim(p.student_id)) = v_student_id
         and p.id <> v_keep;

      -- Remove the duplicate profiles first so the unique index can be built.
      delete from public.profiles p where p.id = any(v_remove);

      -- Best effort: remove the orphaned auth accounts too.
      begin
        delete from neon_auth."user" u where u.id = any(v_remove);
      exception when others then
        null;
      end;
    end if;
  end loop;
end;
$$;

create unique index if not exists profiles_student_id_unique
  on public.profiles (lower(btrim(student_id)))
  where student_id is not null and btrim(student_id) <> '';

-- ---------------------------------------------------------------------------
-- 7. Policy hardening
--    The app talks to Postgres with its own server connection. Browser Data
--    API roles only need read access to their own rows, so remove write grants
--    that could let a signed-in user change scores, deadlines, or answers.
-- ---------------------------------------------------------------------------
revoke insert, update, delete on public.attempts from authenticated;
revoke insert, update, delete on public.answers from authenticated;
revoke insert, update, delete on public.events from authenticated;
revoke insert, update, delete on public.questions from authenticated;
revoke insert, update, delete on public.options from authenticated;
revoke insert, update, delete on public.correct_options from authenticated;
revoke insert, update, delete on public.quizzes from authenticated;
revoke insert, update, delete on public.enrollments from authenticated;
revoke insert, update, delete on public.classes from authenticated;
revoke insert, update, delete on public.class_instructors from authenticated;

grant select on public.attempts, public.answers, public.events,
  public.questions, public.options, public.correct_options,
  public.quizzes, public.enrollments, public.classes,
  public.class_instructors to authenticated;

-- Profiles: students may only edit their own display fields.
revoke insert, delete on public.profiles from authenticated;
revoke update on public.profiles from authenticated;
grant update (full_name, student_id, avatar_url, leaderboard_opt_in,
  leaderboard_name, leaderboard_joined_at) on public.profiles to authenticated;

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Notifications stay readable/updatable only by their owner.
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own"
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own"
  on public.notifications for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Complaints: students cannot change their own complaint after sending it.
revoke update on public.complaints from authenticated;
grant update (instructor_reply, replied_by, replied_at, status, updated_at)
  on public.complaints to authenticated;



-- --------------------------------------------------------------------------
-- Source: 11_complaint_chat.sql
-- --------------------------------------------------------------------------
-- ============================================================================
-- UniPhi complaint chat
-- Run AFTER 10_platform_updates_v2.sql.
-- Adds: multi-message complaint chats, read tracking per message, and one
-- complaint per student per quiz.
-- Safe to run more than once.
-- ============================================================================

create table if not exists public.complaint_messages (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  sender_role text not null check (sender_role in ('student', 'instructor')),
  body text not null check (char_length(body) between 1 and 2000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_complaint_messages_complaint
  on public.complaint_messages(complaint_id, created_at);

alter table public.complaint_messages enable row level security;
revoke all on public.complaint_messages from anon;
grant select, insert on public.complaint_messages to authenticated;
grant update (read_at) on public.complaint_messages to authenticated;

drop policy if exists "complaint_messages_select" on public.complaint_messages;
create policy "complaint_messages_select"
  on public.complaint_messages for select
  to authenticated
  using (
    exists (
      select 1 from public.complaints comp
      where comp.id = complaint_id
        and (
          comp.student_id = auth.uid()
          or exists (
            select 1 from public.classes c
            where c.id = comp.class_id
              and (
                c.instructor_id = auth.uid()
                or exists (
                  select 1 from public.class_instructors ci
                  where ci.class_id = c.id and ci.instructor_id = auth.uid()
                )
              )
          )
        )
    )
  );

drop policy if exists "complaint_messages_insert" on public.complaint_messages;
create policy "complaint_messages_insert"
  on public.complaint_messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.complaints comp
      where comp.id = complaint_id
        and comp.status = 'open'
        and (
          (sender_role = 'student' and comp.student_id = auth.uid())
          or (
            sender_role = 'instructor'
            and exists (
              select 1 from public.classes c
              where c.id = comp.class_id
                and (
                  c.instructor_id = auth.uid()
                  or exists (
                    select 1 from public.class_instructors ci
                    where ci.class_id = c.id and ci.instructor_id = auth.uid()
                  )
                )
            )
          )
        )
    )
  );

drop policy if exists "complaint_messages_update_read" on public.complaint_messages;
create policy "complaint_messages_update_read"
  on public.complaint_messages for update
  to authenticated
  using (
    exists (
      select 1 from public.complaints comp
      where comp.id = complaint_id
        and (
          comp.student_id = auth.uid()
          or exists (
            select 1 from public.classes c
            where c.id = comp.class_id
              and (
                c.instructor_id = auth.uid()
                or exists (
                  select 1 from public.class_instructors ci
                  where ci.class_id = c.id and ci.instructor_id = auth.uid()
                )
              )
          )
        )
    )
  )
  with check (true);

-- Backfill existing complaints as the first chat message.
insert into public.complaint_messages (complaint_id, sender_id, sender_role, body, created_at, read_at)
select comp.id, comp.student_id, 'student', comp.message, comp.created_at, comp.created_at
from public.complaints comp
where not exists (
  select 1 from public.complaint_messages m where m.complaint_id = comp.id
);

insert into public.complaint_messages (complaint_id, sender_id, sender_role, body, created_at, read_at)
select comp.id, comp.replied_by, 'instructor', comp.instructor_reply,
       coalesce(comp.replied_at, comp.updated_at), comp.replied_at
from public.complaints comp
where comp.instructor_reply is not null
  and btrim(comp.instructor_reply) <> ''
  and not exists (
    select 1 from public.complaint_messages m
    where m.complaint_id = comp.id and m.sender_role = 'instructor'
  );

-- One complaint per student per quiz.
create unique index if not exists complaints_student_quiz_unique
  on public.complaints(student_id, quiz_id);

