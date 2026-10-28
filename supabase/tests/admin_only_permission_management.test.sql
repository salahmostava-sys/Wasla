BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;
SELECT no_plan();

-- Regression (20261028090100): only Super Admin, or the admin role together with
-- settings management access, writes other users' user_permissions and user_roles.
-- Settings edit without the admin role delegates nothing. Replaces the delegate
-- suites of 20261018160000 / 20261019120000 / 20261021131717; the admin and
-- Super Admin behaviour they asserted is unchanged and kept here.
INSERT INTO auth.users(id, email) VALUES
 ('ad000000-0000-4000-8000-000000000001', 'only-admin@example.test'),
 ('ad000000-0000-4000-8000-000000000002', 'only-settings-editor@example.test'),
 ('ad000000-0000-4000-8000-000000000003', 'only-viewer@example.test'),
 ('ad000000-0000-4000-8000-000000000004', 'only-finance@example.test'),
 ('ad000000-0000-4000-8000-000000000005', 'only-other-admin@example.test'),
 ('ad000000-0000-4000-8000-000000000006', 'only-super@example.test'),
 ('ad000000-0000-4000-8000-000000000007', 'only-denied-admin@example.test'),
 ('ad000000-0000-4000-8000-000000000008', 'only-new-a@example.test'),
 ('ad000000-0000-4000-8000-000000000009', 'only-new-b@example.test');
INSERT INTO public.profiles(id, name, email, is_active) VALUES
 ('ad000000-0000-4000-8000-000000000001', 'Only admin', 'only-admin@example.test', true),
 ('ad000000-0000-4000-8000-000000000002', 'Only settings editor', 'only-settings-editor@example.test', true),
 ('ad000000-0000-4000-8000-000000000003', 'Only viewer', 'only-viewer@example.test', true),
 ('ad000000-0000-4000-8000-000000000004', 'Only finance', 'only-finance@example.test', true),
 ('ad000000-0000-4000-8000-000000000005', 'Only other admin', 'only-other-admin@example.test', true),
 ('ad000000-0000-4000-8000-000000000006', 'Only super', 'only-super@example.test', true),
 ('ad000000-0000-4000-8000-000000000007', 'Only denied admin', 'only-denied-admin@example.test', true),
 ('ad000000-0000-4000-8000-000000000008', 'Only new A', 'only-new-a@example.test', true),
 ('ad000000-0000-4000-8000-000000000009', 'Only new B', 'only-new-b@example.test', true)
ON CONFLICT(id) DO UPDATE SET is_active = true;
-- Elevated fixture path: no JWT claims are set yet, so auth.uid() IS NULL.
UPDATE public.profiles SET is_super_admin = true WHERE id = 'ad000000-0000-4000-8000-000000000006';
DELETE FROM public.user_roles WHERE user_id::text LIKE 'ad000000-%';
INSERT INTO public.user_roles(user_id, role) VALUES
 ('ad000000-0000-4000-8000-000000000001', 'admin'),
 ('ad000000-0000-4000-8000-000000000002', 'operations'),
 ('ad000000-0000-4000-8000-000000000003', 'viewer'),
 ('ad000000-0000-4000-8000-000000000004', 'finance'),
 ('ad000000-0000-4000-8000-000000000005', 'admin'),
 ('ad000000-0000-4000-8000-000000000007', 'admin');
DELETE FROM public.user_permissions WHERE user_id::text LIKE 'ad000000-%';
INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay) VALUES
 ('ad000000-0000-4000-8000-000000000001', 'settings', true, true, true, false, false),
 ('ad000000-0000-4000-8000-000000000002', 'settings', true, true, true, false, false),
 ('ad000000-0000-4000-8000-000000000002', 'orders', true, true, false, false, false),
 ('ad000000-0000-4000-8000-000000000003', 'orders', true, false, false, false, false),
 ('ad000000-0000-4000-8000-000000000004', 'salaries', false, false, false, false, false),
 ('ad000000-0000-4000-8000-000000000007', 'settings', true, false, false, false, false);

-- ── Catalog posture ─────────────────────────────────────────────────────────
SELECT ok(
  EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.user_permissions'::regclass
      AND tgname = 'prevent_delegate_permission_row_reassignment'
      AND NOT tgisinternal
  ),
  'user_permissions keeps the row-reassignment guard trigger'
);
SELECT ok(
  NOT has_function_privilege('anon',
    'private.permission_row_removal_within_caller_authority(uuid, text, boolean, boolean, boolean, boolean, boolean)',
    'EXECUTE'),
  'anonymous callers cannot execute the retired delegate helper'
);

-- ── Settings editor without the admin role ──────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"ad000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'ad000000-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;

SELECT ok(public.has_settings_management_access(), 'fixture settings editor holds settings management access');
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view)
  VALUES ('ad000000-0000-4000-8000-000000000003', 'alerts', true)$$,
  '42501', NULL, 'a non-admin settings editor cannot grant a permission they hold');
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
  VALUES ('ad000000-0000-4000-8000-000000000003', 'orders', false, false, false, false, false)
  ON CONFLICT (user_id, permission_key) DO UPDATE SET can_view = excluded.can_view$$,
  '42501', NULL, 'a non-admin settings editor cannot lower a permission through the screen upsert');
SELECT throws_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('ad000000-0000-4000-8000-000000000008', 'viewer')$$,
  '42501', NULL, 'a non-admin settings editor cannot assign even a regular role');
