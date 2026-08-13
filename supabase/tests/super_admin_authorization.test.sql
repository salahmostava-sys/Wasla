begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

-- Fixture users
insert into auth.users (id, email)
values
  ('b1000000-0000-0000-0000-000000000001', 'super.admin@example.test'),
  ('b1000000-0000-0000-0000-000000000002', 'regular.admin@example.test'),
  ('b1000000-0000-0000-0000-000000000003', 'finance.user@example.test'),
  ('b1000000-0000-0000-0000-000000000004', 'operations.user@example.test'),
  ('b1000000-0000-0000-0000-000000000005', 'delegate.user@example.test'),
  ('b1000000-0000-0000-0000-000000000006', 'inactive.super@example.test');

insert into public.profiles (id, email, name, is_active, is_super_admin)
values
  ('b1000000-0000-0000-0000-000000000001', 'super.admin@example.test', 'Super Admin', true, false),
  ('b1000000-0000-0000-0000-000000000002', 'regular.admin@example.test', 'Regular Admin', true, false),
  ('b1000000-0000-0000-0000-000000000003', 'finance.user@example.test', 'Finance User', true, false),
  ('b1000000-0000-0000-0000-000000000004', 'operations.user@example.test', 'Operations User', true, false),
  ('b1000000-0000-0000-0000-000000000005', 'delegate.user@example.test', 'Delegate User', true, false),
  ('b1000000-0000-0000-0000-000000000006', 'inactive.super@example.test', 'Inactive Super', false, false)
on conflict (id) do update
set email = excluded.email,
    name = excluded.name,
    is_active = excluded.is_active;

-- A/B: bootstrap (before fixture isolation clears Salah flag in-transaction)
select ok(
  (select count(*) = 1 from auth.users u where lower(u.email) = lower('Salah@gmail.com')),
  'bootstrap email resolves to exactly one auth.users row case-insensitively'
);

select ok(
  (
    select p.is_super_admin
    from public.profiles p
    join auth.users u on u.id = p.id
    where lower(u.email) = lower('Salah@gmail.com')
  ),
  'Salah@gmail.com is bootstrapped as Super Admin before fixture isolation'
);

-- Fixture baseline state
update public.profiles
set is_active = true, is_super_admin = false
where id in (
  'b1000000-0000-0000-0000-000000000001',
  'b1000000-0000-0000-0000-000000000002',
  'b1000000-0000-0000-0000-000000000003',
  'b1000000-0000-0000-0000-000000000004',
  'b1000000-0000-0000-0000-000000000005',
  'b1000000-0000-0000-0000-000000000006'
);

update public.profiles
set is_super_admin = true
where id = 'b1000000-0000-0000-0000-000000000001';

-- Isolate fixture from bootstrap Super Admin (safe once fixture super admin exists)
update public.profiles
set is_super_admin = false
where id in (
  select u.id from auth.users u where lower(u.email) = lower('Salah@gmail.com')
);

update public.profiles
set is_super_admin = true, is_active = false
where id = 'b1000000-0000-0000-0000-000000000006';

insert into public.user_roles (user_id, role)
values
  ('b1000000-0000-0000-0000-000000000001', 'admin'),
  ('b1000000-0000-0000-0000-000000000002', 'admin'),
  ('b1000000-0000-0000-0000-000000000003', 'finance'),
  ('b1000000-0000-0000-0000-000000000004', 'operations'),
  ('b1000000-0000-0000-0000-000000000005', 'viewer'),
  ('b1000000-0000-0000-0000-000000000006', 'admin')
on conflict (user_id, role) do nothing;

insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve)
values
  ('b1000000-0000-0000-0000-000000000002', 'salaries', false, false, false, false),
  ('b1000000-0000-0000-0000-000000000003', 'salaries', false, false, false, false),
  ('b1000000-0000-0000-0000-000000000004', 'salaries', true, false, false, false),
  ('b1000000-0000-0000-0000-000000000005', 'settings', true, true, false, false)
on conflict (user_id, permission_key) do update
set can_view = excluded.can_view,
    can_edit = excluded.can_edit,
    can_delete = excluded.can_delete,
    can_approve = excluded.can_approve;

