-- ============================================================================
-- pgTAP tests for 20261213180000_full_audit_remediation.sql
-- plus behavioral coverage for save_employee_platform_assignments (20261210214500)
-- ============================================================================
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;

SELECT no_plan();

-- ---------------------------------------------------------------------------
-- 1. Function signatures, security mode & minimal EXECUTE ACLs (zero service_role drift)
-- ---------------------------------------------------------------------------
SELECT has_function('public', 'permanent_delete_app', ARRAY['uuid'], 'permanent_delete_app exists');
SELECT has_function(
  'public',
  'save_salary_scheme_with_tiers',
  ARRAY['uuid', 'text', 'text', 'jsonb', 'numeric', 'integer', 'numeric', 'jsonb', 'uuid'],
  'save_salary_scheme_with_tiers exists'
);
SELECT has_function(
  'public',
  'save_maintenance_log_with_parts',
  ARRAY['uuid', 'jsonb', 'boolean', 'jsonb'],
  'save_maintenance_log_with_parts exists'
);
SELECT has_function(
  'public',
  'log_client_audit_event',
  ARRAY['text', 'text', 'uuid', 'jsonb'],
  'log_client_audit_event exists'
);

SELECT ok(
  has_function_privilege('authenticated', 'public.permanent_delete_app(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.permanent_delete_app(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'public.permanent_delete_app(uuid)', 'EXECUTE'),
  'permanent_delete_app EXECUTE granted strictly to authenticated'
);
SELECT ok(
  has_function_privilege('authenticated', 'public.log_client_audit_event(text,text,uuid,jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.log_client_audit_event(text,text,uuid,jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'public.log_client_audit_event(text,text,uuid,jsonb)', 'EXECUTE'),
  'log_client_audit_event EXECUTE granted strictly to authenticated'
);
SELECT ok(
  has_function_privilege('authenticated', 'public.record_leave_return(uuid,date,text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.record_leave_return(uuid,date,text)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'public.record_leave_return(uuid,date,text)', 'EXECUTE'),
  'record_leave_return EXECUTE granted strictly to authenticated (no service_role)'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.audit_log', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.admin_action_log', 'INSERT'),
  'authenticated direct INSERT revoked on audit_log and admin_action_log'
);

-- ---------------------------------------------------------------------------
-- 2. Indexes & merged employee_apps RLS policies
-- ---------------------------------------------------------------------------
SELECT has_index('public', 'audit_log', 'idx_audit_log_created_at', 'idx_audit_log_created_at exists');
SELECT has_index('public', 'letters', 'idx_letters_printed_by', 'idx_letters_printed_by exists');
SELECT has_index('public', 'letters', 'idx_letters_created_by', 'idx_letters_created_by exists');
SELECT has_index('public', 'letters', 'idx_letters_updated_by', 'idx_letters_updated_by exists');
SELECT has_index('public', 'letters', 'idx_letters_stamp_approved_by', 'idx_letters_stamp_approved_by exists');
SELECT has_index('public', 'letters', 'idx_letters_stamp_requested_to', 'idx_letters_stamp_requested_to exists');

SELECT is(
  (SELECT count(*)::integer FROM pg_policies WHERE schemaname = 'public' AND tablename = 'employee_apps'),
  4,
  'employee_apps has exactly 4 merged unified policies (zero duplicate permissive policies)'
);

-- ---------------------------------------------------------------------------
-- 3. Fixtures
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  ('fa000000-0000-4000-8000-000000000001', 'audit-admin@example.test'),
  ('fa000000-0000-4000-8000-000000000002', 'audit-viewer@example.test'),
  ('fa000000-0000-4000-8000-000000000003', 'audit-ops@example.test');

UPDATE public.profiles SET is_active = true, name = 'Audit Admin' WHERE id = 'fa000000-0000-4000-8000-000000000001';
UPDATE public.profiles SET is_active = true, name = 'Audit Viewer' WHERE id = 'fa000000-0000-4000-8000-000000000002';
UPDATE public.profiles SET is_active = true, name = 'Audit Ops' WHERE id = 'fa000000-0000-4000-8000-000000000003';

DELETE FROM public.user_roles WHERE user_id::text LIKE 'fa000000-%';
INSERT INTO public.user_roles (user_id, role) VALUES
  ('fa000000-0000-4000-8000-000000000001', 'admin'),
  ('fa000000-0000-4000-8000-000000000002', 'viewer'),
  ('fa000000-0000-4000-8000-000000000003', 'operations');

DELETE FROM public.user_permissions WHERE user_id::text LIKE 'fa000000-%';
INSERT INTO public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve) VALUES
  ('fa000000-0000-4000-8000-000000000001', 'apps', true, true, true, true),
  ('fa000000-0000-4000-8000-000000000001', 'salary_schemes', true, true, true, true),
  ('fa000000-0000-4000-8000-000000000001', 'employees', true, true, true, true),
  ('fa000000-0000-4000-8000-000000000001', 'maintenance', true, true, true, true),
  ('fa000000-0000-4000-8000-000000000001', 'letters', true, true, true, true),
  ('fa000000-0000-4000-8000-000000000001', 'leaves', true, true, true, true),
  ('fa000000-0000-4000-8000-000000000001', 'settings', true, true, true, true),
  -- Ops user: has apps.delete + employees.view/edit (NO salary_schemes.delete, NO employees.delete)
  ('fa000000-0000-4000-8000-000000000003', 'apps', true, true, true, false),
  -- edit WITHOUT delete: exercises the RLS-silent-DELETE path of save_salary_scheme_with_tiers
  ('fa000000-0000-4000-8000-000000000003', 'salary_schemes', true, true, false, false),
  ('fa000000-0000-4000-8000-000000000003', 'maintenance', true, true, false, false),
  ('fa000000-0000-4000-8000-000000000003', 'employees', true, true, false, false);

INSERT INTO public.employees (id, name, status) VALUES
  ('fa000000-0000-4000-8000-000000000101', 'Remediation Rider', 'active');

INSERT INTO public.apps (id, name, is_active, work_type) VALUES
  ('fa000000-0000-4000-8000-000000000201', 'RemApp Delete Target', true, 'orders'),
  ('fa000000-0000-4000-8000-000000000202', 'RemApp Orders', true, 'orders'),
  ('fa000000-0000-4000-8000-000000000203', 'RemApp Hybrid', true, 'hybrid');

INSERT INTO public.app_hybrid_rules (app_id, min_hours_for_shift, shift_rate, fallback_to_orders)
VALUES ('fa000000-0000-4000-8000-000000000203', 8, 100, true);

INSERT INTO public.employee_apps (employee_id, app_id, status) VALUES
  ('fa000000-0000-4000-8000-000000000101', 'fa000000-0000-4000-8000-000000000201', 'active');

INSERT INTO public.daily_orders (employee_id, app_id, date, orders_count) VALUES
  ('fa000000-0000-4000-8000-000000000101', 'fa000000-0000-4000-8000-000000000201', '2032-05-02', 5),
  ('fa000000-0000-4000-8000-000000000101', 'fa000000-0000-4000-8000-000000000203', '2032-05-02', 7);

INSERT INTO public.daily_shifts (employee_id, app_id, date, hours_worked) VALUES
  ('fa000000-0000-4000-8000-000000000101', 'fa000000-0000-4000-8000-000000000203', '2032-05-01', 9);

-- ---------------------------------------------------------------------------
-- 4. daily_shifts <= 24 CHECK & locked_months guard
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $$INSERT INTO public.daily_shifts (employee_id, app_id, date, hours_worked)
    VALUES ('fa000000-0000-4000-8000-000000000101', 'fa000000-0000-4000-8000-000000000203', '2032-05-03', 25)$$,
  '23514',
  NULL,
  'daily_shifts rejects hours_worked > 24'
);

