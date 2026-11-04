begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(34);

-- Disposable fixture actors and employees. The test deliberately uses an
-- explicit salary permission row so the RPC exercises the same effective
-- permission path as production, not a role shortcut.
insert into auth.users (id, email)
values
  ('b6000000-0000-0000-0000-000000000001', 'b6-payroll@example.test'),
  ('b6000000-0000-0000-0000-000000000002', 'b6-viewer@example.test'),
  ('b6000000-0000-0000-0000-000000000003', 'b6-approver@example.test'),
  ('b6000000-0000-0000-0000-000000000004', 'b6-payer@example.test');

insert into public.profiles (id, email, name, is_active)
values
  ('b6000000-0000-0000-0000-000000000001', 'b6-payroll@example.test', 'B6 payroll actor', true),
  ('b6000000-0000-0000-0000-000000000002', 'b6-viewer@example.test', 'B6 viewer actor', true),
  ('b6000000-0000-0000-0000-000000000003', 'b6-approver@example.test', 'B6 approval-only actor', true),
  ('b6000000-0000-0000-0000-000000000004', 'b6-payer@example.test', 'B6 payment-only actor', true)
on conflict (id) do update
set email = excluded.email,
    name = excluded.name,
    is_active = excluded.is_active;

insert into public.user_roles (user_id, role)
values
  ('b6000000-0000-0000-0000-000000000001', 'finance'),
  ('b6000000-0000-0000-0000-000000000002', 'viewer'),
  ('b6000000-0000-0000-0000-000000000003', 'finance'),
  ('b6000000-0000-0000-0000-000000000004', 'finance');

insert into public.user_permissions (
  user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay
)
values
  ('b6000000-0000-0000-0000-000000000001', 'salaries', true, true, false, true, true),
  ('b6000000-0000-0000-0000-000000000002', 'salaries', true, true, false, false, false),
  ('b6000000-0000-0000-0000-000000000003', 'salaries', true, true, false, true, false),
  ('b6000000-0000-0000-0000-000000000004', 'salaries', true, true, false, false, true);

-- The remaining pages as the Users & Permissions screen prefills them from the
-- role defaults (the payroll actor reads advance installments through
-- finance view): since 20261104120000 a missing row denies.
insert into public.user_permissions (
  user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay
)
select user_role.user_id, template.permission_key, template.can_view, template.can_edit,
       template.can_delete, template.can_approve, template.can_pay
from public.user_roles as user_role
join private.role_permission_templates as template on template.role = user_role.role
where user_role.user_id::text like 'b6000000-%'
on conflict (user_id, permission_key) do nothing;

insert into public.employees (id, name)
values
  ('b6000000-0000-0000-0000-000000000101', 'B6 employee no advance'),
  ('b6000000-0000-0000-0000-000000000102', 'B6 employee one advance'),
  ('b6000000-0000-0000-0000-000000000103', 'B6 employee multiple advances'),
  ('b6000000-0000-0000-0000-000000000104', 'B6 employee rollback');

insert into public.advances (
  id, employee_id, amount, monthly_amount, total_installments,
  first_deduction_month, status
)
values
  (
    'b6000000-0000-0000-0000-000000000201',
    'b6000000-0000-0000-0000-000000000102',
    100, 100, 1, '2099-02', 'active'
  ),
  (
    'b6000000-0000-0000-0000-000000000202',
    'b6000000-0000-0000-0000-000000000103',
    225, 75, 3, '2099-03', 'active'
  ),
  (
    'b6000000-0000-0000-0000-000000000204',
    'b6000000-0000-0000-0000-000000000104',
    50, 50, 1, '2099-04', 'active'
  );

insert into public.advance_installments (id, advance_id, month_year, amount, status)
values
  ('b6000000-0000-0000-0000-000000000301', 'b6000000-0000-0000-0000-000000000201', '2099-02', 100, 'pending'),
  ('b6000000-0000-0000-0000-000000000302', 'b6000000-0000-0000-0000-000000000202', '2099-03', 60, 'pending'),
  ('b6000000-0000-0000-0000-000000000303', 'b6000000-0000-0000-0000-000000000202', '2099-03', 65, 'deferred'),
  ('b6000000-0000-0000-0000-000000000304', 'b6000000-0000-0000-0000-000000000202', '2099-04', 100, 'pending'),
  ('b6000000-0000-0000-0000-000000000305', 'b6000000-0000-0000-0000-000000000204', '2099-04', 50, 'pending');

