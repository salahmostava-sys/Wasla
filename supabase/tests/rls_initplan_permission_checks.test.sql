-- 20261105120000: row-independent permission helpers in RLS policies run once per
-- statement (InitPlan), not once per row, and the rewrite changes no access result.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

-- ── Contract: no policy calls a row-independent helper per row ──────────────
-- Keep this pattern and the recursion exemption in sync with the migration. A new
-- policy that fails here should wrap the call:
--   (SELECT has_permission('x'::text, 'view'::text)).
with sublink_read_relation as (
  select distinct reference[1]::oid as relid
  from pg_policy as policy,
    regexp_matches(coalesce(policy.polqual::text, '') || coalesce(policy.polwithcheck::text, ''), ':relid (\d+)', 'g') as reference
)
select is(
  (
    select coalesce(array_agg(format('%I.%I %I', namespace.nspname, relation.relname, policy.polname) order by 1), '{}')
    from pg_policy as policy
    join pg_class as relation on relation.oid = policy.polrelid
    join pg_namespace as namespace on namespace.oid = relation.relnamespace
    where namespace.nspname in ('public', 'storage')
      and not (
        relation.oid in (select relid from sublink_read_relation)
        and coalesce(policy.polqual::text, '') || coalesce(policy.polwithcheck::text, '') !~ '\{SUBLINK'
      )
      and (
        coalesce(pg_get_expr(policy.polqual, policy.polrelid), '') || ' '
        || coalesce(pg_get_expr(policy.polwithcheck, policy.polrelid), '')
      ) ~ (
        '(?<![[:alnum:]_.])(?<!SELECT )('
        || '(?:private\.|public\.)?(?:is_active_user|is_super_admin)\(auth\.uid\(\)\)'
        || '|(?:private\.|public\.)?(?:is_internal_user|has_settings_management_access)\(\)'
        || '|(?:private\.|public\.)?has_permission\(''[a-z_]+''::text, ''[a-z_]+''::text\)'
        || '|(?:public\.)?has_role\(auth\.uid\(\), ''[a-z_]+''::app_role\)'
        || '|(?<!is_active_user\()(?<!is_super_admin\()(?<!has_role\()auth\.uid\(\)'
        || ')'
      )
  ),
  '{}'::text[],
  'no public/storage policy evaluates a row-independent helper per row'
);

-- user_roles' INSERT check reads user_roles; a sublink in its SELECT policy would
-- make every role insert fail with "infinite recursion detected in policy".
select ok(
  (select polqual::text from pg_policy
   where polrelid = 'public.user_roles'::regclass and polname = 'unified_select_policy')
    !~ '\{SUBLINK',
  'user_roles SELECT policy stays sublink-free so role writes do not recurse'
);

select ok(
  (select qual from pg_policies
   where schemaname = 'public' and tablename = 'attendance' and policyname = 'unified_select_policy')
    ~ 'employee_in_my_company\(employee_id\)',
  'row-dependent employee_in_my_company(employee_id) stays a per-row check'
);

-- ── Fixtures ────────────────────────────────────────────────────────────────
insert into auth.users (id, email) values
  ('b6000000-0000-4000-8000-000000000001', 'initplan-viewer@example.test'),
  ('b6000000-0000-4000-8000-000000000002', 'initplan-denied@example.test');
update public.profiles set is_active = true where id::text like 'b6000000-%';

delete from public.user_roles where user_id::text like 'b6000000-%';
insert into public.user_roles (user_id, role) values
  ('b6000000-0000-4000-8000-000000000001', 'viewer'),
  ('b6000000-0000-4000-8000-000000000002', 'viewer');

delete from public.user_permissions where user_id::text like 'b6000000-%';
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve) values
  ('b6000000-0000-4000-8000-000000000001', 'attendance', true, false, false, false),
  ('b6000000-0000-4000-8000-000000000002', 'attendance', false, false, false, false);

insert into public.employees (id, name, status)
values ('b6000000-0000-4000-8000-000000000101', 'InitPlan rider', 'active');
insert into public.attendance (employee_id, date, status)
values ('b6000000-0000-4000-8000-000000000101', '2031-03-01', 'present');

create function public._initplan_test_plan(query text) returns setof text
language plpgsql as $$ begin return query execute 'explain (costs off) ' || query; end $$;
grant execute on function public._initplan_test_plan(text) to authenticated;

-- ── Permitted viewer ────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"b6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b6000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select ok(
  (select string_agg(line, E'\n') from public._initplan_test_plan('select * from public.attendance') as line)
    ~ 'InitPlan',
  'attendance permission checks are planned as InitPlans'
);
select ok(
  (select string_agg(line, E'\n') from public._initplan_test_plan('select * from public.attendance') as line)
    !~ '(has_permission|is_internal_user)\(',
  'no permission helper remains in the per-row attendance filter'
);
select is(
  (select count(*)::integer from public.attendance where employee_id = 'b6000000-0000-4000-8000-000000000101'),
  1,
  'a user with attendance view still reads attendance'
);

-- ── Denied viewer ───────────────────────────────────────────────────────────
reset role;
select set_config('request.jwt.claims', '{"sub":"b6000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b6000000-0000-4000-8000-000000000002', true);
set local role authenticated;

select is(
  (select count(*)::integer from public.attendance where employee_id = 'b6000000-0000-4000-8000-000000000101'),
  0,
  'a user without attendance view still reads no attendance'
);
select throws_ok(
  $$insert into public.attendance (employee_id, date, status)
    values ('b6000000-0000-4000-8000-000000000101', '2031-03-02', 'present')$$,
  '42501',
  null,
  'a user without attendance write still cannot insert attendance'
);

select * from finish();
rollback;