INSERT INTO public.locked_months (month_year) VALUES ('2032-06');

SELECT throws_ok(
  $$INSERT INTO public.daily_shifts (employee_id, app_id, date, hours_worked)
    VALUES ('fa000000-0000-4000-8000-000000000101', 'fa000000-0000-4000-8000-000000000203', '2032-06-05', 8)$$,
  '23514',
  'This shift month is locked. Unlock it before editing.',
  'daily_shifts blocks INSERT in a locked month'
);

-- ---------------------------------------------------------------------------
-- 5. Set-based calculate_employee_platform_pay hybrid accuracy
-- ---------------------------------------------------------------------------
SELECT is(
  (SELECT total_shift_days FROM public.calculate_employee_platform_pay('fa000000-0000-4000-8000-000000000101', '2032-05')),
  1,
  'hybrid set-based pay counts positive shift days accurately'
);
SELECT is(
  (SELECT total_orders FROM public.calculate_employee_platform_pay('fa000000-0000-4000-8000-000000000101', '2032-05')),
  12,
  'hybrid set-based pay counts fallback orders only on non-shift days (5 + 7, excluding shift day 10)'
);

-- ---------------------------------------------------------------------------
-- 6. Audit forgery blocked for viewer; allowlisted login works; forged event rejected
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"fa000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'fa000000-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$INSERT INTO public.audit_log (user_id, action, table_name)
    VALUES ('fa000000-0000-4000-8000-000000000002', 'forged', 'employees')$$,
  '42501',
  NULL,
  'viewer cannot directly INSERT into public.audit_log'
);

