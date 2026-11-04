BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;
SELECT no_plan();

-- Regression: editing a header and rebuilding its installments must be one
-- transaction; importing a workbook must not create unscheduled or duplicate debt.
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.edit_advance_with_installments(uuid,jsonb,jsonb)'::regprocedure), 'edit executes with caller RLS');
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.import_advances_with_installments(text,jsonb)'::regprocedure), 'import executes with caller RLS');
SELECT ok(NOT has_function_privilege('anon', 'public.edit_advance_with_installments(uuid,jsonb,jsonb)', 'EXECUTE'), 'anonymous users cannot edit debt');
SELECT ok(NOT has_function_privilege('anon', 'public.import_advances_with_installments(text,jsonb)', 'EXECUTE'), 'anonymous users cannot import debt');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.advance_import_batches'::regclass), 'import receipts are protected by RLS');

SELECT results_eq(
  $$SELECT month_year, amount FROM public.advance_installment_schedule('2030-12', 1.01, 3)$$,
  $$VALUES ('2030-12'::text, .33::numeric), ('2031-01', .33::numeric), ('2031-02', .35::numeric)$$,
  'installments retain halalas and cross year boundaries with remainder in the last month'
);
SELECT results_eq(
  $$SELECT amount FROM public.advance_installment_schedule('2031-01', .07, 7)$$,
  $$SELECT .01::numeric FROM generate_series(1, 7)$$,
  'seven halalas create exactly seven positive one-halala installments'
);
SELECT throws_ok($$SELECT * FROM public.advance_installment_schedule('2031-13', 1, 1)$$, '22023', NULL, 'invalid calendar months are rejected');
SELECT throws_ok($$SELECT * FROM public.advance_installment_schedule('2031-01', 0, 1)$$, '22023', NULL, 'zero debt is rejected');
SELECT throws_ok($$SELECT * FROM public.advance_installment_schedule('2031-01', .01, 2)$$, '22023', NULL, 'a schedule cannot create zero-value installments');
SELECT results_eq($$SELECT amount FROM public.advance_installment_schedule('2031-01', 1, 3)$$,
  $$VALUES (.33::numeric), (.33::numeric), (.34::numeric)$$, 'whole-riyal totals retain the last halala remainder');
SELECT results_eq($$SELECT amount FROM public.advance_installment_schedule('2031-01', .05, 4)$$,
  $$VALUES (.01::numeric), (.01::numeric), (.01::numeric), (.02::numeric)$$, 'five halalas never round into zero or negative installments');
SELECT results_eq($$SELECT month_year, amount FROM public.advance_installment_schedule('2026-12', 10, 3)$$,
  $$VALUES ('2026-12'::text, 3.33::numeric), ('2027-01', 3.33::numeric), ('2027-02', 3.34::numeric)$$, 'December rollover retains exact cents');
SELECT throws_ok($$SELECT * FROM public.advance_installment_schedule('2031-01', -1, 1)$$, '22023', NULL, 'negative debt cannot be scheduled');
SELECT throws_ok($$SELECT * FROM public.advance_installment_schedule('2031-01', 1, 0)$$, '22023', NULL, 'zero installment count is rejected');
SELECT throws_ok($$SELECT * FROM public.advance_installment_schedule('2031-01', 1, '1.5')$$, '22P02', NULL, 'fractional installment counts cannot enter the integer database contract');
SELECT throws_ok($$SELECT * FROM public.advance_installment_schedule('9999-12', .02, 2)$$, '22023', NULL, 'schedules cannot exceed supported calendar years');

INSERT INTO auth.users(id, email) VALUES
  ('ad710000-0000-4000-8000-000000000001', 'advance-atomic-admin@example.test'),
  ('ad710000-0000-4000-8000-000000000002', 'advance-atomic-other-admin@example.test'),
  ('ad710000-0000-4000-8000-000000000003', 'advance-atomic-viewer@example.test');
