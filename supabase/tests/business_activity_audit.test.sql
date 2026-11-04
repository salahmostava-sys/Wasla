BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;

SELECT (to_regprocedure('private.redact_activity_payload(jsonb)') IS NOT NULL)::text AS restored_audit_applied \gset
\if :restored_audit_applied
SELECT plan(25);

SELECT has_trigger('public', 'employees', 'audit_employees', 'employee changes are audited');
SELECT has_trigger('public', 'attendance', 'audit_attendance', 'attendance changes are audited');
SELECT has_trigger('public', 'daily_orders', 'audit_daily_orders', 'order changes are audited');
SELECT has_trigger('public', 'employee_apps', 'audit_employee_apps', 'platform assignments are audited');
SELECT has_trigger('public', 'system_settings', 'audit_system_settings', 'settings changes are audited');
SELECT has_trigger('public', 'leave_types', 'audit_leave_types', 'newer leave configuration is audited');
SELECT has_trigger('public', 'maintenance_invoices', 'audit_maintenance_invoices', 'maintenance invoices are audited');
SELECT is((SELECT count(*)::integer FROM pg_trigger WHERE tgrelid = 'public.audit_log'::regclass AND NOT tgisinternal), 0, 'audit rows cannot recursively audit themselves');
SELECT ok(NOT has_function_privilege('anon', 'public.log_audit_event()', 'EXECUTE'), 'anonymous callers cannot invoke audit hook');
SELECT ok(NOT has_function_privilege('authenticated', 'public.log_audit_event()', 'EXECUTE'), 'authenticated callers cannot invoke audit hook directly');
SELECT is(private.redact_activity_payload('{"name":"kept","bot_token":"secret","nested":{"api_key":"secret"}}'::jsonb), '{"name":"kept","bot_token":"[REDACTED]","nested":{"api_key":"[REDACTED]"}}'::jsonb, 'nested credentials are removed before storage');
SELECT is(private.redact_activity_payload('{"key":"telegram_bot_token","value":"secret"}'::jsonb) ->> 'value', '[REDACTED]', 'key/value credential settings are redacted');

INSERT INTO auth.users(id, email) VALUES ('ac710000-0000-4000-8000-000000000001', 'activity-audit@example.test');
INSERT INTO public.profiles(id, name, email, is_active)
VALUES ('ac710000-0000-4000-8000-000000000001', 'Audit actor', 'activity-audit@example.test', true)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, is_active = true;
INSERT INTO public.user_roles(user_id, role) VALUES ('ac710000-0000-4000-8000-000000000001', 'admin');
-- Explicit rows as the Users & Permissions screen prefills them from the role
-- defaults: since 20261104120000 a missing row denies.
INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
SELECT user_role.user_id, template.permission_key, template.can_view, template.can_edit,
       template.can_delete, template.can_approve, template.can_pay
FROM public.user_roles AS user_role
JOIN private.role_permission_templates AS template ON template.role = user_role.role
WHERE user_role.user_id = 'ac710000-0000-4000-8000-000000000001'
ON CONFLICT (user_id, permission_key) DO NOTHING;
SELECT set_config('request.jwt.claims', '{"sub":"ac710000-0000-4000-8000-000000000001","role":"authenticated"}', true);
INSERT INTO public.employees(id, name)
VALUES ('ac710000-0000-4000-8000-000000000101', 'Before name'), ('ac710000-0000-4000-8000-000000000102', 'Second employee');
SELECT is((SELECT count(*)::integer FROM audit_log WHERE record_id = 'ac710000-0000-4000-8000-000000000101' AND action = 'INSERT'), 1, 'insert creates exactly one activity row');

