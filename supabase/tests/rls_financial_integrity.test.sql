begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);

-- Create all fixtures as the database owner. The test user starts active but
-- without page permissions, so each permission transition is explicit below.
insert into auth.users (id, email)
values (
  '10000000-0000-0000-0000-000000000001',
  'rls-financial-integrity@example.test'
);

update public.profiles
set is_active = true
where id = '10000000-0000-0000-0000-000000000001';

insert into public.user_roles (user_id, role)
values (
  '10000000-0000-0000-0000-000000000001',
  'viewer'
);

insert into public.user_permissions (
  user_id,
  permission_key,
  can_view,
  can_edit,
  can_delete
)
values
  ('10000000-0000-0000-0000-000000000001', 'orders', false, false, false),
  ('10000000-0000-0000-0000-000000000001', 'apps', false, false, false),
  ('10000000-0000-0000-0000-000000000001', 'salary_schemes', false, false, false),
  ('10000000-0000-0000-0000-000000000001', 'salaries', false, false, false);

insert into public.trade_registers (id, name)
values (
  '20000000-0000-0000-0000-000000000001',
  'RLS test establishment'
);

insert into public.employees (id, name, base_salary)
values (
  '30000000-0000-0000-0000-000000000001',
  'RLS test employee',
  0
);

insert into public.apps (id, name, work_type)
values (
  '40000000-0000-0000-0000-000000000001',
  'RLS test app',
  'hybrid'
);

insert into public.daily_shifts (
  id,
  employee_id,
  app_id,
  date,
  hours_worked
)
values (
  '50000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-000000000001',
  date '2099-01-01',
  8
);

insert into public.app_hybrid_rules (
  id,
  app_id,
  min_hours_for_shift,
  shift_rate
)
values (
  '60000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-000000000001',
  8,
  100
);

