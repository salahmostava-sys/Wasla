-- F-01: leaves.write alone must not approve a leave request or change its
-- deducted days / employee by a direct UPDATE; approve_leave_request keeps working.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

-- Production lets authenticated execute the two attendance helpers (drift from the
-- migrations, which only revoke PUBLIC; reconciliation_baseline asserts the intended
-- state). The approval RPCs call them as the signed-in user, so grant them here, in
-- this rolled-back transaction only.
grant execute on function public.apply_leave_to_attendance(uuid) to authenticated;
grant execute on function public.revoke_leave_from_attendance(uuid) to authenticated;

insert into auth.users (id, email)
values
  ('b2000000-0000-4000-8000-000000000001', 'leave-writer@example.test'),
  ('b2000000-0000-4000-8000-000000000002', 'leave-approver@example.test');

update public.profiles
set is_active = true, is_super_admin = false
where id in ('b2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000002');

insert into public.user_roles (user_id, role)
values
  ('b2000000-0000-4000-8000-000000000001', 'hr'),
  ('b2000000-0000-4000-8000-000000000002', 'hr');

insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
values
  ('b2000000-0000-4000-8000-000000000001', 'leaves', true, true, false, false, false),
  ('b2000000-0000-4000-8000-000000000002', 'leaves', true, true, false, true, false),
  -- approving writes the leave days into attendance as the signed-in approver
  ('b2000000-0000-4000-8000-000000000002', 'attendance', true, true, false, false, false);

insert into public.employees (id, name, status, join_date)
values
  ('b2000000-0000-4000-8000-0000000000e1', 'Leave guard rider', 'active', '2030-01-15'),
  ('b2000000-0000-4000-8000-0000000000e2', 'Other rider', 'active', '2030-01-15');

insert into public.leave_types (id, code, name_ar, affects_balance)
values ('b2000000-0000-4000-8000-0000000000a1', 'guard-test', 'اختبار', true);

insert into public.leave_requests (id, employee_id, leave_type_id, start_date, end_date, calendar_days, deducted_days)
values
  ('b2000000-0000-4000-8000-0000000000c1', 'b2000000-0000-4000-8000-0000000000e1', 'b2000000-0000-4000-8000-0000000000a1', '2030-03-01', '2030-03-03', 3, 3),
  ('b2000000-0000-4000-8000-0000000000c2', 'b2000000-0000-4000-8000-0000000000e1', 'b2000000-0000-4000-8000-0000000000a1', '2030-04-01', '2030-04-03', 3, 3);

-- ── Writer without leaves.approve ───────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"b2000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$update public.leave_requests set status = 'approved' where id = 'b2000000-0000-4000-8000-0000000000c1'$$,
  '42501', null, 'a writer cannot approve by direct UPDATE');
select throws_ok(
  $$update public.leave_requests set deducted_days = 0 where id = 'b2000000-0000-4000-8000-0000000000c1'$$,
  '42501', null, 'a writer cannot change deducted_days by direct UPDATE');
select throws_ok(
  $$update public.leave_requests set employee_id = 'b2000000-0000-4000-8000-0000000000e2' where id = 'b2000000-0000-4000-8000-0000000000c1'$$,
  '42501', null, 'a writer cannot move a request to another employee');
select throws_ok(
  $$insert into public.leave_requests (employee_id, leave_type_id, start_date, end_date, calendar_days, deducted_days, status)
    values ('b2000000-0000-4000-8000-0000000000e2', 'b2000000-0000-4000-8000-0000000000a1', '2030-06-01', '2030-06-02', 2, 0, 'approved')$$,
  '42501', null, 'a writer cannot insert an already approved request');
select lives_ok(
  $$update public.leave_requests set reason = 'edited', flight_ticket_notes = 'n' where id = 'b2000000-0000-4000-8000-0000000000c1'$$,
  'a writer still edits reason and flight-ticket fields');
select lives_ok(
  $$insert into public.leave_requests (employee_id, leave_type_id, start_date, end_date, calendar_days, deducted_days)
    values ('b2000000-0000-4000-8000-0000000000e2', 'b2000000-0000-4000-8000-0000000000a1', '2030-07-01', '2030-07-02', 2, 2)$$,
  'a writer still creates a pending request');
select throws_ok(
  $$select public.approve_leave_request('b2000000-0000-4000-8000-0000000000c1')$$,
  '42501', null, 'the approve RPC still requires leaves.approve');

-- ── Approver through the RPCs ───────────────────────────────────────────────
reset role;
select set_config('request.jwt.claims', '{"sub":"b2000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000002', true);
set local role authenticated;

select lives_ok(
  $$select public.approve_leave_request('b2000000-0000-4000-8000-0000000000c1')$$,
  'an approver approves through the RPC');
select lives_ok(
  $$select public.reject_leave_request('b2000000-0000-4000-8000-0000000000c2')$$,
  'an approver rejects through the RPC');
select throws_ok(
  $$update public.leave_requests set status = 'pending' where id = 'b2000000-0000-4000-8000-0000000000c1'$$,
  '42501', null, 'even an approver cannot rewrite status outside the RPCs');

select throws_ok(
  $$update public.leave_requests set start_date = '2030-03-10', end_date = '2030-03-12' where id = 'b2000000-0000-4000-8000-0000000000c1'$$,
  '42501', null, 'dates of an approved request cannot be edited directly');

reset role;
select is(
  (select count(*)::integer from public.leave_ledger
   where ref_id = 'b2000000-0000-4000-8000-0000000000c1' and source = 'request' and days = -3),
  1, 'approval still posts the ledger deduction');

set local role authenticated;
select lives_ok(
  $$select public.cancel_leave_request('b2000000-0000-4000-8000-0000000000c1')$$,
  'cancel still works through the RPC');
reset role;
select is(
  (select count(*)::integer from public.leave_ledger
   where ref_id = 'b2000000-0000-4000-8000-0000000000c1' and source = 'adjustment' and days = 3),
  1, 'cancel still refunds the days');

rollback;