-- USING filters every row for this caller, so these statements affect nothing.
UPDATE public.user_permissions SET can_view = false WHERE user_id = 'ad000000-0000-4000-8000-000000000003';
DELETE FROM public.user_permissions WHERE user_id = 'ad000000-0000-4000-8000-000000000004';
UPDATE public.user_roles SET role = 'operations' WHERE user_id = 'ad000000-0000-4000-8000-000000000003';
DELETE FROM public.user_roles WHERE user_id = 'ad000000-0000-4000-8000-000000000003';
RESET ROLE;

-- ── Admin role with settings edit explicitly denied ─────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"ad000000-0000-4000-8000-000000000007","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'ad000000-0000-4000-8000-000000000007', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view)
  VALUES ('ad000000-0000-4000-8000-000000000003', 'alerts', true)$$,
  '42501', NULL, 'an admin whose settings edit is denied cannot write permissions');
SELECT throws_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('ad000000-0000-4000-8000-000000000008', 'viewer')$$,
  '42501', NULL, 'an admin whose settings edit is denied cannot assign roles');
RESET ROLE;

SELECT results_eq(
 $$SELECT user_id::text, permission_key, can_view FROM public.user_permissions
   WHERE user_id IN ('ad000000-0000-4000-8000-000000000003', 'ad000000-0000-4000-8000-000000000004')
   ORDER BY user_id, permission_key$$,
 $$VALUES ('ad000000-0000-4000-8000-000000000003', 'orders', true),
          ('ad000000-0000-4000-8000-000000000004', 'salaries', false)$$,
 'non-admin and settings-denied callers changed no permission row'
);
SELECT results_eq(
 $$SELECT user_id::text, role::text FROM public.user_roles
   WHERE user_id IN ('ad000000-0000-4000-8000-000000000003', 'ad000000-0000-4000-8000-000000000008')
   ORDER BY user_id$$,
 $$VALUES ('ad000000-0000-4000-8000-000000000003', 'viewer')$$,
 'non-admin and settings-denied callers changed no role row'
);

-- ── Admin role with settings management access ──────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"ad000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'ad000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
  VALUES ('ad000000-0000-4000-8000-000000000003', 'salaries', true, true, true, true, true)$$,
  'admin may grant any permission');
SELECT lives_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
  VALUES ('ad000000-0000-4000-8000-000000000003', 'leaves', true, true, false, true, false)
  ON CONFLICT (user_id, permission_key) DO UPDATE SET can_approve = excluded.can_approve$$,
  'admin may grant leave approval through the screen upsert');
SELECT lives_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view)
  VALUES ('ad000000-0000-4000-8000-000000000005', 'orders', true)$$,
  'admin may manage another admin-role account');
SELECT lives_ok($$DELETE FROM public.user_permissions
  WHERE user_id = 'ad000000-0000-4000-8000-000000000004' AND permission_key = 'salaries'$$,
  'admin may delete a regular account row');
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view)
  VALUES ('ad000000-0000-4000-8000-000000000006', 'orders', true)$$,
  '42501', NULL, 'admin cannot write Super Admin permission rows');
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view)
  VALUES ('ad000000-0000-4000-8000-000000000001', 'orders', true)$$,
  '42501', NULL, 'admin cannot write their own permission rows');
SELECT lives_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('ad000000-0000-4000-8000-000000000008', 'finance')$$,
  'admin may grant finance');
SELECT lives_ok($$UPDATE public.user_roles SET role = 'hr' WHERE user_id = 'ad000000-0000-4000-8000-000000000004'$$,
  'admin may change a finance account');
SELECT throws_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('ad000000-0000-4000-8000-000000000009', 'admin')$$,
  '42501', NULL, 'the admin role stays assignable only by Super Admin');
RESET ROLE;

SELECT results_eq(
 $$SELECT user_id::text, permission_key, can_view, can_edit, can_delete, can_approve, can_pay
   FROM public.user_permissions
   WHERE user_id IN ('ad000000-0000-4000-8000-000000000003', 'ad000000-0000-4000-8000-000000000004',
                     'ad000000-0000-4000-8000-000000000005')
   ORDER BY user_id, permission_key$$,
 $$VALUES ('ad000000-0000-4000-8000-000000000003', 'leaves', true, true, false, true, false),
          ('ad000000-0000-4000-8000-000000000003', 'orders', true, false, false, false, false),
          ('ad000000-0000-4000-8000-000000000003', 'salaries', true, true, true, true, true),
          ('ad000000-0000-4000-8000-000000000005', 'orders', true, false, false, false, false)$$,
 'admin permission writes were applied'
);
SELECT results_eq(
 $$SELECT user_id::text, role::text FROM public.user_roles
   WHERE user_id IN ('ad000000-0000-4000-8000-000000000004', 'ad000000-0000-4000-8000-000000000008')
   ORDER BY user_id$$,
 $$VALUES ('ad000000-0000-4000-8000-000000000004', 'hr'), ('ad000000-0000-4000-8000-000000000008', 'finance')$$,
 'admin role writes were applied'
);

-- ── Super Admin ─────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"ad000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'ad000000-0000-4000-8000-000000000006', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('ad000000-0000-4000-8000-000000000009', 'admin')$$,
  'Super Admin may grant admin');
SELECT lives_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_approve)
  VALUES ('ad000000-0000-4000-8000-000000000002', 'treasury', true, true)$$,
  'Super Admin may write any account row');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