SELECT lives_ok(
  $$SELECT public.log_client_audit_event('auth.login', 'auth.users', NULL, '{"email":"audit-viewer@example.test"}'::jsonb)$$,
  'active viewer may log allowlisted auth.login event via RPC'
);

SELECT throws_ok(
  $$SELECT public.log_client_audit_event('employees.update', 'employees', NULL, '{}'::jsonb)$$,
  '42501',
  'Unauthorized client audit event',
  'viewer without employees.edit cannot forge employees.update audit event'
);

-- ---------------------------------------------------------------------------
-- 7. permanent_delete_app refuses ops without salary_schemes.delete atomically
--    AND save_employee_platform_assignments enforces edit + delete rules
-- ---------------------------------------------------------------------------
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"sub":"fa000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'fa000000-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.permanent_delete_app('fa000000-0000-4000-8000-000000000201')$$,
  '42501',
  NULL,
  'permanent_delete_app denies caller missing salary_schemes.delete'
);

-- Ops user has employees.edit (can ADD platform) but NOT employees.delete (cannot REMOVE platform)
SELECT lives_ok(
  $$SELECT public.save_employee_platform_assignments(
      'fa000000-0000-4000-8000-000000000101',
      ARRAY['fa000000-0000-4000-8000-000000000201', 'fa000000-0000-4000-8000-000000000202']::uuid[]
    )$$,
  'save_employee_platform_assignments allows adding platforms with employees.edit'
);

SELECT throws_ok(
  $$SELECT public.save_employee_platform_assignments(
      'fa000000-0000-4000-8000-000000000101',
      ARRAY['fa000000-0000-4000-8000-000000000202']::uuid[]
    )$$,
  '42501',
  NULL,
  'save_employee_platform_assignments blocks removing platform without employees.delete'
);

RESET ROLE;
SELECT is(
  (SELECT count(*)::integer FROM public.daily_orders WHERE app_id = 'fa000000-0000-4000-8000-000000000201'),
  1,
  'failed permanent_delete_app leaves all child daily_orders intact'
);

-- ---------------------------------------------------------------------------
-- 8. Authorized admin: permanent_delete_app, save_salary_scheme_with_tiers,
--    letters guard edge cases, and cancel_leave_request return clearing
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"fa000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'fa000000-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.permanent_delete_app('fa000000-0000-4000-8000-000000000201')$$,
  'authorized admin permanently deletes app and all children in one transaction'
);

SELECT is(
  (SELECT count(*)::integer FROM public.apps WHERE id = 'fa000000-0000-4000-8000-000000000201'),
  0,
  'app row removed after permanent_delete_app'
);

-- Atomic scheme + tiers create & rollback check
SELECT ok(
  public.save_salary_scheme_with_tiers(
    NULL,
    'Atomic Remediation Scheme',
    'order_based',
    NULL,
    NULL,
    100,
    500,
    '[{"from_orders":0,"to_orders":100,"price_per_order":5,"tier_order":1,"tier_type":"per_order_band","incremental_threshold":null,"incremental_price":null}]'::jsonb,
    NULL
  ) IS NOT NULL,
  'save_salary_scheme_with_tiers atomically creates scheme and tiers'
);

-- Letters guard: cannot cancel and print in one UPDATE, and cannot print while stamp is pending
INSERT INTO public.letters (id, template_key, letter_date, subject, body, fields, letterhead)
VALUES (
  'fa000000-0000-4000-8000-000000000301',
  'blank',
  '2032-05-10',
  'Guard Test',
  'Body text',
  '{}'::jsonb,
  '{"managerName":"M","managerTitle":"T","stampPath":null,"signaturePath":null}'::jsonb
);

SELECT throws_ok(
  $$UPDATE public.letters
    SET status = 'cancelled', printed_at = now()
    WHERE id = 'fa000000-0000-4000-8000-000000000301'$$,
  'letter_locked',
  'guard_letter_update blocks setting status=cancelled and printed_at together'
);

SELECT lives_ok(
  $$SELECT public.request_letter_stamp(
      'fa000000-0000-4000-8000-000000000301',
      'fa000000-0000-4000-8000-000000000001',
      'Pending check'
    )$$,
  'request_letter_stamp marks letter pending'
);

