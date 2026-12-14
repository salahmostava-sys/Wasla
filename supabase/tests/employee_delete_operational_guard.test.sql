-- R-2: an employee with payroll/order/advance history cannot be deleted by a user who is not
-- allowed to read those tables (RLS used to hide them from the INVOKER pre-check).
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

insert into auth.users (id, email) values ('b6000000-0000-4000-8000-000000000001', 'emp-delete@example.test');
update public.profiles set is_active = true where id = 'b6000000-0000-4000-8000-000000000001';
delete from public.user_roles where user_id = 'b6000000-0000-4000-8000-000000000001';
insert into public.user_roles (user_id, role) values ('b6000000-0000-4000-8000-000000000001', 'hr');
-- may delete employees, but has no row for salaries / finance, so cannot read salary_records
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
values ('b6000000-0000-4000-8000-000000000001', 'employees', true, true, true, false, false);

insert into public.employees (id, name, status, join_date) values
  ('b6000000-0000-4000-8000-0000000000e1', 'Rider with payroll', 'active', '2030-01-15'),
  ('b6000000-0000-4000-8000-0000000000e2', 'Rider with nothing', 'active', '2030-01-15'),
  ('b6000000-0000-4000-8000-0000000000e3', 'Rider with advance', 'active', '2030-01-15');
insert into public.attendance (employee_id, date, status)
values ('b6000000-0000-4000-8000-0000000000e1', '2030-02-01', 'present');
insert into public.advances (employee_id, amount, total_installments, monthly_amount, first_deduction_month)
values ('b6000000-0000-4000-8000-0000000000e3', 100, 1, 100, '2030-02');

select set_config('request.jwt.claims', '{"sub":"b6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b6000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$delete from public.employees where id = 'b6000000-0000-4000-8000-0000000000e1'$$,
  '23503', null, 'an employee with attendance cannot be deleted');
select throws_ok(
  $$delete from public.employees where id = 'b6000000-0000-4000-8000-0000000000e3'$$,
  '23503', null, 'an employee with an advance cannot be deleted even if the caller cannot read advances');
select lives_ok(
  $$delete from public.employees where id = 'b6000000-0000-4000-8000-0000000000e2'$$,
  'an employee without records can still be deleted');

reset role;
select is(
  (select count(*)::integer from public.employees where id in ('b6000000-0000-4000-8000-0000000000e1', 'b6000000-0000-4000-8000-0000000000e3')),
  2, 'the protected employees are still there');
delete from public.employees where id = 'b6000000-0000-4000-8000-0000000000e1';
select is(
  (select count(*)::integer from public.employees where id = 'b6000000-0000-4000-8000-0000000000e1'),
  0, 'the postgres role (migrations / maintenance) is not restricted');

select result from finish() as tap(result);
rollback;
