-- ============================================================================
-- UniPhi platform updates: instructor invites, class backgrounds
-- Run in the Neon SQL Editor after 002_quiz_audience.sql.
-- Safe to run more than once.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Class backgrounds
-- ---------------------------------------------------------------------------
alter table public.classes
  add column if not exists background text not null default 'emerald';

alter table public.classes drop constraint if exists classes_background_check;
alter table public.classes
  add constraint classes_background_check
  check (background in ('emerald', 'ocean', 'sunset', 'violet', 'amber', 'slate'));

-- ---------------------------------------------------------------------------
-- 2. Class admin invitations
--    Inviting an instructor creates a pending invite + notification.
--    The instructor becomes an admin only after accepting.
-- ---------------------------------------------------------------------------
create table if not exists public.class_instructor_invites (
  class_id uuid not null references public.classes(id) on delete cascade,
  instructor_id uuid not null references public.profiles(id) on delete cascade,
  invited_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (class_id, instructor_id)
);

create index if not exists idx_class_instructor_invites_instructor
  on public.class_instructor_invites(instructor_id);

alter table public.class_instructor_invites enable row level security;
revoke all on public.class_instructor_invites from public, anon, authenticated;
grant select on public.class_instructor_invites to authenticated;

drop policy if exists "class_instructor_invites_select" on public.class_instructor_invites;
create policy "class_instructor_invites_select"
  on public.class_instructor_invites for select
  to authenticated
  using (
    instructor_id = auth.uid()
    or public.is_class_owner(class_id)
  );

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

  select u.id into v_instructor_id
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

create or replace function public.accept_class_invite(p_class_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if public.current_user_role() is distinct from 'instructor' then
    raise exception using errcode = '42501', message = 'instructor_only';
  end if;

  if not exists (
    select 1 from public.class_instructor_invites inv
    where inv.class_id = p_class_id and inv.instructor_id = v_user_id
  ) then
    raise exception using errcode = 'P0002', message = 'class_invite_not_found';
  end if;

  insert into public.class_instructors (class_id, instructor_id)
  values (p_class_id, v_user_id)
  on conflict (class_id, instructor_id) do nothing;

  delete from public.class_instructor_invites inv
  where inv.class_id = p_class_id and inv.instructor_id = v_user_id;
end;
$$;

create or replace function public.decline_class_invite(p_class_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  delete from public.class_instructor_invites inv
  where inv.class_id = p_class_id and inv.instructor_id = v_user_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'class_invite_not_found';
  end if;
end;
$$;

create or replace function public.cancel_class_invite(p_class_id uuid, p_instructor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_class_owner(p_class_id) then
    raise exception using errcode = '42501', message = 'class_owner_only';
  end if;

  delete from public.class_instructor_invites inv
  where inv.class_id = p_class_id and inv.instructor_id = p_instructor_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'class_invite_not_found';
  end if;
end;
$$;

-- Removing a class admin also removes any pending invite for them.
create or replace function public.remove_class_instructor(p_class_id uuid, p_instructor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_class_owner(p_class_id) then
    raise exception using errcode = '42501', message = 'class_owner_only';
  end if;

  if public.is_class_owner(p_class_id) and exists (
    select 1 from public.classes c
    where c.id = p_class_id and c.instructor_id = p_instructor_id
  ) then
    raise exception using errcode = '42501', message = 'cannot_remove_class_owner';
  end if;

  delete from public.class_instructors
  where class_id = p_class_id and instructor_id = p_instructor_id;
  if not found then
    delete from public.class_instructor_invites
    where class_id = p_class_id and instructor_id = p_instructor_id;
    if not found then
      raise exception using errcode = 'P0002', message = 'class_instructor_not_found';
    end if;
  end if;
end;
$$;

revoke all on function public.add_class_instructor(uuid, text) from public, anon;
revoke all on function public.accept_class_invite(uuid) from public, anon;
revoke all on function public.decline_class_invite(uuid) from public, anon;
revoke all on function public.cancel_class_invite(uuid, uuid) from public, anon;
grant execute on function public.add_class_instructor(uuid, text) to authenticated;
grant execute on function public.accept_class_invite(uuid) to authenticated;
grant execute on function public.decline_class_invite(uuid) to authenticated;
grant execute on function public.cancel_class_invite(uuid, uuid) to authenticated;