select set_config(
  'request.jwt.claims',
  '{"sub":"b6000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
select set_config('wasla.salary_approval_actor', 'b6000000-0000-0000-0000-000000000001', true);

insert into public.salary_records (
  id, employee_id, month_year, base_salary, net_salary, is_approved,
  advance_deduction, approved_by, approved_at, sheet_snapshot
)
values
  (
    'b6000000-0000-0000-0000-000000000401',
    'b6000000-0000-0000-0000-000000000101',
    '2099-01', 1000, 1000, true, 0,
    'b6000000-0000-0000-0000-000000000001', now(),
    '{"advanceInstallmentIds":[]}'::jsonb
  ),
  (
    'b6000000-0000-0000-0000-000000000402',
    'b6000000-0000-0000-0000-000000000102',
    '2099-02', 2000, 1900, true, 100,
    'b6000000-0000-0000-0000-000000000001', now(),
    '{"advanceInstallmentIds":["b6000000-0000-0000-0000-000000000301"]}'::jsonb
  ),
  (
    'b6000000-0000-0000-0000-000000000403',
    'b6000000-0000-0000-0000-000000000103',
    '2099-03', 3000, 2875, true, 125,
    'b6000000-0000-0000-0000-000000000001', now(),
    '{"advanceInstallmentIds":["b6000000-0000-0000-0000-000000000302","b6000000-0000-0000-0000-000000000303"]}'::jsonb
  ),
  (
    'b6000000-0000-0000-0000-000000000404',
    'b6000000-0000-0000-0000-000000000104',
    '2099-04', 4000, 3950, true, 50,
    'b6000000-0000-0000-0000-000000000001', now(),
    '{"advanceInstallmentIds":["b6000000-0000-0000-0000-000000000305"]}'::jsonb
  ),
  (
    'b6000000-0000-0000-0000-000000000405',
    'b6000000-0000-0000-0000-000000000101',
    '2099-05', 500, 500, false, 0, NULL, NULL, '{}'::jsonb
  ),
  (
    'b6000000-0000-0000-0000-000000000406',
    'b6000000-0000-0000-0000-000000000104',
    '2099-06', 600, 550, true, 50,
    'b6000000-0000-0000-0000-000000000001', now(), '{}'::jsonb
  ),
  (
    'b6000000-0000-0000-0000-000000000407',
    'b6000000-0000-0000-0000-000000000101',
    '2099-07', 700, 700, true, 0,
    'b6000000-0000-0000-0000-000000000001', now(),
    '{"advanceInstallmentIds":[]}'::jsonb
  );

select has_column('public', 'salary_records', 'paid_at', 'salary records have durable payment time');
select has_column('public', 'salary_records', 'paid_by', 'salary records have durable payment actor');

-- Execute privilege is restricted to authenticated callers; this is the
-- unauthenticated boundary before the function body can run.
set local role anon;
select set_config('request.jwt.claims', '', true);
select throws_ok(
  $$select * from public.pay_salary('b6000000-0000-0000-0000-000000000401')$$,
  '42501',
  'permission denied for function pay_salary',
  'unauthenticated callers cannot execute the payment RPC'
);
reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"b6000000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);
set local role authenticated;
select throws_ok(
  $$select * from public.pay_salary('b6000000-0000-0000-0000-000000000401')$$,
  '42501',
  'Salary payment permission is required',
  'authenticated users without salary payment permission cannot pay'
);
reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"b6000000-0000-0000-0000-000000000003","role":"authenticated"}',
  true
);
set local role authenticated;
select throws_ok(
  $$select * from public.pay_salary('b6000000-0000-0000-0000-000000000401')$$,
  '42501',
  'Salary payment permission is required',
  'salary approval permission alone does not grant payment authority'
);