SELECT throws_ok(
  $$UPDATE public.letters
    SET printed_at = now()
    WHERE id = 'fa000000-0000-4000-8000-000000000301'$$,
  'letter_stamp_pending',
  'guard_letter_update blocks setting printed_at while stamp_status is pending'
);

SELECT lives_ok(
  $$SELECT public.reject_letter_stamp('fa000000-0000-4000-8000-000000000301', 'Needs revision')$$,
  'reject_letter_stamp rejects pending request'
);

SELECT is(
  (SELECT stamp_request_note FROM public.approve_letter_stamp('fa000000-0000-4000-8000-000000000301')),
  NULL,
  'approve_letter_stamp clears stale stamp_request_note when re-approving a rejected letter'
);

-- Leave cancellation clears recorded return columns
RESET ROLE;
INSERT INTO public.leave_types (id, code, name_ar, affects_balance)
VALUES ('fa000000-0000-4000-8000-000000000401', 'rem-leave', 'إجازة اختبار', false);

INSERT INTO public.leave_requests
  (id, employee_id, leave_type_id, start_date, end_date, calendar_days, deducted_days, status)
VALUES (
  'fa000000-0000-4000-8000-000000000402',
  'fa000000-0000-4000-8000-000000000101',
  'fa000000-0000-4000-8000-000000000401',
  ((now() AT TIME ZONE 'Asia/Riyadh')::date - 5),
  ((now() AT TIME ZONE 'Asia/Riyadh')::date - 1),
  5,
  0,
  'approved'
);

SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.record_leave_return(
      'fa000000-0000-4000-8000-000000000402',
      (now() AT TIME ZONE 'Asia/Riyadh')::date,
      'Returned'
    )$$,
  'record_leave_return succeeds for authorized authenticated user'
);

SELECT lives_ok(
  $$SELECT public.cancel_leave_request('fa000000-0000-4000-8000-000000000402', 'Cancelled')$$,
  'cancel_leave_request cancels returned leave'
);

SELECT is(
  (SELECT returned_on FROM public.leave_requests WHERE id = 'fa000000-0000-4000-8000-000000000402'),
  NULL::date,
  'cancel_leave_request clears returned_on when cancelling a returned leave'
);

-- ---------------------------------------------------------------------------
-- 9. Regression: RLS-silent writes inside SECURITY INVOKER RPCs must fail loudly
-- ---------------------------------------------------------------------------
RESET ROLE;
INSERT INTO public.salary_schemes (id, name, scheme_type, target_orders, target_bonus)
VALUES ('fa000000-0000-4000-8000-000000000501', 'Regression Scheme', 'order_based', 100, 0);
INSERT INTO public.salary_scheme_tiers (scheme_id, from_orders, to_orders, price_per_order, tier_order, tier_type)
VALUES ('fa000000-0000-4000-8000-000000000501', 0, 100, 5, 1, 'per_order_band');

SELECT set_config('request.jwt.claims', '{"sub":"fa000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'fa000000-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.save_salary_scheme_with_tiers(
      'fa000000-0000-4000-8000-000000000501', 'Regression Scheme', 'order_based', NULL, NULL, 100, 0,
      '[{"from_orders":0,"to_orders":100,"price_per_order":7,"tier_order":1,"tier_type":"per_order_band"}]'::jsonb,
      NULL)$$,
  '42501',
  NULL,
  'tier replacement without salary_schemes.delete fails instead of keeping old and new tiers'
);

RESET ROLE;
SELECT is(
  (SELECT array_agg(price_per_order ORDER BY price_per_order) FROM public.salary_scheme_tiers
    WHERE scheme_id = 'fa000000-0000-4000-8000-000000000501'),
  ARRAY[5]::numeric[],
  'rejected tier replacement leaves exactly the original tier'
);

SELECT set_config('request.jwt.claims', '{"sub":"fa000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'fa000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.save_salary_scheme_with_tiers(
      'fa000000-0000-4000-8000-000000000501', 'Regression Scheme', 'order_based', NULL, NULL, 100, 0,
      '[{"from_orders":0,"to_orders":100,"price_per_order":7,"tier_order":1,"tier_type":"per_order_band"}]'::jsonb,
      NULL)$$,
  'admin with delete permission can replace tiers'
);

RESET ROLE;
SELECT is(
  (SELECT array_agg(price_per_order) FROM public.salary_scheme_tiers
    WHERE scheme_id = 'fa000000-0000-4000-8000-000000000501'),
  ARRAY[7]::numeric[],
  'authorized replacement leaves only the new tier'
);

