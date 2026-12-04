-- READ-ONLY inspection. Paste into the Supabase SQL editor (staging first) and send me the 5 result sets.
-- Contains only SELECTs; changes nothing.

-- 1. Check constraints and foreign keys on the tables the portal touches
select conrelid::regclass as tbl, conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid in ('public.irrigation_requests'::regclass,'public.notifications'::regclass,'public.audit_logs'::regclass,'public.user_profiles'::regclass,'public.pumps'::regclass)
order by 1,2;

-- 2. Triggers (non-internal)
select tgrelid::regclass as tbl, tgname, pg_get_triggerdef(oid) as definition
from pg_trigger where not tgisinternal and tgrelid::regclass::text like 'public.%' order by 1,2;

-- 3. RLS state and policies
select c.relname, c.relrowsecurity as rls_on from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by 1;
select tablename, policyname, cmd, roles, qual, with_check from pg_policies where schemaname='public' order by tablename, policyname;

-- 4. Table grants to anon / authenticated
select table_name, grantee, string_agg(privilege_type, ',') as privileges
from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated') group by 1,2 order by 1,2;

-- 5. Distinct values the farmer app actually writes
select 'status' as col, status as value, count(*) from public.irrigation_requests group by status
union all select 'urgency', urgency, count(*) from public.irrigation_requests group by urgency
union all select 'pump_status', status, count(*) from public.pumps group by status;