INSERT INTO public.profiles(id, name, email, is_active) VALUES
  ('ad710000-0000-4000-8000-000000000001', 'Advance admin', 'advance-atomic-admin@example.test', true),
  ('ad710000-0000-4000-8000-000000000002', 'Other advance admin', 'advance-atomic-other-admin@example.test', true),
  ('ad710000-0000-4000-8000-000000000003', 'Unprivileged user', 'advance-atomic-viewer@example.test', true)
ON CONFLICT(id) DO UPDATE SET is_active = true;
INSERT INTO public.user_roles(user_id, role) VALUES
  ('ad710000-0000-4000-8000-000000000001', 'admin'),
  ('ad710000-0000-4000-8000-000000000002', 'admin');
-- Explicit rows as the Users & Permissions screen prefills them from the role
-- defaults: since 20261104120000 a missing row denies.
INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
SELECT user_role.user_id, template.permission_key, template.can_view, template.can_edit,
       template.can_delete, template.can_approve, template.can_pay
FROM public.user_roles AS user_role
JOIN private.role_permission_templates AS template ON template.role = user_role.role
WHERE user_role.user_id::text LIKE 'ad710000-%'
ON CONFLICT (user_id, permission_key) DO NOTHING;
INSERT INTO public.employees(id, name) VALUES
  ('ad710000-0000-4000-8000-000000000101', 'Atomic advance employee'),
  ('ad710000-0000-4000-8000-000000000102', 'Workbook advance employee');
INSERT INTO public.advances(id, employee_id, amount, monthly_amount, total_installments, first_deduction_month, disbursement_date, note)
VALUES ('ad710000-0000-4000-8000-000000000201', 'ad710000-0000-4000-8000-000000000101', 1.01, .34, 3, '2031-01', '2030-12-20', 'Original');
INSERT INTO public.advance_installments(id, advance_id, month_year, amount, status, deducted_at, notes) VALUES
  ('ad710000-0000-4000-8000-000000000301', 'ad710000-0000-4000-8000-000000000201', '2031-01', .33, 'deducted', '2031-01-31T12:00:00Z', 'Paid receipt'),
  ('ad710000-0000-4000-8000-000000000302', 'ad710000-0000-4000-8000-000000000201', '2031-03', .33, 'deferred', NULL, 'Deferred reason'),
  ('ad710000-0000-4000-8000-000000000303', 'ad710000-0000-4000-8000-000000000201', '2031-02', .35, 'pending', NULL, NULL);

-- Immutable expectations represent the row originally loaded by the editor.
CREATE TEMP TABLE advance_edit_fixture AS
SELECT id, jsonb_build_object(
  'amount', amount, 'monthly_amount', monthly_amount,
  'total_installments', total_installments, 'first_deduction_month', first_deduction_month,
  'disbursement_date', disbursement_date, 'status', status, 'note', note, 'attachment_url', attachment_url
) AS expected,
jsonb_build_object(
  'amount', amount, 'monthly_amount', monthly_amount, 'first_deduction_month', first_deduction_month,
  'disbursement_date', disbursement_date, 'status', status, 'note', note, 'attachment_url', attachment_url
) AS payload
FROM public.advances WHERE id = 'ad710000-0000-4000-8000-000000000201';
CREATE TEMP TABLE advance_children_before AS
SELECT id, month_year, amount, status, deducted_at, notes
FROM public.advance_installments WHERE advance_id = 'ad710000-0000-4000-8000-000000000201';
CREATE TEMP TABLE advance_import_fixture AS
SELECT jsonb_build_array(jsonb_build_object(
  'employee_id', 'ad710000-0000-4000-8000-000000000102',
  'amount', 1.01, 'monthly_amount', .34, 'total_installments', 3,
  'first_deduction_month', '2032-12', 'disbursement_date', '2032-12-01',
  'status', 'active', 'note', 'Atomic workbook'
)) AS rows;
GRANT SELECT ON advance_edit_fixture, advance_children_before, advance_import_fixture TO authenticated;