select throws_ok(
  $$select * from public.mark_salary_paid('b6000000-0000-0000-0000-000000000401')$$,
  '42501',
  'Salary payment permission is required',
  'the legacy approval-based payment RPC also rejects approval-only users'
);
reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"b6000000-0000-0000-0000-000000000004","role":"authenticated"}',
  true
);
set local role authenticated;
select results_eq(
  $$select payment_state, already_paid, paid_by
    from public.pay_salary('b6000000-0000-0000-0000-000000000407')$$,
  $$values (
    'paid'::text,
    false,
    'b6000000-0000-0000-0000-000000000004'::uuid
  )$$,
  'an explicit payment-only grant can pay without salary approval authority'
);
reset role;

select is(
  (select paid_at is not null
      and paid_by = 'b6000000-0000-0000-0000-000000000004'::uuid
   from public.salary_records
   where id = 'b6000000-0000-0000-0000-000000000407'),
  true,
  'payment-only authority is persisted from the authenticated payment actor'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"b6000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;
select throws_ok(
  $$select * from public.pay_salary('b6000000-0000-0000-0000-000000000405')$$,
  '55000',
  'Only approved salary records can be paid',
  'draft salary records cannot be paid'
);
reset role;

set local role authenticated;
select throws_ok(
  $$select * from public.pay_salary('b6000000-0000-0000-0000-000000000406')$$,
  '55000',
  'Approved salary installment identity is unavailable',
  'historical approved advance deductions without identity are not guessed'
);

select is(
  (select status::text from public.advance_installments where id = 'b6000000-0000-0000-0000-000000000305'),
  'pending',
  'unsafe historical payment rejection leaves installments untouched'
);

select results_eq(
  $$select payment_state, already_paid, paid_by, cardinality(settled_installment_ids)
    from public.pay_salary('b6000000-0000-0000-0000-000000000401')$$,
  $$values ('paid'::text, false, 'b6000000-0000-0000-0000-000000000001'::uuid, 0)$$,
  'an approved salary with no advances is paid atomically'
);

select is(
  (select paid_at is not null and paid_by = 'b6000000-0000-0000-0000-000000000001'::uuid
   from public.salary_records where id = 'b6000000-0000-0000-0000-000000000401'),
  true,
  'payment time and actor are persisted from the authenticated server context'
);

select results_eq(
  $$select payment_state, already_paid, cardinality(settled_installment_ids)
    from public.pay_salary('b6000000-0000-0000-0000-000000000402')$$,
  $$values ('paid'::text, false, 1)$$,
  'one approved installment is settled by the payment command'
);

select is(
  (select status::text from public.advance_installments where id = 'b6000000-0000-0000-0000-000000000301'),
  'deducted',
  'the exact one installment becomes deducted'
);

select is(
  (select status::text from public.advances where id = 'b6000000-0000-0000-0000-000000000201'),
  'completed',
  'an advance completes when all of its installments are deducted'
);

select results_eq(
  $$select payment_state, already_paid, cardinality(settled_installment_ids)
    from public.pay_salary('b6000000-0000-0000-0000-000000000403')$$,
  $$values ('paid'::text, false, 2)$$,
  'multiple approved installments are settled together'
);

select results_eq(
  $$select id, status::text from public.advance_installments
    where id in (
      'b6000000-0000-0000-0000-000000000302',
      'b6000000-0000-0000-0000-000000000303',
      'b6000000-0000-0000-0000-000000000304'
    ) order by id$$,
  $$values
    ('b6000000-0000-0000-0000-000000000302'::uuid, 'deducted'::text),
    ('b6000000-0000-0000-0000-000000000303'::uuid, 'deducted'::text),
    ('b6000000-0000-0000-0000-000000000304'::uuid, 'pending'::text)$$,
  'unrelated installments remain untouched'
);

select is(
  (select status::text from public.advances where id = 'b6000000-0000-0000-0000-000000000202'),
  'active',
  'an advance with an unrelated pending installment is not completed early'
);

select results_eq(
  $$select payment_state, already_paid, paid_at, paid_by, cardinality(settled_installment_ids)
    from public.pay_salary('b6000000-0000-0000-0000-000000000401')$$,
  $$select 'paid'::text, true, paid_at, paid_by, 0
    from public.salary_records
    where id = 'b6000000-0000-0000-0000-000000000401'$$,
  'an already-paid retry returns the authoritative state without mutation'
);

reset role;
select is(
  (select count(*)::integer from public.audit_log
   where table_name = 'salary_records'
     and record_id = 'b6000000-0000-0000-0000-000000000401'
     and action = 'UPDATE'),
  1,
  'an already-paid retry creates no duplicate payment audit event'
);

set local role authenticated;
select throws_ok(
  $$update public.salary_records
    set paid_at = clock_timestamp(), paid_by = 'b6000000-0000-0000-0000-000000000001'
    where id = 'b6000000-0000-0000-0000-000000000402'$$,
  '55000',
  'Paid salary records cannot be modified or reversed',
  'generic salary updates cannot alter protected payment fields'
);

select set_config('wasla.salary_payment_actor', 'b6000000-0000-0000-0000-000000000001', true);
select throws_ok(
  $$update public.salary_records
    set paid_at = clock_timestamp(), paid_by = 'b6000000-0000-0000-0000-000000000001'
    where id = 'b6000000-0000-0000-0000-000000000406'$$,
  '55000',
  'Approved salary records cannot be modified; unapprove the record first',
  'client-controlled payment markers cannot bypass the payment endpoint'
);
reset role;
select set_config('wasla.salary_payment_actor', '', true);

-- Force a failure after the exact installment UPDATE begins to prove the RPC
-- transaction rolls both settlement and payment metadata back together.
reset role;
create or replace function pg_temp.b6_fail_settlement()
returns trigger
language plpgsql
as $$
begin
  raise exception 'b6 rollback sentinel' using errcode = 'P0001';
end;
$$;
create trigger b6_test_fail_settlement
before update of status on public.advance_installments
for each row
when (new.id = 'b6000000-0000-0000-0000-000000000305'::uuid)
execute function pg_temp.b6_fail_settlement();

set local role authenticated;
select throws_ok(
  $$select * from public.pay_salary('b6000000-0000-0000-0000-000000000404')$$,
  'P0001',
  'b6 rollback sentinel',
  'a settlement failure aborts the whole payment transaction'
);
reset role;
drop trigger b6_test_fail_settlement on public.advance_installments;

select is(
  (select paid_at is null from public.salary_records where id = 'b6000000-0000-0000-0000-000000000404'),
  true,
  'payment metadata rolls back after settlement failure'
);

select is(
  (select status::text from public.advance_installments where id = 'b6000000-0000-0000-0000-000000000305'),
  'pending',
  'the installment update rolls back after settlement failure'
);

select throws_ok(
  $$select * from public.unapprove_salary_record(
    'b6000000-0000-0000-0000-000000000101', '2099-01', 2
  )$$,
  '55000',
  'Paid salary records cannot be modified or reversed',
  'the existing unapproval endpoint cannot reverse a paid salary'
);

select is(
  (select is_approved and paid_at is not null from public.salary_records where id = 'b6000000-0000-0000-0000-000000000401'),
  true,
  'a paid salary remains approved and paid after a rejected reversal'
);

select is(
  (select paid_at is null
   from public.salary_records
   where id = 'b6000000-0000-0000-0000-000000000406'),
  true,
  'a completed advance or other installment state never implies salary payment'
);

select results_eq(
  $$select has_function_privilege('authenticated', 'public.pay_salary(uuid)', 'execute')$$,
  $$values (true)$$,
  'authenticated callers have the payment RPC execute grant'
);

select results_eq(
  $$select has_function_privilege('anon', 'public.pay_salary(uuid)', 'execute')$$,
  $$values (false)$$,
  'anonymous callers do not have the payment RPC execute grant'
);

select results_eq(
  $$select pg_get_functiondef('private.pay_salary(uuid)'::regprocedure) like '%FOR UPDATE%'$$,
  $$values (true)$$,
  'the payment RPC locks the salary and settlement rows for concurrency safety'
);

select results_eq(
  $$select has_function_privilege('authenticated', 'public.mark_salary_paid(uuid)', 'execute')$$,
  $$values (true)$$,
  'the legacy payment RPC remains available for compatible authorized clients'
);

select results_eq(
  $$select calc_status from public.salary_records
    where id = 'b6000000-0000-0000-0000-000000000401'$$,
  $$values ('calculated'::text)$$,
  'payment does not repurpose the calculation lifecycle field'
);

select * from finish();
rollback;
