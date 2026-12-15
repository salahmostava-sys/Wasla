-- Leave & travel: return tracking columns, the deploy-day backfill, the
-- record_leave_return RPC and the leave_returns slice of alerts_page_data_rpc.
BEGIN;
SET LOCAL TIME ZONE 'Asia/Riyadh';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;
SELECT no_plan();

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------
SELECT has_column('public', 'leave_requests', 'is_travel', 'is_travel exists');
SELECT has_column('public', 'leave_requests', 'exit_reentry_visa_no', 'visa number exists');
SELECT has_column('public', 'leave_requests', 'exit_reentry_visa_expiry', 'visa expiry exists');
SELECT has_column('public', 'leave_requests', 'returned_on', 'returned_on exists');
SELECT has_column('public', 'leave_requests', 'return_recorded_by', 'return_recorded_by exists');
SELECT has_column('public', 'leave_requests', 'return_recorded_at', 'return_recorded_at exists');
SELECT has_column('public', 'leave_requests', 'return_note', 'return_note exists');

SELECT has_function('public', 'record_leave_return', ARRAY['uuid', 'date', 'text'], 'record_leave_return exists');
SELECT ok(NOT has_function_privilege('anon', 'public.record_leave_return(uuid,date,text)', 'EXECUTE'), 'anon cannot record returns');
SELECT ok(has_function_privilege('authenticated', 'public.record_leave_return(uuid,date,text)', 'EXECUTE'), 'signed-in users may call record_leave_return');
SELECT ok(NOT has_function_privilege('authenticated', 'public.backfill_leave_returns(date)', 'EXECUTE'), 'the backfill is internal');
SELECT ok(NOT has_function_privilege('service_role', 'public.backfill_leave_returns(date)', 'EXECUTE'), 'the backfill is internal to service_role too');

-- ---------------------------------------------------------------------------
-- Fixtures: one employee per request (the overlap trigger rejects overlapping
-- requests of the same employee).
-- ---------------------------------------------------------------------------
INSERT INTO public.leave_types (id, code, name_ar, affects_balance)
VALUES ('1eaf3000-0000-4000-8000-0000000000a1', 'return-test', 'اختبار العودة', false);

INSERT INTO public.employees (id, name, status) VALUES
  ('1eaf0000-0000-4000-8000-000000000001', 'Return ended', 'active'),
  ('1eaf0000-0000-4000-8000-000000000002', 'Return ends today', 'active'),
  ('1eaf0000-0000-4000-8000-000000000003', 'Return pending', 'active'),
  ('1eaf0000-0000-4000-8000-000000000004', 'Return cancelled', 'active'),
  ('1eaf0000-0000-4000-8000-000000000005', 'Return late', 'active'),
  ('1eaf0000-0000-4000-8000-000000000006', 'Return traveller', 'active'),
  ('1eaf0000-0000-4000-8000-000000000007', 'Return long no visa', 'active'),
  ('1eaf0000-0000-4000-8000-000000000008', 'Return already back', 'active');

INSERT INTO public.leave_requests
  (id, employee_id, leave_type_id, start_date, end_date, calendar_days, deducted_days, status,
   is_travel, exit_reentry_visa_no, exit_reentry_visa_expiry)
SELECT r.id::uuid, r.employee_id::uuid, '1eaf3000-0000-4000-8000-0000000000a1'::uuid,
       r.start_date, r.end_date, (r.end_date - r.start_date + 1), 0, r.status,
       r.is_travel, r.visa_no, r.visa_expiry
FROM (VALUES
  ('1eaf1000-0000-4000-8000-000000000001', '1eaf0000-0000-4000-8000-000000000001', current_date - 10, current_date - 3,  'approved',  false, NULL, NULL::date),
  ('1eaf1000-0000-4000-8000-000000000002', '1eaf0000-0000-4000-8000-000000000002', current_date - 5,  current_date,      'approved',  false, NULL, NULL::date),
  ('1eaf1000-0000-4000-8000-000000000003', '1eaf0000-0000-4000-8000-000000000003', current_date - 10, current_date - 3,  'pending',   false, NULL, NULL::date),
  ('1eaf1000-0000-4000-8000-000000000004', '1eaf0000-0000-4000-8000-000000000004', current_date - 10, current_date - 3,  'cancelled', false, NULL, NULL::date),
  ('1eaf1000-0000-4000-8000-000000000005', '1eaf0000-0000-4000-8000-000000000005', current_date - 10, current_date - 2,  'approved',  false, NULL, NULL::date),
  ('1eaf1000-0000-4000-8000-000000000006', '1eaf0000-0000-4000-8000-000000000006', current_date - 3,  current_date + 30, 'approved',  true,  'V-1', current_date + 10),
  ('1eaf1000-0000-4000-8000-000000000007', '1eaf0000-0000-4000-8000-000000000007', current_date - 3,  current_date + 30, 'approved',  false, NULL, NULL::date),
  ('1eaf1000-0000-4000-8000-000000000008', '1eaf0000-0000-4000-8000-000000000008', current_date - 10, current_date - 2,  'approved',  false, NULL, NULL::date)
) AS r(id, employee_id, start_date, end_date, status, is_travel, visa_no, visa_expiry);

