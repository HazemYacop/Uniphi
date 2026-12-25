-- UniPhi Database Triggers & Scheduled Jobs (Consolidated)
-- Run after 02_policies.sql
-- Contains all triggers, trigger functions, and pg_cron schedules.

-- ============================================================================
-- Neon Managed Auth owns neon_auth.user and does not allow application
-- triggers on it. Profiles are initialized by the trusted signup endpoint.
-- ============================================================================
-- ============================================================================
-- TRIGGER: Protect class owner change
-- ============================================================================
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

-- ============================================================================
-- TRIGGER: Lock quiz content after attempt starts
-- ============================================================================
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

-- ============================================================================
-- TRIGGER: Lock quiz row before attempt insert (prevents concurrent edits)
-- ============================================================================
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

-- ============================================================================
-- TRIGGER: Enforce quiz question option count (2-6 options per question)
-- ============================================================================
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

-- ============================================================================
-- TRIGGER: Notify students when quiz is published/rescheduled/cancelled
-- ============================================================================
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

-- ============================================================================
-- TRIGGER: Notify instructor when student submits quiz
-- ============================================================================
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
-- TRIGGER: Add publications for Supabase Realtime (run manually in SQL Editor if needed)
-- ============================================================================
-- do $$
-- begin
--   if exists (
--     select 1 from pg_publication where pubname = 'supabase_realtime'
--   ) and not exists (
--     select 1 from pg_publication_tables
--     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
--   ) then
--     execute 'alter publication supabase_realtime add table public.notifications';
--   end if;
-- end;
-- $$;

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
-- STORAGE SETUP (run in Supabase Dashboard -> Storage)
-- ============================================================================
-- create extension if not exists "uuid-ossp";
--
-- insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- values
--   ('question-images', 'question-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
--   ('profile-images', 'profile-images', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
-- on conflict (id) do update
-- set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
--
-- -- Question images policies (see 02_policies.sql for full policies)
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
-- -- Profile images policies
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
