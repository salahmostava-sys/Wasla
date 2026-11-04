-- READ-ONLY precheck for 20261104140000_user_roles_delete_admin_guard.sql.
begin read only;

-- 1) Current DELETE policy on user_roles: expect one row whose qual has no
--    "admin" role guard (the migration adds it).
select policyname, cmd, qual from pg_policies
where schemaname = 'public' and tablename = 'user_roles' and cmd = 'DELETE';

-- 2) Helper used by the new policy must exist. Expect 1 row.
select p.oid::regprocedure from pg_proc p
where p.proname = 'has_settings_management_access' and p.pronamespace = 'public'::regnamespace;

-- 3) Information: accounts that currently hold no role row at all (possible
--    earlier demotions by this hole). Review, nothing is changed.
select pr.id, pr.email from public.profiles pr
where pr.is_active and not exists (select 1 from public.user_roles ur where ur.user_id = pr.id);

rollback;
