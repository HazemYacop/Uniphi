-- UniPhi Database RLS Policies (Consolidated)
-- Run after 01_functions.sql
-- All tables have RLS enabled. Policies use security definer helper functions.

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
-- ENABLE RLS ON ALL TABLES
-- ============================================================================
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

-- ============================================================================
-- GRANTS
-- ============================================================================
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

-- ============================================================================
-- PROFILES POLICIES
-- ============================================================================
-- Users read their own profile; instructors read profiles of students in their classes.
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select"
  on public.profiles for select
  to authenticated
  using (
    id = auth.uid()
    or public.is_instructor_of_student(id)
  );

-- Users may create only their own student profile. Instructor promotion is
-- reserved for a trusted administrator.
drop policy if exists "profiles_insert_trigger" on public.profiles;
drop policy if exists "profiles_insert_own_student" on public.profiles;
create policy "profiles_insert_own_student"
  on public.profiles for insert
  to authenticated
  with check (
    id = auth.uid()
    and role = 'student'
  );

-- Users update only their own profile and cannot escalate their role.
-- Students must complete full_name and student_id on first update.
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

-- ============================================================================
-- CLASSES POLICIES
-- ============================================================================
-- Enrolled students and class instructors can read a class.
drop policy if exists "classes_select" on public.classes;
create policy "classes_select"
  on public.classes for select
  to authenticated
  using (
    public.is_class_instructor(id)
    or public.is_enrolled(id)
  );

-- Only instructors can create classes (must be owner).
drop policy if exists "classes_insert_instructor" on public.classes;
create policy "classes_insert_instructor"
  on public.classes for insert
  to authenticated
  with check (
    instructor_id = auth.uid()
    and public.current_user_role() = 'instructor'
  );

-- Class owner can update (including transfer to another instructor in class_instructors).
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

-- Class owner can delete.
drop policy if exists "classes_delete_instructor" on public.classes;
create policy "classes_delete_instructor"
  on public.classes for delete
  to authenticated
  using (
    public.is_class_owner(id)
    and public.current_user_role() = 'instructor'
  );

-- ============================================================================
-- ENROLLMENTS POLICIES
-- ============================================================================
-- Students and class instructors can read enrollments.
drop policy if exists "enrollments_select" on public.enrollments;
create policy "enrollments_select"
  on public.enrollments for select
  to authenticated
  using (
    student_id = auth.uid()
    or public.is_class_instructor(class_id)
  );

-- Students enroll themselves (validates join code via server action).
drop policy if exists "enrollments_insert_student" on public.enrollments;
create policy "enrollments_insert_student"
  on public.enrollments for insert
  to authenticated
  with check (
    student_id = auth.uid()
    and public.current_user_role() = 'student'
  );

-- Students can leave; class instructors can remove students.
drop policy if exists "enrollments_delete" on public.enrollments;
create policy "enrollments_delete"
  on public.enrollments for delete
  to authenticated
  using (
    student_id = auth.uid()
    or public.is_class_instructor(class_id)
  );

-- ============================================================================
-- CLASS INSTRUCTORS POLICIES
-- ============================================================================
-- Instructors see their own membership; class owners see all.
drop policy if exists "class_instructors_select" on public.class_instructors;
create policy "class_instructors_select"
  on public.class_instructors for select
  to authenticated
  using (
    instructor_id = auth.uid()
    or public.is_class_owner(class_id)
  );

-- Class owners can add instructors.
drop policy if exists "class_instructors_insert_owner" on public.class_instructors;
create policy "class_instructors_insert_owner"
  on public.class_instructors for insert
  to authenticated
  with check (
    public.is_class_owner(class_id)
  );

-- Class owners can remove instructors.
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

-- ============================================================================
-- QUIZZES POLICIES
-- ============================================================================
-- Class instructors and enrolled students (published only) can read quizzes.
drop policy if exists "quizzes_select" on public.quizzes;
create policy "quizzes_select"
  on public.quizzes for select
  to authenticated
  using (
    public.is_class_instructor(class_id)
    or (status = 'published' and public.is_enrolled(class_id))
  );

-- Class instructors create quizzes.
drop policy if exists "quizzes_insert_instructor" on public.quizzes;
create policy "quizzes_insert_instructor"
  on public.quizzes for insert
  to authenticated
  with check (
    public.is_class_instructor(class_id)
    and public.current_user_role() = 'instructor'
  );

-- Class instructors update quizzes.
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

-- Class instructors delete quizzes (with trigger guard for finished quizzes).
drop policy if exists "quizzes_delete_instructor" on public.quizzes;
create policy "quizzes_delete_instructor"
  on public.quizzes for delete
  to authenticated
  using (
    public.is_class_instructor(class_id)
    and public.current_user_role() = 'instructor'
  );

-- ============================================================================
-- QUESTIONS POLICIES
-- ============================================================================
-- Instructors and students with active attempt can read questions.
drop policy if exists "questions_select" on public.questions;
create policy "questions_select"
  on public.questions for select
  to authenticated
  using (
    public.is_quiz_instructor(quiz_id)
    or public.has_quiz_attempt(quiz_id)
  );

-- Instructors insert/update/delete questions.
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

