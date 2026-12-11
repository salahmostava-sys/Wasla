BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;

SELECT (to_regclass('public.activity_log_entries') IS NOT NULL)::text AS extended_activity_log_applied \gset
\if :extended_activity_log_applied
SELECT plan(18);

SELECT has_view('public', 'activity_log_entries', 'activity_log_entries view exists');
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_class AS rel
    JOIN pg_namespace AS nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'activity_log_entries'
      AND 'security_invoker=true' = ANY(COALESCE(rel.reloptions, ARRAY[]::text[]))
  ),
  'activity_log_entries runs with security_invoker = true'
);
SELECT ok(NOT has_table_privilege('anon', 'public.activity_log_entries', 'SELECT'), 'anon cannot read activity_log_entries');
SELECT ok(has_table_privilege('authenticated', 'public.activity_log_entries', 'SELECT'), 'authenticated can query activity_log_entries through RLS');
SELECT ok(NOT has_function_privilege('anon', 'private.log_letter_activity()', 'EXECUTE'), 'anon cannot invoke private.log_letter_activity directly');
SELECT ok(NOT has_function_privilege('authenticated', 'private.log_letter_activity()', 'EXECUTE'), 'authenticated cannot invoke private.log_letter_activity directly');
SELECT has_trigger('public', 'letters', 'audit_letters', 'letters changes are audited');
SELECT has_trigger('public', 'company_letterhead', 'audit_company_letterhead', 'company_letterhead changes are audited');

INSERT INTO auth.users(id, email)
VALUES
  ('ac720000-0000-4000-8000-000000000001', 'activity-ext-admin@example.test'),
  ('ac720000-0000-4000-8000-000000000002', 'activity-ext-viewer@example.test');
INSERT INTO public.profiles(id, name, email, is_active)
VALUES
  ('ac720000-0000-4000-8000-000000000001', 'Ext Admin', 'activity-ext-admin@example.test', true),
  ('ac720000-0000-4000-8000-000000000002', 'Ext Viewer', 'activity-ext-viewer@example.test', true)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, is_active = true;

INSERT INTO public.user_roles(user_id, role)
VALUES
  ('ac720000-0000-4000-8000-000000000001', 'admin'),
  ('ac720000-0000-4000-8000-000000000002', 'viewer');

INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
VALUES
  ('ac720000-0000-4000-8000-000000000001', 'settings', true, true, true, false, false),
  ('ac720000-0000-4000-8000-000000000001', 'letters', true, true, true, false, false),
  ('ac720000-0000-4000-8000-000000000002', 'settings', false, false, false, false, false)
ON CONFLICT (user_id, permission_key) DO UPDATE
SET can_view = EXCLUDED.can_view, can_edit = EXCLUDED.can_edit, can_delete = EXCLUDED.can_delete;

SELECT set_config('request.jwt.claims', '{"sub":"ac720000-0000-4000-8000-000000000001","role":"authenticated"}', true);

INSERT INTO public.letters (id, template_key, letter_date, recipient, subject, body)
VALUES ('ac720000-0000-4000-8000-00000000a001', 'blank', '2026-12-11', 'Sensitive Recipient', 'Sensitive Subject', 'Sensitive Letter Body');

SELECT is(
  (SELECT new_value ->> 'template_key' FROM public.audit_log WHERE table_name = 'letters' AND record_id = 'ac720000-0000-4000-8000-00000000a001' AND action = 'INSERT'),
  'blank',
  'letters insert captures visible metadata'
);
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM public.audit_log
    WHERE table_name = 'letters'
      AND record_id = 'ac720000-0000-4000-8000-00000000a001'
      AND (COALESCE(old_value::text, '') || COALESCE(new_value::text, '')) LIKE '%Sensitive%'
  ),
  'letters insert omits sensitive body/recipient/subject content from audit_log'
);

UPDATE public.letters
SET body = 'Updated Sensitive Body'
WHERE id = 'ac720000-0000-4000-8000-00000000a001';

SELECT is(
  (SELECT new_value ->> 'body' FROM public.audit_log WHERE table_name = 'letters' AND record_id = 'ac720000-0000-4000-8000-00000000a001' AND action = 'UPDATE'),
  '[REDACTED]',
  'letters update redacts modified hidden fields'
);
SELECT is(
  (SELECT new_value -> '__audit_changed_fields' FROM public.audit_log WHERE table_name = 'letters' AND record_id = 'ac720000-0000-4000-8000-00000000a001' AND action = 'UPDATE'),
  '["body"]'::jsonb,
  'letters update preserves changed field names'
);
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM public.audit_log
    WHERE table_name = 'letters'
      AND record_id = 'ac720000-0000-4000-8000-00000000a001'
      AND (COALESCE(old_value::text, '') || COALESCE(new_value::text, '')) LIKE '%Updated Sensitive Body%'
  ),
  'letters update never stores raw hidden content'
);

INSERT INTO public.company_letterhead (id, manager_name, manager_title)
VALUES (true, 'Secret Manager', 'GM')
ON CONFLICT (id) DO UPDATE SET manager_name = 'Secret Manager', manager_title = 'GM';

UPDATE public.company_letterhead
SET manager_name = 'Renamed Secret Manager'
WHERE id = true;

SELECT is(
  (SELECT new_value ->> 'manager_name' FROM public.audit_log WHERE table_name = 'company_letterhead' AND action = 'UPDATE' ORDER BY created_at DESC LIMIT 1),
  '[REDACTED]',
  'company_letterhead update redacts manager_name'
);
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM public.audit_log
    WHERE table_name = 'company_letterhead'
      AND (COALESCE(old_value::text, '') || COALESCE(new_value::text, '')) LIKE '%Secret Manager%'
  ),
  'company_letterhead audit entries never store raw manager details'
);

INSERT INTO public.admin_action_log (id, user_id, action, table_name, record_id, meta)
VALUES ('ac720000-0000-4000-8000-00000000b001', 'ac720000-0000-4000-8000-000000000001', 'telegram_delivery_retry_invoked', NULL, 'job-42', '{"count": 2}'::jsonb);

SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::integer FROM public.activity_log_entries WHERE record_id IN ('ac720000-0000-4000-8000-00000000a001', 'job-42')),
  3,
  'authorized audit viewer reads both audit_log and admin_action_log rows via activity_log_entries'
);
SELECT results_eq(
  $$SELECT table_name, new_value -> 'meta' ->> 'count'
    FROM public.activity_log_entries
    WHERE id = 'ac720000-0000-4000-8000-00000000b001'$$,
  $$VALUES ('system'::text, '2'::text)$$,
  'activity_log_entries defaults null admin_action_log table_name to system and wraps meta'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"ac720000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::integer FROM public.activity_log_entries WHERE record_id IN ('ac720000-0000-4000-8000-00000000a001', 'job-42')),
  0,
  'unprivileged viewer cannot read either audit_log or admin_action_log via activity_log_entries'
);
RESET ROLE;
\else
SELECT plan(1);
SELECT pass('extended business activity log migration is pending; pre-push replay exercises its regression tests');
\endif
SELECT * FROM finish();
ROLLBACK;