select set_config(
  'request.jwt.claims',
  '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
select set_config(
  'wasla.salary_approval_actor',
  '10000000-0000-0000-0000-000000000001',
  true
);

insert into public.salary_records (
  id,
  employee_id,
  month_year,
  base_salary,
  net_salary,
  is_approved,
  approved_by,
  approved_at,
  sheet_snapshot
)
values (
  '70000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000001',
  '2099-01',
  5000,
  5000,
  true,
  '10000000-0000-0000-0000-000000000001',
  now(),
  '{"net_salary": 5000}'::jsonb
);

select set_config('wasla.salary_approval_actor', '', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  '10000000-0000-0000-0000-000000000001',
  true
);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select results_eq(
  $$select count(*)::bigint from public.trade_registers$$,
  array[0::bigint],
  'users without settings or salaries view cannot read trade registers'
);

select results_eq(
  $$select count(*)::bigint from public.get_company_branding()$$,
  array[1::bigint],
  'active users can read the restricted company-branding projection'
);

select results_eq(
  $$select count(*)::bigint from public.daily_shifts$$,
  array[0::bigint],
  'users without orders view cannot read shifts'
);

select throws_ok(
  $$insert into public.daily_shifts (employee_id, app_id, date, hours_worked)
    values (
      '30000000-0000-0000-0000-000000000001',
      '40000000-0000-0000-0000-000000000001',
      date '2099-01-02',
      8
    )$$,
  '42501',
  'new row violates row-level security policy for table "daily_shifts"',
  'users without orders edit cannot insert shifts'
);

select results_eq(
  $$select count(*)::bigint from public.app_hybrid_rules$$,
  array[0::bigint],
  'users without apps or salaries view cannot read hybrid rules'
);

reset role;
update public.user_permissions
set can_view = true
where user_id = '10000000-0000-0000-0000-000000000001'
  and permission_key = 'orders';
set local role authenticated;

select results_eq(
  $$select count(*)::bigint from public.daily_shifts$$,
  array[1::bigint],
  'orders view exposes the employee shift'
);

select throws_ok(
  $$insert into public.daily_shifts (employee_id, app_id, date, hours_worked)
    values (
      '30000000-0000-0000-0000-000000000001',
      '40000000-0000-0000-0000-000000000001',
      date '2099-01-02',
      8
    )$$,
  '42501',
  'new row violates row-level security policy for table "daily_shifts"',
  'orders view alone does not allow shift writes'
);

reset role;
update public.user_permissions
set can_edit = true
where user_id = '10000000-0000-0000-0000-000000000001'
  and permission_key = 'orders';
set local role authenticated;

select results_eq(
  $$update public.daily_shifts
    set hours_worked = 7
    where id = '50000000-0000-0000-0000-000000000001'
    returning id$$,
  $$values ('50000000-0000-0000-0000-000000000001'::uuid)$$,
  'orders edit allows shift updates'
);

reset role;
update public.user_permissions
set can_view = true
where user_id = '10000000-0000-0000-0000-000000000001'
  and permission_key = 'apps';
set local role authenticated;

select results_eq(
  $$select count(*)::bigint from public.app_hybrid_rules$$,
  array[1::bigint],
  'apps view exposes hybrid rules'
);

select results_eq(
  $$update public.app_hybrid_rules
    set shift_rate = 110
    where id = '60000000-0000-0000-0000-000000000001'
    returning id$$,
  $$select id from public.app_hybrid_rules where false$$,
  'apps view alone does not allow hybrid-rule writes'
);

reset role;
update public.user_permissions
set can_edit = true
where user_id = '10000000-0000-0000-0000-000000000001'
  and permission_key = 'apps';
set local role authenticated;

select results_eq(
  $$update public.app_hybrid_rules
    set shift_rate = 110
    where id = '60000000-0000-0000-0000-000000000001'
    returning id$$,
  $$select id from public.app_hybrid_rules where false$$,
  'generic apps edit cannot alter a hybrid payroll rule'
);

reset role;
update public.user_permissions
set can_view = true,
    can_edit = true
where user_id = '10000000-0000-0000-0000-000000000001'
  and permission_key = 'salary_schemes';
set local role authenticated;

select results_eq(
  $$update public.app_hybrid_rules
    set shift_rate = 110
    where id = '60000000-0000-0000-0000-000000000001'
    returning id$$,
  $$values ('60000000-0000-0000-0000-000000000001'::uuid)$$,
  'salary-scheme edit explicitly authorizes hybrid payroll-rule updates'
);

reset role;
update public.user_permissions
set can_view = true,
    can_edit = true,
    can_delete = true
where user_id = '10000000-0000-0000-0000-000000000001'
  and permission_key = 'salaries';
set local role authenticated;

select results_eq(
  $$select count(*)::bigint
    from public.salary_records
    where id = '70000000-0000-0000-0000-000000000001'$$,
  array[1::bigint],
  'salary permission exposes the approved salary record'
);

select throws_ok(
  $$update public.salary_records
    set net_salary = 1
    where id = '70000000-0000-0000-0000-000000000001'$$,
  '55000',
  'Approved salary records cannot be modified; unapprove the record first',
  'approved salary amounts are immutable'
);

select throws_ok(
  $$delete from public.salary_records
    where id = '70000000-0000-0000-0000-000000000001'$$,
  '55000',
  'Approved salary records cannot be deleted; unapprove the record first',
  'approved salary records cannot be deleted'
);

select throws_ok(
  $$update public.salary_records
    set is_approved = false,
        approved_by = null,
        approved_at = null,
        sheet_snapshot = null
    where id = '70000000-0000-0000-0000-000000000001'$$,
  '42501',
  'Salary unapproval transitions must use the approval endpoint',
  'direct salary unapproval is rejected'
);

select throws_ok(
  $$select * from public.unapprove_salary_record(
      '30000000-0000-0000-0000-000000000001',
      '2099-01',
      1
    )$$,
  '42501',
  'Salary approval permission is required',
  'salary edit permission alone does not grant approval'
);

reset role;
update public.user_permissions
set can_approve = true
where user_id = '10000000-0000-0000-0000-000000000001'
  and permission_key = 'salaries';
set local role authenticated;

select results_eq(
  $$select id from public.unapprove_salary_record(
      '30000000-0000-0000-0000-000000000001',
      '2099-01',
      1
    )$$,
  $$values ('70000000-0000-0000-0000-000000000001'::uuid)$$,
  'approval endpoint explicitly unapproves the existing salary row'
);

select results_eq(
  $$select
      (not is_approved)
      and approved_by is null
      and approved_at is null
      and sheet_snapshot is null
    from public.salary_records
    where id = '70000000-0000-0000-0000-000000000001'$$,
  array[true],
  'unapproval clears approval metadata and preserves an editable record'
);

select throws_ok(
  $$select *
    from public.approve_salary_records(
      jsonb_build_array(
        jsonb_build_object(
          'employee_id', '30000000-0000-0000-0000-000000000001',
          'month_year', '2099-01',
          'base_salary', 100,
          'allowances', 0,
          'attendance_deduction', 0,
          'advance_deduction', 0,
          'external_deduction', 0,
          'manual_deduction', 0,
          'net_salary', 100,
          'payment_method', 'cash',
          'sheet_snapshot', jsonb_build_object(
            'net_salary', 100,
            'platformSalaries', jsonb_build_object('RLS test app', 100),
            'engineBaseSalary', 0
          ),
          'expected_version', 999
        )
      )
    )$$,
  'PT409',
  'A salary record changed before approval; reload and try again',
  '2026-08-03 regression: stale approval returns an HTTP conflict without a serialization retry loop'
);

select throws_ok(
  $$update public.salary_records
    set is_approved = true,
        approved_by = '10000000-0000-0000-0000-000000000001',
        approved_at = now(),
        sheet_snapshot = '{"net_salary": 5000}'::jsonb
    where id = '70000000-0000-0000-0000-000000000001'$$,
  '42501',
  'Salary approval transitions must use the approval endpoint',
  'direct salary approval is rejected'
);

select lives_ok(
  $$select count(*)
    from public.approve_salary_records(
      jsonb_build_array(
        jsonb_build_object(
          'employee_id', '30000000-0000-0000-0000-000000000001',
          'month_year', '2099-01',
          'base_salary', 110,
          'allowances', 0,
          'attendance_deduction', 0,
          'advance_deduction', 0,
          'external_deduction', 0,
          'manual_deduction', 0,
          'net_salary', 110,
          'payment_method', 'cash',
          'sheet_snapshot', jsonb_build_object(
            'net_salary', 110,
            'platformSalaries', jsonb_build_object('RLS test app', 110),
            'engineBaseSalary', 0
          ),
          'expected_version', (
            select version
            from public.salary_records
            where id = '70000000-0000-0000-0000-000000000001'
          )
        )
      )
    )$$,
  'approval endpoint accepts the authenticated salary approval request'
);

select results_eq(
  $$select
      salary.is_approved
      and salary.approved_by = '10000000-0000-0000-0000-000000000001'
      and salary.approved_at is not null
      and salary.sheet_snapshot is not null
    from public.salary_records as salary
    where salary.id = '70000000-0000-0000-0000-000000000001'$$,
  array[true],
  'approval endpoint stamps the authenticated actor, time, and snapshot'
);

select throws_ok(
  $$select *
    from public.unapprove_salary_record(
      '30000000-0000-0000-0000-000000000001',
      '2099-01',
      999
    )$$,
  'PT409',
  'A salary record changed before unapproval; reload and try again',
  '2026-08-03 regression: stale unapproval returns an HTTP conflict without a serialization retry loop'
);

select * from finish();
rollback;