SELECT set_config('request.jwt.claims', '{"sub":"fa000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.save_salary_scheme_with_tiers(
      NULL, 'Ghost Link Scheme', 'order_based', NULL, NULL, 100, 0, '[]'::jsonb,
      'fa000000-0000-4000-8000-0000000009ff')$$,
  '42501',
  NULL,
  'creating a scheme for a non-linkable app fails instead of saving it unlinked'
);

RESET ROLE;
SELECT is(
  (SELECT count(*)::integer FROM public.salary_schemes WHERE name = 'Ghost Link Scheme'),
  0,
  'failed app link rolls the new scheme back'
);

SELECT set_config('request.jwt.claims', '{"sub":"fa000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.save_maintenance_log_with_parts(
      NULL,
      '{"vehicle_id":"fa000000-0000-4000-8000-0000000009aa","type":"oil"}'::jsonb,
      true,
      '[{"part_id":"fa000000-0000-4000-8000-0000000009bb","quantity_used":1,"cost_at_time":10},
        {"part_id":"fa000000-0000-4000-8000-0000000009bb","quantity_used":1,"cost_at_time":20}]'::jsonb)$$,
  '22023',
  'The same part cannot be listed with different unit costs',
  'duplicate part with different unit costs is rejected, not silently merged'
);

-- Maintenance: replacing parts without maintenance.delete must fail, not stack old + new parts
RESET ROLE;
CREATE TEMP TABLE _rem_type AS
  SELECT (regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)'''))[1] AS maintenance_type
    FROM pg_constraint c
   WHERE c.conrelid = 'public.maintenance_logs'::regclass
     AND c.contype = 'c'
     AND pg_get_constraintdef(c.oid) LIKE '%type%'
   LIMIT 1;
GRANT SELECT ON _rem_type TO authenticated;

INSERT INTO public.vehicles (id, plate_number) VALUES ('fa000000-0000-4000-8000-000000000601', 'REM-0601');
INSERT INTO public.maintenance_invoices (id, invoice_number, invoice_date, supplier, attachment_url)
VALUES ('fa000000-0000-4000-8000-000000000631', 'REM-INV-1', '2032-05-01', 'Remediation Supplier', 'https://example.test/rem-invoice.pdf');
INSERT INTO public.spare_parts (id, name_ar, invoice_id, stock_quantity) VALUES
  ('fa000000-0000-4000-8000-000000000611', 'Remediation Part A', 'fa000000-0000-4000-8000-000000000631', 100),
  ('fa000000-0000-4000-8000-000000000612', 'Remediation Part B', 'fa000000-0000-4000-8000-000000000631', 100);
INSERT INTO public.maintenance_logs (id, vehicle_id, type, total_cost)
  SELECT 'fa000000-0000-4000-8000-000000000621', 'fa000000-0000-4000-8000-000000000601', maintenance_type, 10
    FROM _rem_type;
INSERT INTO public.maintenance_parts (maintenance_log_id, part_id, quantity_used, cost_at_time)
VALUES ('fa000000-0000-4000-8000-000000000621', 'fa000000-0000-4000-8000-000000000611', 1, 10);

SELECT set_config('request.jwt.claims', '{"sub":"fa000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'fa000000-0000-4000-8000-000000000003', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.save_maintenance_log_with_parts(
      'fa000000-0000-4000-8000-000000000621', '{}'::jsonb, true,
      '[{"part_id":"fa000000-0000-4000-8000-000000000612","quantity_used":1,"cost_at_time":20}]'::jsonb)$$,
  '42501',
  NULL,
  'replacing maintenance parts without maintenance.delete fails instead of keeping old and new parts'
);

RESET ROLE;
SELECT is(
  (SELECT array_agg(part_id::text) FROM public.maintenance_parts
    WHERE maintenance_log_id = 'fa000000-0000-4000-8000-000000000621'),
  ARRAY['fa000000-0000-4000-8000-000000000611'],
  'rejected replacement leaves exactly the original part'
);

SELECT set_config('request.jwt.claims', '{"sub":"fa000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'fa000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.save_maintenance_log_with_parts(
      'fa000000-0000-4000-8000-000000000621', '{}'::jsonb, true,
      '[{"part_id":"fa000000-0000-4000-8000-000000000612","quantity_used":1,"cost_at_time":20}]'::jsonb)$$,
  'admin with maintenance.delete can replace parts'
);

RESET ROLE;
SELECT is(
  (SELECT array_agg(part_id::text) FROM public.maintenance_parts
    WHERE maintenance_log_id = 'fa000000-0000-4000-8000-000000000621'),
  ARRAY['fa000000-0000-4000-8000-000000000612'],
  'authorized replacement leaves only the new part'
);

SELECT * FROM finish();
ROLLBACK;
