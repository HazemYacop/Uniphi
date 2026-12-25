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