-- ---------------------------------------------------------------------------
-- Constraints
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $$UPDATE public.leave_requests SET returned_on = start_date - 1 WHERE id = '1eaf1000-0000-4000-8000-000000000002'$$,
  '23514', NULL, 'a return before the leave starts is rejected');
SELECT throws_ok(
  $$UPDATE public.leave_requests SET exit_reentry_visa_no = 'X' WHERE id = '1eaf1000-0000-4000-8000-000000000002'$$,
  '23514', NULL, 'a visa without travel is rejected');

-- ---------------------------------------------------------------------------
-- Backfill (the migration ran it with current_date; re-run with a later cutoff)
-- ---------------------------------------------------------------------------
SELECT is(public.backfill_leave_returns(current_date - 2), 1,
  'only approved, unreturned leave that ended before the cutoff is backfilled');
SELECT is(
  (SELECT returned_on FROM public.leave_requests WHERE id = '1eaf1000-0000-4000-8000-000000000001'),
  current_date - 2, 'backfilled return is the day after the last leave day');
SELECT is(
  (SELECT return_note FROM public.leave_requests WHERE id = '1eaf1000-0000-4000-8000-000000000001'),
  'سُجّلت تلقائياً عند تفعيل متابعة العودة', 'backfilled rows carry the activation note');
SELECT ok(
  (SELECT returned_on IS NULL FROM public.leave_requests WHERE id = '1eaf1000-0000-4000-8000-000000000005'),
  'leave that ended on the cutoff day is left alone');
SELECT ok(
  (SELECT bool_and(returned_on IS NULL) FROM public.leave_requests
   WHERE id IN ('1eaf1000-0000-4000-8000-000000000003', '1eaf1000-0000-4000-8000-000000000004')),
  'pending and cancelled requests are never backfilled');
SELECT is(public.backfill_leave_returns(current_date - 2), 0, 'the backfill is idempotent');

-- ---------------------------------------------------------------------------
-- record_leave_return as a signed-in hr user with leaves.write
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  ('1eaf2000-0000-4000-8000-000000000001', 'leave-return-hr@example.test'),
  ('1eaf2000-0000-4000-8000-000000000002', 'leave-return-viewer@example.test');
UPDATE public.profiles SET is_active = true, is_super_admin = false
WHERE id IN ('1eaf2000-0000-4000-8000-000000000001', '1eaf2000-0000-4000-8000-000000000002');
INSERT INTO public.user_roles (user_id, role) VALUES
  ('1eaf2000-0000-4000-8000-000000000001', 'hr'),
  ('1eaf2000-0000-4000-8000-000000000002', 'finance');
INSERT INTO public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay) VALUES
  ('1eaf2000-0000-4000-8000-000000000001', 'leaves', true, true, false, false, false),
  ('1eaf2000-0000-4000-8000-000000000002', 'leaves', true, false, false, false, false);

SELECT set_config('request.jwt.claims', '{"sub":"1eaf2000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '1eaf2000-0000-4000-8000-000000000002', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.record_leave_return('1eaf1000-0000-4000-8000-000000000005', current_date, NULL)$$,
  '42501', NULL, 'a user without leaves.write cannot record a return');
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"1eaf2000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '1eaf2000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;

SELECT throws_like(
  $$SELECT public.record_leave_return('1eaf1000-0000-4000-8000-000000000004', current_date, NULL)$$,
  '%معتمدة%', 'a cancelled request cannot get a return');
SELECT throws_like(
  $$SELECT public.record_leave_return('1eaf1000-0000-4000-8000-000000000005', (now() AT TIME ZONE 'Asia/Riyadh')::date + 1, NULL)$$,
  '%بين بداية الإجازة واليوم%', 'a future return date is refused');
