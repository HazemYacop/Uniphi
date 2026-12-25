-- ============================================================================
-- UniPhi platform updates v2
-- Run AFTER 09_cancel_question.sql in the Neon SQL Editor.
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
