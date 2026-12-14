-- F-03 / F-04: direct ledger inserts are limited to bounded opening balances;
-- adjustments and encashment go through RPCs; a second settlement finds zero.
-- (The concurrent double-settle itself needs two sessions and is not asserted here.)
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

insert into auth.users (id, email) values
  ('b4000000-0000-4000-8000-000000000001', 'ledger-writer@example.test'),
  ('b4000000-0000-4000-8000-000000000002', 'ledger-approver@example.test');
update public.profiles set is_active = true where id::text like 'b4000000-%';
delete from public.user_roles where user_id::text like 'b4000000-%';
insert into public.user_roles (user_id, role) values
  ('b4000000-0000-4000-8000-000000000001', 'hr'),
  ('b4000000-0000-4000-8000-000000000002', 'hr');
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay) values
  ('b4000000-0000-4000-8000-000000000001', 'leaves', true, true, false, false, false),
  ('b4000000-0000-4000-8000-000000000002', 'leaves', true, true, false, true, false);
insert into public.employees (id, name, status, join_date) values
  ('b4000000-0000-4000-8000-0000000000e1', 'Ledger guard rider', 'active', '2030-01-15'),
  ('b4000000-0000-4000-8000-0000000000e2', 'Opening rider', 'active', '2030-01-15');

select set_config('request.jwt.claims', '{"sub":"b4000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b4000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$insert into public.leave_ledger (employee_id, entry_date, days, source)
    values ('b4000000-0000-4000-8000-0000000000e1', current_date, 365, 'adjustment')$$,
  '42501', null, 'a writer cannot mint balance with an adjustment');
select throws_ok(
  $$insert into public.leave_ledger (employee_id, entry_date, days, source)
    values ('b4000000-0000-4000-8000-0000000000e1', current_date, 400, 'opening')$$,
  '42501', null, 'an opening balance above the cap is refused');
select throws_ok(
  $$insert into public.leave_ledger (employee_id, entry_date, days, source)
    values ('b4000000-0000-4000-8000-0000000000e2', current_date, 12, 'opening')$$,
  '42501', null, 'a writer without leaves.approve cannot enter an opening balance');
select throws_ok(
  $$select public.add_leave_adjustment('b4000000-0000-4000-8000-0000000000e1', 30, 'x')$$,
  '42501', null, 'adjustments require leaves.approve');

reset role;
select set_config('request.jwt.claims', '{"sub":"b4000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b4000000-0000-4000-8000-000000000002', true);
set local role authenticated;

select lives_ok(
  $$insert into public.leave_ledger (employee_id, entry_date, days, source)
    values ('b4000000-0000-4000-8000-0000000000e2', current_date, 12, 'opening')$$,
  'an approver enters a bounded opening balance');
select lives_ok(
  $$select public.add_leave_adjustment('b4000000-0000-4000-8000-0000000000e1', 10, 'مراجعة')$$,
  'an approver adds an adjustment through the RPC');
select throws_ok(
  $$select public.add_leave_adjustment('b4000000-0000-4000-8000-0000000000e1', 10, '  ')$$,
  null, null, 'an adjustment needs a reason');
select is(
  (select public.settle_leave_balance('b4000000-0000-4000-8000-0000000000e1', 100)),
  1000.00::numeric, 'settlement pays balance times daily wage');
select throws_ok(
  $$select public.settle_leave_balance('b4000000-0000-4000-8000-0000000000e1', 100)$$,
  null, null, 'a second settlement finds a zero balance');
select throws_ok(
  $$insert into public.leave_ledger (employee_id, entry_date, days, source)
    values ('b4000000-0000-4000-8000-0000000000e1', current_date, -5, 'encashment')$$,
  '42501', null, 'encashment cannot be inserted directly even by an approver');

reset role;
select is(
  (select sum(days) from public.leave_ledger where employee_id = 'b4000000-0000-4000-8000-0000000000e1'),
  0::numeric, 'ledger balance is zero after settlement');

select result from finish() as tap(result);
rollback;
