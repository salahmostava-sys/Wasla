begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

-- Columns exist with the exact numeric(12,2) type and stay nullable.
select has_column('public', 'employees', 'qiwa_basic_salary', 'qiwa_basic_salary column exists');
select has_column('public', 'employees', 'qiwa_housing_allowance', 'qiwa_housing_allowance column exists');
select has_column('public', 'employees', 'qiwa_transport_allowance', 'qiwa_transport_allowance column exists');
select has_column('public', 'employees', 'qiwa_other_cash_allowances', 'qiwa_other_cash_allowances column exists');

select col_type_is('public', 'employees', 'qiwa_basic_salary', 'numeric(12,2)', 'basic uses numeric(12,2)');
select col_type_is('public', 'employees', 'qiwa_housing_allowance', 'numeric(12,2)', 'housing uses numeric(12,2)');
select col_type_is('public', 'employees', 'qiwa_transport_allowance', 'numeric(12,2)', 'transport uses numeric(12,2)');
select col_type_is('public', 'employees', 'qiwa_other_cash_allowances', 'numeric(12,2)', 'other uses numeric(12,2)');

select col_is_null('public', 'employees', 'qiwa_basic_salary', 'basic remains optional');

-- Zero is a valid, distinct value; components persist exactly.
insert into public.employees (id, name, status, qiwa_basic_salary, qiwa_housing_allowance, qiwa_transport_allowance, qiwa_other_cash_allowances)
values
  ('d1050000-0000-0000-0000-000000000001', 'Qiwa components', 'active', 2000.00, 300.00, 100.00, 100.00),
  ('d1050000-0000-0000-0000-000000000002', 'Qiwa explicit zero housing', 'active', 2500.00, 0.00, 0.00, 0.00);

select results_eq(
  $$select qiwa_basic_salary, qiwa_housing_allowance, qiwa_transport_allowance, qiwa_other_cash_allowances
      from public.employees where id = 'd1050000-0000-0000-0000-000000000001'$$,
  $$values (2000.00::numeric, 300.00::numeric, 100.00::numeric, 100.00::numeric)$$,
  'contractual components persist exactly'
);

select is(
  (select qiwa_housing_allowance from public.employees where id = 'd1050000-0000-0000-0000-000000000002'),
  0.00::numeric,
  'explicit zero allowance is retained (distinct from NULL)'
);

-- Negative rejected.
select throws_ok(
  $$insert into public.employees (id, name, status, qiwa_basic_salary)
    values ('d1050000-0000-0000-0000-000000000003', 'Qiwa negative', 'active', -1)$$,
  '23514', null,
  'negative Qiwa basic salary is rejected'
);

select throws_ok(
  $$insert into public.employees (id, name, status, qiwa_transport_allowance)
    values ('d1050000-0000-0000-0000-000000000004', 'Qiwa negative transport', 'active', -0.01)$$,
  '23514', null,
  'negative Qiwa transport allowance is rejected'
);

-- Non-finite rejected.
select throws_ok(
  $$insert into public.employees (id, name, status, qiwa_housing_allowance)
    values ('d1050000-0000-0000-0000-000000000005', 'Qiwa infinite', 'active', 'Infinity')$$,
  '22003', null,
  'non-finite Qiwa housing allowance is rejected'
);

select * from finish();
rollback;
