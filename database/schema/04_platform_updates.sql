-- ============================================================================
-- UniPhi platform updates
-- Run this AFTER 00_complete_schema.sql (or after 01-03) in the Neon SQL Editor.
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
