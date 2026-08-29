begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

select has_column(
  'public',
  'employees',
  'qiwa_contract_value',
  'employees expose a dedicated Qiwa contract-value field'
);

select col_type_is(
  'public',
  'employees',
  'qiwa_contract_value',
  'numeric(12,2)',
  'the Qiwa contract value uses an exact numeric type'
);

select is(
  (
    select numeric_precision = 12
       and numeric_scale = 2
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'employees'
      and column_name = 'qiwa_contract_value'
  ),
  true,
  'the Qiwa contract value is limited to numeric(12,2)'
);

select col_is_null(
  'public',
  'employees',
  'qiwa_contract_value',
  'the Qiwa contract value remains optional'
);

insert into public.employees (id, name, status, qiwa_contract_value)
values
  ('c1050000-0000-0000-0000-000000000001', 'Qiwa positive contract', 'active', 8500.75),
  ('c1050000-0000-0000-0000-000000000002', 'Qiwa empty contract', 'active', null);

select results_eq(
  $$select qiwa_contract_value
      from public.employees
      where id = 'c1050000-0000-0000-0000-000000000001'$$,
  array[8500.75::numeric],
  'a non-negative Qiwa contract value is retained exactly'
);

select throws_ok(
  $$insert into public.employees (id, name, status, qiwa_contract_value)
    values ('c1050000-0000-0000-0000-000000000003', 'Qiwa invalid contract', 'active', -1)$$,
  '23514',
  null,
  'negative Qiwa contract values are rejected'
);

select throws_ok(
  $$insert into public.employees (id, name, status, qiwa_contract_value)
    values ('c1050000-0000-0000-0000-000000000004', 'Qiwa non-finite contract', 'active', 'Infinity')$$,
  '22003',
  null,
  'non-finite Qiwa contract values are rejected'
);

select * from finish();
rollback;
