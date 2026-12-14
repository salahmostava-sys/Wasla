-- F-07: employee deletion cascades through the append-only ledger.
-- F-08: negative / zero finance amounts are refused.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

insert into public.employees (id, name, status, join_date) values
  ('b5000000-0000-4000-8000-0000000000e1', 'Cascade rider', 'active', '2030-01-15'),
  ('b5000000-0000-4000-8000-0000000000e2', 'Kept rider', 'active', '2030-01-15');
insert into public.leave_ledger (employee_id, entry_date, days, source) values
  ('b5000000-0000-4000-8000-0000000000e1', current_date, 10, 'opening'),
  ('b5000000-0000-4000-8000-0000000000e2', current_date, 10, 'opening');

select throws_ok(
  $$delete from public.leave_ledger where employee_id = 'b5000000-0000-4000-8000-0000000000e2'$$,
  'P0001', null, 'a ledger row of an existing employee still cannot be deleted');
select throws_ok(
  $$update public.leave_ledger set days = 99 where employee_id = 'b5000000-0000-4000-8000-0000000000e2'$$,
  'P0001', null, 'a ledger row still cannot be updated');
select lives_ok(
  $$delete from public.employees where id = 'b5000000-0000-4000-8000-0000000000e1'$$,
  'deleting an employee with leave history succeeds');
select is(
  (select count(*)::integer from public.leave_ledger where employee_id = 'b5000000-0000-4000-8000-0000000000e1'),
  0, 'the deleted employee ledger rows went with the employee');

select throws_ok(
  $$insert into public.external_deductions (employee_id, amount, apply_month)
    values ('b5000000-0000-4000-8000-0000000000e2', -1000, '2030-01')$$,
  '23514', null, 'a negative external deduction is refused');
select throws_ok(
  $$insert into public.advances (employee_id, amount, total_installments, monthly_amount, first_deduction_month)
    values ('b5000000-0000-4000-8000-0000000000e2', 500, 1, -500, '2030-01')$$,
  '23514', null, 'a negative monthly advance amount is refused');
select throws_ok(
  $$insert into public.advances (employee_id, amount, total_installments, monthly_amount, first_deduction_month)
    values ('b5000000-0000-4000-8000-0000000000e2', 500, 0, 500, '2030-01')$$,
  '23514', null, 'zero installments are refused');

select result from finish() as tap(result);
rollback;