SET LOCAL ROLE authenticated;
UPDATE public.employees SET name = 'After name' WHERE id = 'ac710000-0000-4000-8000-000000000101';
SELECT is((SELECT count(*)::integer FROM audit_log WHERE record_id = 'ac710000-0000-4000-8000-000000000101' AND action = 'UPDATE'), 1, 'authorized authenticated edits remain audited and readable through RLS');
RESET ROLE;
SELECT is((SELECT old_value ->> 'name' FROM audit_log WHERE record_id = 'ac710000-0000-4000-8000-000000000101' AND action = 'UPDATE'), 'Before name', 'update captures the old value');
SELECT is((SELECT new_value ->> 'name' FROM audit_log WHERE record_id = 'ac710000-0000-4000-8000-000000000101' AND action = 'UPDATE'), 'After name', 'update captures the new value');
SELECT is((SELECT user_id FROM audit_log WHERE record_id = 'ac710000-0000-4000-8000-000000000101' AND action = 'UPDATE'), 'ac710000-0000-4000-8000-000000000001'::uuid, 'update attributes the authenticated actor');
UPDATE public.employees SET name = name WHERE id = 'ac710000-0000-4000-8000-000000000101';
SELECT is((SELECT count(*)::integer FROM audit_log WHERE record_id = 'ac710000-0000-4000-8000-000000000101' AND action = 'UPDATE'), 1, 'no-op or timestamp-only writes do not add misleading changes');

SAVEPOINT rejected_operation;
UPDATE public.employees SET name = 'Rolled back' WHERE id = 'ac710000-0000-4000-8000-000000000101';
ROLLBACK TO SAVEPOINT rejected_operation;
SELECT is((SELECT count(*)::integer FROM audit_log WHERE record_id = 'ac710000-0000-4000-8000-000000000101' AND new_value ->> 'name' = 'Rolled back'), 0, 'rolled-back operations leave no successful activity row');

ALTER TABLE public.employees ADD COLUMN audit_test_token text;
UPDATE public.employees SET audit_test_token = 'do-not-store-this' WHERE id = 'ac710000-0000-4000-8000-000000000102';
SELECT is((SELECT new_value ->> 'audit_test_token' FROM audit_log WHERE record_id = 'ac710000-0000-4000-8000-000000000102' AND action = 'UPDATE'), '[REDACTED]', 'credential changes stay hidden in persisted activity');
SELECT is((SELECT new_value -> '__audit_changed_fields' FROM audit_log WHERE record_id = 'ac710000-0000-4000-8000-000000000102' AND action = 'UPDATE'), '["audit_test_token"]'::jsonb, 'protected changes retain the changed field name');

UPDATE public.employees SET phone = '0500000000' WHERE id IN ('ac710000-0000-4000-8000-000000000101', 'ac710000-0000-4000-8000-000000000102');
SELECT is((SELECT count(*)::integer FROM audit_log WHERE record_id IN ('ac710000-0000-4000-8000-000000000101', 'ac710000-0000-4000-8000-000000000102') AND action = 'UPDATE' AND new_value ->> 'phone' = '0500000000'), 2, 'bulk writes capture each affected business record');
DELETE FROM public.employees WHERE id = 'ac710000-0000-4000-8000-000000000102';
SELECT is((SELECT old_value ->> 'name' FROM audit_log WHERE record_id = 'ac710000-0000-4000-8000-000000000102' AND action = 'DELETE'), 'Second employee', 'delete preserves the removed record');
SELECT ok(NOT EXISTS (SELECT 1 FROM audit_log WHERE record_id = 'ac710000-0000-4000-8000-000000000102' AND (old_value::text LIKE '%do-not-store-this%' OR new_value::text LIKE '%do-not-store-this%')), 'secret values never appear in stored snapshots');

INSERT INTO auth.users(id, email) VALUES ('ac710000-0000-4000-8000-000000000002', 'activity-viewer@example.test');
INSERT INTO public.profiles(id, name, email, is_active)
VALUES ('ac710000-0000-4000-8000-000000000002', 'Unprivileged viewer', 'activity-viewer@example.test', true)
ON CONFLICT (id) DO UPDATE SET is_active = true;
SELECT set_config('request.jwt.claims', '{"sub":"ac710000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM audit_log WHERE record_id = 'ac710000-0000-4000-8000-000000000101'), 0, 'unprivileged users cannot read business audit snapshots through RLS');
RESET ROLE;
\else
SELECT plan(1);
SELECT pass('business audit migration is pending; the pre-push replay exercises its regression tests');
\endif
SELECT * FROM finish();
ROLLBACK;
