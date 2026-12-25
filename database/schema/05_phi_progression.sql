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
