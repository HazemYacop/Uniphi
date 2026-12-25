-- ---------------------------------------------------------------------------
-- Instructors may change the correct option for a question after attempts
-- exist (during or after the quiz). Changing it re-scores every submitted
-- attempt for that quiz and adjusts Phi (XP) for attempts that already
-- earned it, so profiles stay correct and no Phi is awarded twice.
--
-- Run this in the Neon SQL Editor.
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
