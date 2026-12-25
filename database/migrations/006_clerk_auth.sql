-- ============================================================================
-- 006: Move authentication from Neon Auth to Clerk
-- ============================================================================
-- Clerk user IDs are text (for example "user_2abc..."), not UUIDs. Profiles
-- keep their UUID id so every existing foreign key, RLS policy, and RPC keeps
-- working. profiles.clerk_user_id maps a Clerk user to the existing profile.
-- Run this on an existing database before switching the app to Clerk.

-- 1. Detach profiles from Neon Auth and add the Clerk mapping + email.
alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles add column if not exists clerk_user_id text;
alter table public.profiles add column if not exists email text;

-- Backfill email from Neon Auth while its table is still reachable.
do $$
begin
  if to_regclass('neon_auth."user"') is not null then
    execute $sql$
      update public.profiles p
      set email = u.email
      from neon_auth."user" u
      where u.id = p.id
        and (p.email is null or p.email = '')
    $sql$;
  end if;
end;
$$;

create unique index if not exists profiles_clerk_user_id_unique
  on public.profiles (clerk_user_id);
create index if not exists profiles_email_lower_idx
  on public.profiles (lower(email));

-- 2. email_change_requests referenced the Neon Auth user table. Point it at
--    the app profile so Clerk users can request an email change.
alter table public.email_change_requests
  drop constraint if exists email_change_requests_user_id_fkey;
alter table public.email_change_requests
  add constraint email_change_requests_user_id_fkey
  foreign key (user_id) references public.profiles(id) on delete cascade;

-- 3. Replace functions that joined neon_auth."user" for email addresses.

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
      where q.class_id = c.id
        and q.status in ('published', 'cancelled')
        and (
          q.audience = 'class'
          or exists (
            select 1 from public.quiz_students qs
            where qs.quiz_id = q.id and qs.student_id = v_user_id
          )
        )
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
