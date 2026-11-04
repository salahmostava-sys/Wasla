-- Authorization must resolve through the effective permission matrix
-- (private.has_permission), never through role membership alone: an explicit
-- user_permissions row is authoritative for every role except Super Admin.
-- See docs/permissions/PER_USER_PERMISSIONS_IMPLEMENTATION.md.
--
-- The catalog checks fail on any policy or routine that calls has_role() or
-- is_admin_or_hr(), so a new role-only gate cannot be merged. The few
-- allowlisted objects use the admin role as a delegation-hierarchy limit on
-- top of a settings permission gate, not as the access gate itself.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

create temporary table allowed_role_policy (
  schema_name text not null,
  table_name text not null,
  policy_name text not null,
  primary key (schema_name, table_name, policy_name)
) on commit drop;

insert into allowed_role_policy values
  ('public', 'user_permissions', 'unified_delete_policy'),
  ('public', 'user_permissions', 'unified_insert_policy'),
  ('public', 'user_permissions', 'unified_update_policy'),
  ('public', 'user_roles', 'unified_delete_policy'),
  ('public', 'user_roles', 'unified_insert_policy'),
  ('public', 'user_roles', 'unified_update_policy');

create temporary table allowed_role_routine (
  routine_name text primary key
) on commit drop;

insert into allowed_role_routine values
  -- The role-introspection helpers themselves.
  ('public.has_role'),
  ('public.is_admin_or_hr'),
  ('private.is_admin_or_hr'),
  -- Delegation hierarchy: admins may reassign any permission row.
  ('private.prevent_delegate_permission_row_reassignment');

select is(
  (
    select coalesce(array_agg(p.schemaname || '.' || p.tablename || ' ' || p.policyname order by 1), '{}')
    from pg_policies as p
    where (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) ~ '(has_role|is_admin_or_hr)\('
      and not exists (
        select 1
        from allowed_role_policy as allowed
        where allowed.schema_name = p.schemaname
          and allowed.table_name = p.tablename
          and allowed.policy_name = p.policyname
      )
  ),
  '{}'::text[],
  'no RLS policy authorizes through has_role() or is_admin_or_hr(); use has_permission()'
);

select is(
  (
    select coalesce(array_agg(n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' order by 1), '{}')
    from pg_proc as p
    join pg_namespace as n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prosrc ~ '(has_role|is_admin_or_hr)\('
      and n.nspname || '.' || p.proname not in (select routine_name from allowed_role_routine)
  ),
  '{}'::text[],
  'no routine authorizes through has_role() or is_admin_or_hr(); use has_permission()'
);

select is(
  (
    select coalesce(array_agg(p.tablename || ' ' || p.policyname order by 1), '{}')
    from pg_policies as p
    join allowed_role_policy as allowed
      on allowed.schema_name = p.schemaname
     and allowed.table_name = p.tablename
     and allowed.policy_name = p.policyname
    where (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, ''))
      !~ '(has_settings_management_access|has_permission)\('
  ),
  '{}'::text[],
  'allowlisted delegation policies still require a settings permission'
);

select is(
  (
    select array_agg(template.role::text || ':' || template.can_view::text order by template.role::text)
    from private.role_permission_templates as template
    where template.permission_key = 'dashboard'
  ),
  array['admin:true', 'finance:true', 'hr:true', 'operations:true', 'viewer:false'],
  'dashboard role templates mirror the frontend defaults'
);

-- Fixtures, created as the database owner.
insert into auth.users (id, email)
values
  ('a1000000-0000-0000-0000-000000000001', 'matrix-denied-admin@example.test'),
  ('a1000000-0000-0000-0000-000000000002', 'matrix-finance@example.test'),
  ('a1000000-0000-0000-0000-000000000003', 'matrix-hr@example.test'),
  ('a1000000-0000-0000-0000-000000000004', 'matrix-operations@example.test');

update public.profiles
set is_active = true, is_super_admin = false
where id in (
  'a1000000-0000-0000-0000-000000000001',
  'a1000000-0000-0000-0000-000000000002',
  'a1000000-0000-0000-0000-000000000003',
  'a1000000-0000-0000-0000-000000000004'
);

insert into public.user_roles (user_id, role)
values
  ('a1000000-0000-0000-0000-000000000001', 'admin'),
  ('a1000000-0000-0000-0000-000000000002', 'finance'),
  ('a1000000-0000-0000-0000-000000000003', 'hr'),
  ('a1000000-0000-0000-0000-000000000004', 'operations');

-- The admin carries explicit denials; every other page of every user holds
-- the explicit row the Users & Permissions screen prefills from the role
-- defaults (since 20261104120000 a missing row denies).
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete)
values
  ('a1000000-0000-0000-0000-000000000001', 'finance', false, false, false),
  ('a1000000-0000-0000-0000-000000000001', 'treasury', false, false, false),
  ('a1000000-0000-0000-0000-000000000001', 'dashboard', false, false, false),
  ('a1000000-0000-0000-0000-000000000001', 'alerts', true, false, false);

insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
select user_role.user_id, template.permission_key, template.can_view, template.can_edit,
       template.can_delete, template.can_approve, template.can_pay
from public.user_roles as user_role
join private.role_permission_templates as template on template.role = user_role.role
where user_role.user_id::text like 'a1000000-%'
on conflict (user_id, permission_key) do nothing;

insert into public.finance_transactions (id, type, category, amount, month_year)
values ('a2000000-0000-0000-0000-000000000001', 'expense', 'matrix test', 10, '2099-01');

insert into public.treasury_accounts (id, name, type)
values ('a3000000-0000-0000-0000-000000000001', 'Matrix test account', 'cash');

insert into public.employees (id, name, base_salary)
values ('a4000000-0000-0000-0000-000000000001', 'Matrix test rider', 0);

insert into public.salary_records (employee_id, month_year, base_salary, net_salary, is_approved)
values ('a4000000-0000-0000-0000-000000000001', '2099-01', 4000, 4000, false);

-- Admin role with explicit finance/treasury/dashboard/alerts denials.
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a1000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select results_eq(
  $$select count(*)::bigint from public.finance_transactions$$,
  array[0::bigint],
  'an explicit finance deny hides finance transactions from an admin'
);

select results_eq(
  $$with changed as (
      update public.finance_transactions set amount = 0
      where id = 'a2000000-0000-0000-0000-000000000001'
      returning 1
    )
    select count(*)::bigint from changed$$,
  array[0::bigint],
  'an explicit finance deny blocks an admin from editing finance transactions'
);

select results_eq(
  $$select count(*)::bigint from public.treasury_accounts$$,
  array[0::bigint],
  'an explicit treasury deny hides treasury accounts from an admin'
);

select throws_ok(
  $$insert into public.alerts (type) values ('matrix_test')$$,
  '42501',
  null,
  'an explicit alerts edit deny blocks an admin from creating alerts'
);

select throws_ok(
  $$select public.performance_dashboard_rpc('2099-01')$$,
  'P0001',
  'Not allowed',
  'an explicit dashboard deny blocks an admin from the performance dashboard'
);

reset role;

-- Finance role with its prefilled role-default rows.
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a1000000-0000-0000-0000-000000000002', true);
set local role authenticated;

select results_eq(
  $$select count(*)::bigint from public.finance_transactions$$,
  array[1::bigint],
  'the finance role defaults still read finance transactions'
);

select results_eq(
  $$select count(*)::bigint from public.treasury_accounts$$,
  array[1::bigint],
  'the finance role defaults still read treasury accounts'
);

select is(
  jsonb_typeof(public.rider_profile_performance_rpc('a4000000-0000-0000-0000-000000000001', '2099-01') -> 'salary'),
  'object',
  'salary viewers receive the rider salary snapshot'
);

reset role;

-- HR role: dashboard by its prefilled rows, but no orders edit.
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a1000000-0000-0000-0000-000000000003', true);
set local role authenticated;

select lives_ok(
  $$select public.performance_dashboard_rpc('2099-01')$$,
  'the hr role defaults still open the performance dashboard'
);

select throws_ok(
  $$select * from public.replace_daily_orders_month_rpc('2099-01', '[]'::jsonb, 'manual', null, null)$$,
  'P0001',
  'Not allowed',
  'roles without orders edit cannot replace a whole order month'
);

select lives_ok(
  $$insert into public.alerts (type) values ('matrix_test')$$,
  'the hr role defaults still create alerts'
);

reset role;

-- Operations role: rider profile by its prefilled rows, salary figures withheld.
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000004","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a1000000-0000-0000-0000-000000000004', true);
set local role authenticated;

select is(
  jsonb_typeof(public.rider_profile_performance_rpc('a4000000-0000-0000-0000-000000000001', '2099-01') -> 'salary'),
  'null',
  'callers without salary view get the rider profile without salary figures'
);

reset role;

rollback;
