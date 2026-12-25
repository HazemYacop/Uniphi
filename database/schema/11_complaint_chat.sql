-- ============================================================================
-- UniPhi complaint chat
-- Run AFTER 10_platform_updates_v2.sql.
-- Adds: multi-message complaint chats, read tracking per message, and one
-- complaint per student per quiz.
-- Safe to run more than once.
-- ============================================================================

create table if not exists public.complaint_messages (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  sender_role text not null check (sender_role in ('student', 'instructor')),
  body text not null check (char_length(body) between 1 and 2000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_complaint_messages_complaint
  on public.complaint_messages(complaint_id, created_at);

alter table public.complaint_messages enable row level security;
revoke all on public.complaint_messages from anon;
grant select, insert on public.complaint_messages to authenticated;
grant update (read_at) on public.complaint_messages to authenticated;

drop policy if exists "complaint_messages_select" on public.complaint_messages;
create policy "complaint_messages_select"
  on public.complaint_messages for select
  to authenticated
  using (
    exists (
      select 1 from public.complaints comp
      where comp.id = complaint_id
        and (
          comp.student_id = auth.uid()
          or exists (
            select 1 from public.classes c
            where c.id = comp.class_id
              and (
                c.instructor_id = auth.uid()
                or exists (
                  select 1 from public.class_instructors ci
                  where ci.class_id = c.id and ci.instructor_id = auth.uid()
                )
              )
          )
        )
    )
  );

drop policy if exists "complaint_messages_insert" on public.complaint_messages;
create policy "complaint_messages_insert"
  on public.complaint_messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.complaints comp
      where comp.id = complaint_id
        and comp.status = 'open'
        and (
          (sender_role = 'student' and comp.student_id = auth.uid())
          or (
            sender_role = 'instructor'
            and exists (
              select 1 from public.classes c
              where c.id = comp.class_id
                and (
                  c.instructor_id = auth.uid()
                  or exists (
                    select 1 from public.class_instructors ci
                    where ci.class_id = c.id and ci.instructor_id = auth.uid()
                  )
                )
            )
          )
        )
    )
  );

drop policy if exists "complaint_messages_update_read" on public.complaint_messages;
create policy "complaint_messages_update_read"
  on public.complaint_messages for update
  to authenticated
  using (
    exists (
      select 1 from public.complaints comp
      where comp.id = complaint_id
        and (
          comp.student_id = auth.uid()
          or exists (
            select 1 from public.classes c
            where c.id = comp.class_id
              and (
                c.instructor_id = auth.uid()
                or exists (
                  select 1 from public.class_instructors ci
                  where ci.class_id = c.id and ci.instructor_id = auth.uid()
                )
              )
          )
        )
    )
  )
  with check (true);

-- Backfill existing complaints as the first chat message.
insert into public.complaint_messages (complaint_id, sender_id, sender_role, body, created_at, read_at)
select comp.id, comp.student_id, 'student', comp.message, comp.created_at, comp.created_at
from public.complaints comp
where not exists (
  select 1 from public.complaint_messages m where m.complaint_id = comp.id
);

insert into public.complaint_messages (complaint_id, sender_id, sender_role, body, created_at, read_at)
select comp.id, comp.replied_by, 'instructor', comp.instructor_reply,
       coalesce(comp.replied_at, comp.updated_at), comp.replied_at
from public.complaints comp
where comp.instructor_reply is not null
  and btrim(comp.instructor_reply) <> ''
  and not exists (
    select 1 from public.complaint_messages m
    where m.complaint_id = comp.id and m.sender_role = 'instructor'
  );

-- One complaint per student per quiz.
create unique index if not exists complaints_student_quiz_unique
  on public.complaints(student_id, quiz_id);
