begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

insert into auth.users (id, email)
values ('c0430000-0000-0000-0000-000000000001', 'p0-payroll-authority@example.test');

update public.profiles
set is_active = true
where id = 'c0430000-0000-0000-0000-000000000001';

insert into public.user_roles (user_id, role)
values ('c0430000-0000-0000-0000-000000000001', 'finance');

insert into public.user_permissions (
  user_id,
  permission_key,
  can_view,
  can_edit,
  can_delete,
  can_approve
)
values (
  'c0430000-0000-0000-0000-000000000001',
  'salaries',
  true,
  true,
  false,
  true
);

insert into public.employees (id, name, status, base_salary)
values
  ('c0430000-0000-0000-0000-000000000101', 'Server-authoritative salary employee', 'active', 2500),
  ('c0430000-0000-0000-0000-000000000102', 'Attendance-rule salary employee', 'active', 2500);

select set_config(
  'request.jwt.claims',
  '{"sub":"c0430000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
select set_config('request.jwt.claim.sub', 'c0430000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select *
    from public.approve_salary_records(
      jsonb_build_array(
        jsonb_build_object(
          'employee_id', 'c0430000-0000-0000-0000-000000000101',
          'month_year', '2098-01',
          'base_salary', 2500,
          'allowances', 0,
          'attendance_deduction', 0,
          'advance_deduction', 0,
          'external_deduction', 0,
          'manual_deduction', 0,
          'net_salary', 99999,
          'payment_method', 'cash',
          'sheet_snapshot', jsonb_build_object(
            'platformSalaries', '{}'::jsonb,
            'platformMetrics', '{}'::jsonb,
            'engineBaseSalary', 2500,
            'incentives', 0,
            'sickAllowance', 0,
            'customAdditions', '{}'::jsonb,
            'customDeductions', '{}'::jsonb,
            'violations', 0,
            'advanceDeduction', 0,
            'externalDeduction', 0
          ),
          'expected_version', null
        )
      )
    )$$,
  'an approver can submit a structurally valid approval request'
);

select results_eq(
  $$select net_salary
      from public.salary_records
      where employee_id = 'c0430000-0000-0000-0000-000000000101'
        and month_year = '2098-01'$$,
  array[2500::numeric],
  'the server derives the approved net instead of persisting an attacker supplied final amount'
);

select results_eq(
  $$select attendance_deduction
      from public.salary_records
      where employee_id = 'c0430000-0000-0000-0000-000000000101'
        and month_year = '2098-01'$$,
  array[0::numeric],
  'the adopted no-automatic-attendance-deduction policy is stored explicitly'
);

select throws_ok(
  $$select *
    from public.approve_salary_records(
      jsonb_build_array(
        jsonb_build_object(
          'employee_id', 'c0430000-0000-0000-0000-000000000102',
          'month_year', '2098-01',
          'base_salary', 2500,
          'allowances', 0,
          'attendance_deduction', 50,
          'advance_deduction', 0,
          'external_deduction', 0,
          'manual_deduction', 0,
          'net_salary', 2450,
          'payment_method', 'cash',
          'sheet_snapshot', jsonb_build_object(
            'platformSalaries', '{}'::jsonb,
            'platformMetrics', '{}'::jsonb,
            'engineBaseSalary', 2500,
            'incentives', 0,
            'sickAllowance', 0,
            'customAdditions', '{}'::jsonb,
            'customDeductions', '{}'::jsonb,
            'violations', 0,
            'advanceDeduction', 0,
            'externalDeduction', 0
          ),
          'expected_version', null
        )
      )
    )$$,
  '22023',
  'Automatic attendance deductions are disabled by policy',
  'approval rejects an attempted automatic attendance deduction'
);

select results_eq(
  $$select count(*)::integer
      from public.salary_records
      where employee_id = 'c0430000-0000-0000-0000-000000000102'
        and month_year = '2098-01'$$,
  array[0],
  'a rejected attendance deduction does not create an approved salary record'
);

select ok(
  to_regprocedure('private.authoritative_salary_approval_components(uuid,text,jsonb)') is not null,
  'the approval path has one private server-side component authority'
);

select ok(
  (select prosecdef from pg_proc where oid = 'private.authoritative_salary_approval_components(uuid,text,jsonb)'::regprocedure),
  'the authoritative component calculation is security definer'
);

select is(
  (select array_to_string(proconfig, ',') from pg_proc where oid = 'private.authoritative_salary_approval_components(uuid,text,jsonb)'::regprocedure),
  'search_path=""',
  'the authoritative component calculation pins an empty search path'
);

select ok(
  (select sheet_snapshot->>'externalDeduction' from public.salary_records
    where employee_id = 'c0430000-0000-0000-0000-000000000101'
      and month_year = '2098-01') = '0',
  'the approved snapshot receives the authoritative financial components'
);

select * from finish();
rollback;
