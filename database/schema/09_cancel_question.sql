-- ---------------------------------------------------------------------------
-- Cancel a question entirely. A cancelled question stays in the quiz record
-- (so answers keep their history), but it does not count: students no longer
-- see it, it gives no points at submit, it is left out of every total, and
-- Phi is calculated without it. Cancelling or restoring a question
-- re-scores submitted attempts and fixes Phi, like changing the answer key.
-- Instructors can restore a cancelled question from the quiz builder.
-- Run this in the Neon SQL Editor.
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