-- ============================================================================
-- OPTIONS POLICIES
-- ============================================================================
-- Instructors and students with active attempt can read options.
drop policy if exists "options_select" on public.options;
create policy "options_select"
  on public.options for select
  to authenticated
  using (
    public.is_question_instructor(question_id)
    or public.is_question_in_attempt_quiz(question_id)
  );

-- Instructors insert/update/delete options.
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

-- ============================================================================
-- CORRECT OPTIONS POLICIES (INSTRUCTOR ONLY - ZERO STUDENT ACCESS)
-- ============================================================================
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

-- ============================================================================
-- ATTEMPTS POLICIES
-- ============================================================================
-- Students read own attempts; instructors read attempts for their quizzes.
drop policy if exists "attempts_select" on public.attempts;
create policy "attempts_select"
  on public.attempts for select
  to authenticated
  using (
    student_id = auth.uid()
    or public.is_quiz_instructor(quiz_id)
  );

-- Students insert attempts (via RPC, but policy allows direct insert if needed).
drop policy if exists "attempts_insert_student" on public.attempts;
create policy "attempts_insert_student"
  on public.attempts for insert
  to authenticated
  with check (
    student_id = auth.uid()
    and public.current_user_role() = 'student'
  );

-- Instructors update attempts (extra_minutes via RPC).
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

-- Students update own active attempts (submit, etc.).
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

-- ============================================================================
-- ANSWERS POLICIES
-- ============================================================================
-- Students read own answers; instructors read answers for their attempts.
drop policy if exists "answers_select" on public.answers;
create policy "answers_select"
  on public.answers for select
  to authenticated
  using (
    public.is_own_attempt(attempt_id)
    or public.is_attempt_instructor(attempt_id)
  );

-- Students insert/update own answers during active attempt (validated by RPC).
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

-- ============================================================================
-- EVENTS POLICIES
-- ============================================================================
-- Only instructors read events (anti-cheat log).
drop policy if exists "events_select_instructor" on public.events;
create policy "events_select_instructor"
  on public.events for select
  to authenticated
  using (
    public.is_attempt_instructor(attempt_id)
    and public.current_user_role() = 'instructor'
  );

-- Students append to own active attempt (validated by RPC).
drop policy if exists "events_insert_student" on public.events;
create policy "events_insert_student"
  on public.events for insert
  to authenticated
  with check (public.is_own_active_attempt(attempt_id));

-- ============================================================================
-- NOTIFICATIONS POLICIES
-- ============================================================================
-- Users read/update their own notifications.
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
-- STORAGE POLICIES (run in Supabase Dashboard -> Storage -> Policies)
-- ============================================================================
-- Question images: instructors upload to own folder; students read during active attempt; instructors read all.
-- drop policy if exists "question_images_insert_instructor" on storage.objects;
-- create policy "question_images_insert_instructor"
--   on storage.objects for insert
--   to authenticated
--   with check (
--     bucket_id = 'question-images'
--     and split_part(name, '/', 1) = auth.uid()::text
--     and public.current_user_role() = 'instructor'
--   );
--
-- drop policy if exists "question_images_select_authorized" on storage.objects;
-- create policy "question_images_select_authorized"
--   on storage.objects for select
--   to authenticated
--   using (
--     bucket_id = 'question-images'
--     and (
--       (split_part(name, '/', 1) = auth.uid()::text and public.current_user_role() = 'instructor')
--       or exists (
--         select 1 from public.questions q
--         join public.quizzes z on z.id = q.quiz_id
--         where q.image_url = storage.objects.name
--           and public.is_class_instructor(z.class_id)
--       )
--       or (
--         public.current_user_role() = 'student'
--         and exists (
--           select 1 from public.questions q
--           join public.quizzes z on z.id = q.quiz_id
--           join public.attempts a on a.quiz_id = z.id
--           where q.image_url = storage.objects.name
--             and z.status = 'published'
--             and public.is_enrolled(z.class_id)
--             and a.student_id = auth.uid()
--             and a.started_at <= now()
--             and a.ends_at > now()
--             and a.submitted_at is null
--         )
--       )
--     )
--   );
--
-- drop policy if exists "question_images_delete_instructor" on storage.objects;
-- create policy "question_images_delete_instructor"
--   on storage.objects for delete
--   to authenticated
--   using (
--     bucket_id = 'question-images'
--     and (
--       split_part(name, '/', 1) = auth.uid()::text
--       or exists (
--         select 1 from public.classes c
--         where c.instructor_id::text = split_part(storage.objects.name, '/', 1)
--           and public.is_class_instructor(c.id)
--       )
--       or exists (
--         select 1 from public.class_instructors ci
--         where ci.instructor_id::text = split_part(storage.objects.name, '/', 1)
--           and public.is_class_instructor(ci.class_id)
--       )
--     )
--   );
--
-- Profile images: users manage own folder.
-- drop policy if exists "profile_images_owner" on storage.objects;
-- create policy "profile_images_owner"
--   on storage.objects for all
--   to authenticated
--   using (
--     bucket_id = 'profile-images'
--     and split_part(name, '/', 1) = auth.uid()::text
--   )
--   with check (
--     bucket_id = 'profile-images'
--     and split_part(name, '/', 1) = auth.uid()::text
--   );
