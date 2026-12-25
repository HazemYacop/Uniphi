-- ---------------------------------------------------------------------------
-- Grade release also controls Phi (XP).
--
-- A student must not earn Phi before the instructor releases the grade.
-- Immediate quizzes keep the old behavior. Manual quizzes earn Phi only
-- when grades_released_at is set.
--
-- Run this in the Neon SQL Editor.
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