SELECT set_config('request.jwt.claims', '{"sub":"ad710000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'ad710000-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT public.edit_advance_with_installments(id, payload || '{"note":"Note only"}'::jsonb, expected) FROM advance_edit_fixture$$,
  'note-only editing succeeds without rebuilding debt'
);
SELECT results_eq(
  $$SELECT id, month_year, amount, status, deducted_at, notes FROM public.advance_installments WHERE advance_id = 'ad710000-0000-4000-8000-000000000201' ORDER BY id$$,
  $$SELECT id, month_year, amount, status, deducted_at, notes FROM advance_children_before ORDER BY id$$,
  'note-only editing preserves every installment identity and payment field'
);
SELECT throws_ok(
  $$SELECT public.edit_advance_with_installments(id, payload || '{"note":"Stale overwrite"}'::jsonb, expected) FROM advance_edit_fixture$$,
  '40001', NULL, 'an editor with an old snapshot cannot overwrite a newer edit'
);
SELECT is((SELECT note FROM public.advances WHERE id = 'ad710000-0000-4000-8000-000000000201'), 'Note only', 'stale edit leaves the current note intact');
RESET ROLE;
UPDATE advance_edit_fixture SET expected = expected || '{"note":"Note only"}'::jsonb, payload = payload || '{"note":"Note only"}'::jsonb;

-- Deliberately fail at the final persistence boundary, after header/delete work.
CREATE FUNCTION pg_temp.reject_test_installment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.advance_id = 'ad710000-0000-4000-8000-000000000201' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Injected installment failure';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER reject_test_installment BEFORE INSERT ON public.advance_installments
FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_test_installment();
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.edit_advance_with_installments(id, payload || '{"amount":1.03,"monthly_amount":0.26}'::jsonb, expected) FROM advance_edit_fixture$$,
  '23514', 'Injected installment failure', 'a child insertion error is visible to the editor'
);
SELECT is((SELECT amount FROM public.advances WHERE id = 'ad710000-0000-4000-8000-000000000201'), 1.01::numeric, 'child failure rolls back the parent amount');
SELECT results_eq(
  $$SELECT id, month_year, amount, status, deducted_at, notes FROM public.advance_installments WHERE advance_id = 'ad710000-0000-4000-8000-000000000201' ORDER BY id$$,
  $$SELECT id, month_year, amount, status, deducted_at, notes FROM advance_children_before ORDER BY id$$,
  'child failure restores deleted pending installments as well as preserved payments'
);
RESET ROLE;
DROP TRIGGER reject_test_installment ON public.advance_installments;
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.edit_advance_with_installments(id, payload || '{"amount":0.65}'::jsonb, expected) FROM advance_edit_fixture$$,
  '22023', NULL, 'total debt cannot fall below deducted and deferred commitments'
);
SELECT lives_ok(
  $$SELECT public.edit_advance_with_installments(id, payload || '{"amount":1.03,"monthly_amount":0.26}'::jsonb, expected) FROM advance_edit_fixture$$,
  'a valid financial change rebuilds the remaining schedule atomically'
);
SELECT results_eq(
  $$SELECT id, month_year, amount, status, deducted_at, notes FROM public.advance_installments WHERE advance_id = 'ad710000-0000-4000-8000-000000000201' AND status <> 'pending' ORDER BY id$$,
  $$SELECT id, month_year, amount, status, deducted_at, notes FROM advance_children_before WHERE status <> 'pending' ORDER BY id$$,
  'financial edits retain deducted and deferred identities, amounts, dates and notes'
);
SELECT results_eq(
  $$SELECT month_year, amount FROM public.advance_installments WHERE advance_id = 'ad710000-0000-4000-8000-000000000201' AND status = 'pending' ORDER BY month_year$$,
  $$VALUES ('2031-02'::text, .18::numeric), ('2031-04', .19::numeric)$$,
  'new pending months follow the paid month, skip the deferred month and retain exact remainder'
);
SELECT is((SELECT sum(amount) FROM public.advance_installments WHERE advance_id = 'ad710000-0000-4000-8000-000000000201'), 1.03::numeric, 'preserved and regenerated installments exactly equal the edited debt');
SELECT is((SELECT total_installments FROM public.advances WHERE id = 'ad710000-0000-4000-8000-000000000201'), 4, 'server recomputes the parent installment count');
RESET ROLE;
UPDATE advance_edit_fixture
SET expected = expected || '{"amount":1.03,"monthly_amount":0.26,"total_installments":4}'::jsonb;
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT public.edit_advance_with_installments(id, payload || '{"amount":0.67,"monthly_amount":0.01}'::jsonb, expected) FROM advance_edit_fixture$$,
  'tiny remaining debt caps the pending count to its available halalas'
);
SELECT results_eq(
  $$SELECT month_year, amount FROM public.advance_installments WHERE advance_id = 'ad710000-0000-4000-8000-000000000201' AND status = 'pending' ORDER BY month_year$$,
  $$VALUES ('2031-02'::text, .01::numeric)$$,
  'capped count generates one positive installment instead of dozens of zero amounts'
);
SELECT is((SELECT sum(amount) FROM public.advance_installments WHERE advance_id = 'ad710000-0000-4000-8000-000000000201'), .67::numeric, 'tiny remaining debt still reconciles with preserved obligations');