SELECT throws_like(
  $$SELECT public.record_leave_return('1eaf1000-0000-4000-8000-000000000005', current_date - 11, NULL)$$,
  '%بين بداية الإجازة واليوم%', 'a return before the leave start is refused');

SELECT throws_ok(
  $$UPDATE public.leave_requests SET returned_on = current_date WHERE id = '1eaf1000-0000-4000-8000-000000000005'$$,
  '42501', NULL, 'a direct PATCH of returned_on is refused even with leaves.write');
SELECT lives_ok(
  $$UPDATE public.leave_requests SET is_travel = true, exit_reentry_visa_no = 'V-9' WHERE id = '1eaf1000-0000-4000-8000-000000000005'$$,
  'travel details stay editable on an approved request');

SELECT lives_ok(
  $$SELECT public.record_leave_return('1eaf1000-0000-4000-8000-000000000008', current_date - 1, '  رجع  ')$$,
  'hr records a return');
RESET ROLE;
SELECT is(
  (SELECT row(returned_on, return_recorded_by, return_note)::text FROM public.leave_requests
   WHERE id = '1eaf1000-0000-4000-8000-000000000008'),
  row(current_date - 1, '1eaf2000-0000-4000-8000-000000000001'::uuid, 'رجع')::text,
  'the return date, recorder and trimmed note are stored');

SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT public.record_leave_return('1eaf1000-0000-4000-8000-000000000008', NULL, NULL)$$,
  'hr undoes a return');
RESET ROLE;
SELECT ok(
  (SELECT returned_on IS NULL AND return_recorded_by IS NULL AND return_recorded_at IS NULL AND return_note IS NULL
   FROM public.leave_requests WHERE id = '1eaf1000-0000-4000-8000-000000000008'),
  'undo clears all four return columns');

-- ---------------------------------------------------------------------------
-- alerts_page_data_rpc -> leave_returns (run as postgres: RLS is not under test)
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE leave_return_ids AS
SELECT (elem ->> 'id')::uuid AS id
FROM jsonb_array_elements(public.alerts_page_data_rpc('2099-01-01') -> 'leave_returns') AS elem;

SELECT ok(EXISTS (SELECT 1 FROM leave_return_ids WHERE id = '1eaf1000-0000-4000-8000-000000000005'),
  'late, unreturned approved leave is in leave_returns');
SELECT ok(EXISTS (SELECT 1 FROM leave_return_ids WHERE id = '1eaf1000-0000-4000-8000-000000000002'),
  'leave ending today is in leave_returns');
SELECT ok(EXISTS (SELECT 1 FROM leave_return_ids WHERE id = '1eaf1000-0000-4000-8000-000000000006'),
  'a long trip whose visa expires within 14 days is in leave_returns');
SELECT ok(NOT EXISTS (SELECT 1 FROM leave_return_ids WHERE id IN (
    '1eaf1000-0000-4000-8000-000000000001',  -- returned (backfilled)
    '1eaf1000-0000-4000-8000-000000000003',  -- pending
    '1eaf1000-0000-4000-8000-000000000004',  -- cancelled
    '1eaf1000-0000-4000-8000-000000000007'   -- ends in 30 days, no visa
  )),
  'returned, pending, cancelled and far-off leave stay out of leave_returns');
SELECT is(
  (SELECT elem ->> 'employee_name'
   FROM jsonb_array_elements(public.alerts_page_data_rpc('2099-01-01') -> 'leave_returns') AS elem
   WHERE elem ->> 'id' = '1eaf1000-0000-4000-8000-000000000006'),
  'Return traveller', 'leave_returns rows carry the employee name');

-- ---------------------------------------------------------------------------
-- Deleting the recorder: the FK sets return_recorded_by to NULL; the guard
-- trigger must not block that cascade (it runs as the table owner).
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"1eaf2000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '1eaf2000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT public.record_leave_return('1eaf1000-0000-4000-8000-000000000005', current_date - 1, NULL)$$,
  'hr records the late rider return');
RESET ROLE;
-- the deletion comes from another actor, not the deleted user's own session
SELECT set_config('request.jwt.claims', '', true);
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT lives_ok(
  $$DELETE FROM auth.users WHERE id = '1eaf2000-0000-4000-8000-000000000001'$$,
  'deleting the user who recorded a return is not blocked by the guard');
SELECT ok(
  (SELECT returned_on = current_date - 1 AND return_recorded_by IS NULL
   FROM public.leave_requests WHERE id = '1eaf1000-0000-4000-8000-000000000005'),
  'the return survives with its recorder cleared');

SELECT * FROM finish();
ROLLBACK;
