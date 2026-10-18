BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;
SELECT no_plan();

-- Regression (20261018160000): a settings delegate must not grant finance/hr/admin,
-- manage a privileged account or change their own role through direct PostgREST
-- writes. Mirrors assertDelegateAllowed in server/lib/domains/admin.js.
INSERT INTO auth.users(id, email) VALUES
 ('de170000-0000-4000-8000-000000000001', 'role-admin@example.test'),
 ('de170000-0000-4000-8000-000000000002', 'role-delegate@example.test'),
 ('de170000-0000-4000-8000-000000000003', 'role-viewer@example.test'),
 ('de170000-0000-4000-8000-000000000004', 'role-finance@example.test'),
 ('de170000-0000-4000-8000-000000000005', 'role-new-a@example.test'),
 ('de170000-0000-4000-8000-000000000006', 'role-new-b@example.test'),
 ('de170000-0000-4000-8000-000000000007', 'role-new-c@example.test');
INSERT INTO public.profiles(id, name, email, is_active) VALUES
 ('de170000-0000-4000-8000-000000000001', 'Role admin', 'role-admin@example.test', true),
 ('de170000-0000-4000-8000-000000000002', 'Role delegate', 'role-delegate@example.test', true),
 ('de170000-0000-4000-8000-000000000003', 'Role viewer', 'role-viewer@example.test', true),
 ('de170000-0000-4000-8000-000000000004', 'Role finance', 'role-finance@example.test', true),
 ('de170000-0000-4000-8000-000000000005', 'Role new A', 'role-new-a@example.test', true),
 ('de170000-0000-4000-8000-000000000006', 'Role new B', 'role-new-b@example.test', true),
 ('de170000-0000-4000-8000-000000000007', 'Role new C', 'role-new-c@example.test', true)
ON CONFLICT(id) DO UPDATE SET is_active = true;
DELETE FROM public.user_roles WHERE user_id::text LIKE 'de170000-%';
INSERT INTO public.user_roles(user_id, role) VALUES
 ('de170000-0000-4000-8000-000000000001', 'admin'),
 ('de170000-0000-4000-8000-000000000002', 'operations'),
 ('de170000-0000-4000-8000-000000000003', 'viewer'),
 ('de170000-0000-4000-8000-000000000004', 'finance');
INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve) VALUES
 ('de170000-0000-4000-8000-000000000001', 'settings', true, true, true, false),
 ('de170000-0000-4000-8000-000000000002', 'settings', true, true, true, false)
ON CONFLICT (user_id, permission_key) DO UPDATE
SET can_view = excluded.can_view, can_edit = excluded.can_edit,
    can_delete = excluded.can_delete, can_approve = excluded.can_approve;

-- ── Delegate ────────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"de170000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'de170000-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;

SELECT ok(public.has_settings_management_access(), 'fixture delegate holds settings management access');
SELECT throws_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('de170000-0000-4000-8000-000000000005', 'finance')$$,
  '42501', NULL, 'delegate cannot grant finance to a new account');
SELECT throws_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('de170000-0000-4000-8000-000000000005', 'hr')$$,
  '42501', NULL, 'delegate cannot grant hr to a new account');
SELECT throws_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('de170000-0000-4000-8000-000000000002', 'finance')$$,
  '42501', NULL, 'delegate cannot grant finance to themselves');
SELECT throws_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('de170000-0000-4000-8000-000000000005', 'admin')$$,
  '42501', NULL, 'delegate cannot grant admin');
SELECT lives_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('de170000-0000-4000-8000-000000000005', 'viewer')$$,
  'delegate may grant a regular role to a new account');
SELECT throws_ok($$UPDATE public.user_roles SET role = 'hr' WHERE user_id = 'de170000-0000-4000-8000-000000000003'$$,
  '42501', NULL, 'delegate cannot promote a regular account to hr');
SELECT lives_ok($$UPDATE public.user_roles SET role = 'operations' WHERE user_id = 'de170000-0000-4000-8000-000000000003'$$,
  'delegate may move a regular account between regular roles');
-- USING filters privileged and own rows out, so these updates/deletes affect nothing.
UPDATE public.user_roles SET role = 'viewer' WHERE user_id = 'de170000-0000-4000-8000-000000000004';
UPDATE public.user_roles SET role = 'viewer' WHERE user_id = 'de170000-0000-4000-8000-000000000002';
DELETE FROM public.user_roles WHERE user_id = 'de170000-0000-4000-8000-000000000004';
DELETE FROM public.user_roles WHERE user_id = 'de170000-0000-4000-8000-000000000002';
RESET ROLE;

SELECT results_eq(
 $$SELECT user_id::text, role::text FROM public.user_roles
   WHERE user_id::text LIKE 'de170000-%' ORDER BY user_id$$,
 $$VALUES ('de170000-0000-4000-8000-000000000001', 'admin'),
          ('de170000-0000-4000-8000-000000000002', 'operations'),
          ('de170000-0000-4000-8000-000000000003', 'operations'),
          ('de170000-0000-4000-8000-000000000004', 'finance'),
          ('de170000-0000-4000-8000-000000000005', 'viewer')$$,
 'delegate changed only regular accounts; the finance account and own role are untouched'
);

-- ── Admin role (unchanged behaviour) ────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"de170000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'de170000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('de170000-0000-4000-8000-000000000006', 'finance')$$,
  'admin may still grant finance');
SELECT lives_ok($$UPDATE public.user_roles SET role = 'hr' WHERE user_id = 'de170000-0000-4000-8000-000000000004'$$,
  'admin may still change a finance account');
SELECT throws_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('de170000-0000-4000-8000-000000000007', 'admin')$$,
  '42501', NULL, 'admin role remains assignable only by Super Admin');
RESET ROLE;

-- RESET ROLE does not clear JWT claims; the elevated fixture bypass requires auth.uid() IS NULL.
SELECT set_config('request.jwt.claims', '', true);
SELECT set_config('request.jwt.claim.sub', '', true);
UPDATE public.profiles SET is_super_admin = true WHERE id = 'de170000-0000-4000-8000-000000000001';
SELECT set_config('request.jwt.claims', '{"sub":"de170000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'de170000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$INSERT INTO public.user_roles(user_id, role) VALUES ('de170000-0000-4000-8000-000000000007', 'admin')$$,
  'Super Admin may still grant admin');
RESET ROLE;

SELECT results_eq(
 $$SELECT user_id::text, role::text FROM public.user_roles
   WHERE user_id IN ('de170000-0000-4000-8000-000000000004', 'de170000-0000-4000-8000-000000000006') ORDER BY user_id$$,
 $$VALUES ('de170000-0000-4000-8000-000000000004', 'hr'), ('de170000-0000-4000-8000-000000000006', 'finance')$$,
 'admin writes were applied'
);

SELECT * FROM finish();
ROLLBACK;