insert into public.employees (id, name)
values ('b2000000-0000-0000-0000-000000000001', 'Super admin RLS employee')
on conflict (id) do nothing;

insert into public.salary_records (
  id, employee_id, month_year, base_salary, net_salary, is_approved, sheet_snapshot
)
values (
  'b3000000-0000-0000-0000-000000000001',
  'b2000000-0000-0000-0000-000000000001',
  '2099-02',
  1000,
  1000,
  false,
  '{"net_salary": 1000}'::jsonb
)
on conflict (id) do nothing;

select ok(
  private.is_super_admin('b1000000-0000-0000-0000-000000000001'),
  'active Super Admin profile resolves through private.is_super_admin'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"b1000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select ok(public.has_permission('salaries', 'view'), 'Super Admin has_permission returns true');
select results_eq(
  $$select count(*)::bigint from public.salary_records where id = 'b3000000-0000-0000-0000-000000000001'$$,
  array[1::bigint],
  'Super Admin can read salary_records via RLS'
);

select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000002', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"b1000000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);

select ok(not public.has_permission('salaries', 'view'), 'Regular admin custom salaries deny enforced in has_permission');
select results_eq(
  $$select count(*)::bigint from public.salary_records where id = 'b3000000-0000-0000-0000-000000000001'$$,
  array[0::bigint],
  'Regular admin with custom salaries deny blocked by RLS'
);

select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000003', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"b1000000-0000-0000-0000-000000000003","role":"authenticated"}',
  true
);

select ok(not public.has_permission('salaries', 'view'), 'Finance custom salaries deny enforced');
select results_eq(
  $$select count(*)::bigint from public.salary_records where id = 'b3000000-0000-0000-0000-000000000001'$$,
  array[0::bigint],
  'Finance role default bypass does not defeat custom salaries deny'
);

select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000004', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"b1000000-0000-0000-0000-000000000004","role":"authenticated"}',
  true
);

select ok(public.has_permission('salaries', 'view'), 'Operations explicit salaries allow honored');
select results_eq(
  $$select count(*)::bigint from public.salary_records where id = 'b3000000-0000-0000-0000-000000000001'$$,
  array[1::bigint],
  'Operations custom salaries allow grants DB access'
);

select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000006', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"b1000000-0000-0000-0000-000000000006","role":"authenticated"}',
  true
);

select ok(not public.has_permission('salaries', 'view'), 'Inactive Super Admin does not receive access');

-- G: self-escalation blocked for authenticated regular admin
select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000002', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"b1000000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$update public.profiles set is_super_admin = true where id = 'b1000000-0000-0000-0000-000000000002'$$,
  'Only Super Admin can grant or revoke Super Admin status',
  'Regular admin cannot self-escalate to Super Admin'
);

reset role;

-- H: delegate cannot grant Super Admin
select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000005', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"b1000000-0000-0000-0000-000000000005","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$update public.profiles set is_super_admin = true where id = 'b1000000-0000-0000-0000-000000000004'$$,
  'Only Super Admin can grant or revoke Super Admin status',
  'Settings delegate cannot grant Super Admin to another account'
);

reset role;

select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000001', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"b1000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$update public.profiles set is_super_admin = false where id = 'b1000000-0000-0000-0000-000000000001'$$,
  'Cannot demote or deactivate the last active Super Admin',
  'Last active Super Admin cannot be demoted in fixture with single active super admin'
);

reset role;

-- J: second Super Admin grant/revoke (elevated postgres for grant, then authenticated revoke path)
update public.profiles
set is_super_admin = true
where id = 'b1000000-0000-0000-0000-000000000004';

update public.profiles
set is_super_admin = false
where id = 'b1000000-0000-0000-0000-000000000001';

select ok(
  private.is_super_admin('b1000000-0000-0000-0000-000000000004')
  and not private.is_super_admin('b1000000-0000-0000-0000-000000000001'),
  'After two Super Admins exist, one may be safely revoked'
);

select * from finish();
rollback;