SELECT throws_ok(
  $$SELECT public.import_advances_with_installments('not-a-sha256', rows) FROM advance_import_fixture$$,
  '22023', NULL, 'import requires a complete SHA256 fingerprint'
);
SELECT throws_ok(
  $$SELECT public.import_advances_with_installments(repeat('b',64), rows || jsonb_build_array(rows->0 || '{"amount":-1}'::jsonb)) FROM advance_import_fixture$$,
  '22023', NULL, 'an invalid later import row rejects the complete workbook'
);
SELECT is((SELECT count(*)::integer FROM public.advances WHERE employee_id = 'ad710000-0000-4000-8000-000000000102'), 0, 'invalid later row leaves no partial imported debt');
SELECT is((SELECT count(*)::integer FROM public.advance_import_batches WHERE fingerprint = repeat('b',64)), 0, 'failed workbook does not consume its retry fingerprint');
SELECT is((SELECT public.import_advances_with_installments(repeat('b',64), rows) FROM advance_import_fixture), 1, 'a corrected retry can commit after a rejected workbook');
SELECT is((SELECT count(*)::integer FROM public.advances WHERE employee_id = 'ad710000-0000-4000-8000-000000000102'), 1, 'successful workbook commits exactly one parent');
SELECT results_eq(
  $$SELECT i.month_year, i.amount FROM public.advance_installments i JOIN public.advances a ON a.id = i.advance_id WHERE a.employee_id = 'ad710000-0000-4000-8000-000000000102' ORDER BY i.month_year$$,
  $$VALUES ('2032-12'::text, .33::numeric), ('2033-01', .33::numeric), ('2033-02', .35::numeric)$$,
  'import commits payroll-ready child installments with exact cents'
);
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT is((SELECT advance_deduction FROM public.preview_salary_for_month('2032-12')
  WHERE employee_id = 'ad710000-0000-4000-8000-000000000102'), .33::numeric,
  'the existing payroll preview includes the imported installment in its first month');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT is((SELECT public.import_advances_with_installments(repeat('b',64), rows) FROM advance_import_fixture), 0, 'replaying a committed workbook returns zero inserted rows');
SELECT throws_ok(
  $$SELECT public.import_advances_with_installments(repeat('b',64), jsonb_build_array(rows->0 || '{"amount":1.02}'::jsonb)) FROM advance_import_fixture$$,
  '22023', NULL, 'a fingerprint cannot silently accept different row content'
);
RESET ROLE;

