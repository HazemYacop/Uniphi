-- Read-only checks for class-table permissions, policies, helper function, and triggers.

select c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'classes';

select policyname,
       permissive,
       roles,
       cmd,
       qual,
       with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'classes'
order by policyname;

select has_table_privilege('authenticated', 'public.classes', 'SELECT') as can_select,
       has_table_privilege('authenticated', 'public.classes', 'INSERT') as can_insert,
       has_table_privilege('authenticated', 'public.classes', 'UPDATE') as can_update,
       has_table_privilege('authenticated', 'public.classes', 'DELETE') as can_delete;

select pg_get_functiondef('public.current_user_role()'::regprocedure) as role_helper;

select tgname, pg_get_triggerdef(oid) as trigger_definition
from pg_trigger
where tgrelid = 'public.classes'::regclass
  and not tgisinternal
order by tgname;