CREATE OR REPLACE FUNCTION pg_temp.reject_test_installment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.advances WHERE id = NEW.advance_id AND employee_id = 'ad710000-0000-4000-8000-000000000102') THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Injected import installment failure';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER reject_test_installment BEFORE INSERT ON public.advance_installments
FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_test_installment();
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.import_advances_with_installments(repeat('d',64), rows) FROM advance_import_fixture$$,
  '23514', 'Injected import installment failure', 'a child write failure rejects the workbook transaction'
);
SELECT is((SELECT count(*)::integer FROM public.advances WHERE employee_id = 'ad710000-0000-4000-8000-000000000102'), 1, 'failed schedule insertion rolls back its imported parent');
SELECT is((SELECT count(*)::integer FROM public.advance_import_batches WHERE fingerprint = repeat('d',64)), 0, 'failed schedule insertion rolls back its import receipt');
RESET ROLE;
DROP TRIGGER reject_test_installment ON public.advance_installments;

SELECT set_config('request.jwt.claims', '{"sub":"ad710000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'ad710000-0000-4000-8000-000000000002', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT public.import_advances_with_installments(repeat('b',64), rows) FROM advance_import_fixture), 0, 'a different authorized actor cannot reimport the same committed workbook');
SELECT is((SELECT count(*)::integer FROM public.advances WHERE employee_id = 'ad710000-0000-4000-8000-000000000102'), 1, 'cross-actor replay leaves the debt count unchanged');
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"ad710000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'ad710000-0000-4000-8000-000000000003', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.import_advances_with_installments(repeat('c',64), rows) FROM advance_import_fixture$$,
  '42501', NULL, 'unprivileged authenticated users cannot import debt'
);
SELECT throws_ok(
  $$SELECT public.edit_advance_with_installments(id, payload || '{"note":"Unauthorized"}'::jsonb, expected) FROM advance_edit_fixture$$,
  '42501', NULL, 'unprivileged authenticated users cannot change an advance'
);
SELECT is((SELECT count(*)::integer FROM public.advance_import_batches WHERE fingerprint = repeat('b',64)), 0, 'unprivileged users cannot read another users import receipt');
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM public.advance_import_batches WHERE fingerprint = repeat('c',64)), 0, 'unauthorized import cannot reserve a fingerprint');
SELECT is((SELECT note FROM public.advances WHERE id = 'ad710000-0000-4000-8000-000000000201'), 'Note only', 'unauthorized edit cannot change persisted debt');

SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.create_advance_with_installments(uuid,jsonb)'::regprocedure), 'quick creation preserves caller RLS');
SELECT ok(NOT has_function_privilege('anon', 'public.create_advance_with_installments(uuid,jsonb)', 'EXECUTE'), 'anonymous callers cannot create advances');
INSERT INTO public.employees(id, name) VALUES ('ad710000-0000-4000-8000-000000000103', 'Quick advance employee');
UPDATE advance_import_fixture SET rows = jsonb_build_array(rows->0 || '{"employee_id":"ad710000-0000-4000-8000-000000000103","amount":1.01,"monthly_amount":1.01,"total_installments":1}'::jsonb);
SELECT set_config('request.jwt.claims', '{"sub":"ad710000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'ad710000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT public.create_advance_with_installments('ad710000-0000-4000-8000-000000000501', rows->0) FROM advance_import_fixture), 1, 'quick creation saves its financial transaction');
SELECT is((SELECT public.create_advance_with_installments('ad710000-0000-4000-8000-000000000501', rows->0) FROM advance_import_fixture), 0, 'replaying the same quick creation request cannot create another debt');
SELECT results_eq(
  $$SELECT ai.amount FROM public.advance_installments ai JOIN public.advances a ON a.id = ai.advance_id WHERE a.employee_id = 'ad710000-0000-4000-8000-000000000103'$$,
  $$VALUES (1.01::numeric)$$, 'quick creation includes exactly one full pending installment');
RESET ROLE;

SELECT finish();
ROLLBACK;
