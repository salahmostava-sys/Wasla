BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;
SELECT no_plan();

-- Regression (20261019120000): a settings delegate may only write user_permissions
-- rows that stay within their own effective permission, never for themselves, a
-- Super Admin or an admin-role account. Admin / Super Admin behaviour is unchanged.
INSERT INTO auth.users(id, email) VALUES
 ('a1a00000-0000-4000-8000-000000000001', 'perm-admin@example.test'),
 ('a1a00000-0000-4000-8000-000000000002', 'perm-delegate@example.test'),
 ('a1a00000-0000-4000-8000-000000000003', 'perm-viewer@example.test'),
 ('a1a00000-0000-4000-8000-000000000004', 'perm-finance@example.test'),
 ('a1a00000-0000-4000-8000-000000000005', 'perm-other-admin@example.test'),
 ('a1a00000-0000-4000-8000-000000000006', 'perm-super@example.test');
INSERT INTO public.profiles(id, name, email, is_active) VALUES
 ('a1a00000-0000-4000-8000-000000000001', 'Perm admin', 'perm-admin@example.test', true),
 ('a1a00000-0000-4000-8000-000000000002', 'Perm delegate', 'perm-delegate@example.test', true),
 ('a1a00000-0000-4000-8000-000000000003', 'Perm viewer', 'perm-viewer@example.test', true),
 ('a1a00000-0000-4000-8000-000000000004', 'Perm finance', 'perm-finance@example.test', true),
 ('a1a00000-0000-4000-8000-000000000005', 'Perm other admin', 'perm-other-admin@example.test', true),
 ('a1a00000-0000-4000-8000-000000000006', 'Perm super', 'perm-super@example.test', true)
ON CONFLICT(id) DO UPDATE SET is_active = true;
-- Elevated fixture path: no JWT claims are set yet, so auth.uid() IS NULL.
UPDATE public.profiles SET is_super_admin = true WHERE id = 'a1a00000-0000-4000-8000-000000000006';
DELETE FROM public.user_roles WHERE user_id::text LIKE 'a1a00000-%';
INSERT INTO public.user_roles(user_id, role) VALUES
 ('a1a00000-0000-4000-8000-000000000001', 'admin'),
 ('a1a00000-0000-4000-8000-000000000002', 'operations'),
 ('a1a00000-0000-4000-8000-000000000003', 'viewer'),
 ('a1a00000-0000-4000-8000-000000000004', 'finance'),
 ('a1a00000-0000-4000-8000-000000000005', 'admin');
DELETE FROM public.user_permissions WHERE user_id::text LIKE 'a1a00000-%';
-- Delegate (operations role): settings management, orders view/edit only, no salaries.
-- Pre-existing target rows: finance.view exceeds the delegate, alerts.view does not,
-- and the finance account has an explicit all-false salaries row.
INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay) VALUES
 ('a1a00000-0000-4000-8000-000000000001', 'settings', true, true, true, false, false),
 ('a1a00000-0000-4000-8000-000000000002', 'settings', true, true, true, false, false),
 ('a1a00000-0000-4000-8000-000000000002', 'orders', true, true, false, false, false),
 ('a1a00000-0000-4000-8000-000000000002', 'salaries', false, false, false, false, false),
 ('a1a00000-0000-4000-8000-000000000003', 'finance', true, false, false, false, false),
 ('a1a00000-0000-4000-8000-000000000003', 'alerts', true, false, false, false, false),
 ('a1a00000-0000-4000-8000-000000000004', 'salaries', false, false, false, false, false);

-- ── Delegate ────────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"a1a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'a1a00000-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;

SELECT ok(public.has_settings_management_access(), 'fixture delegate holds settings management access');
SELECT lives_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit)
  VALUES ('a1a00000-0000-4000-8000-000000000003', 'orders', true, true)$$,
  'delegate may grant permissions they hold through an explicit row');
SELECT lives_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit)
  VALUES ('a1a00000-0000-4000-8000-000000000003', 'vehicles', true, true)$$,
  'delegate may grant permissions they hold through their role template');
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view)
  VALUES ('a1a00000-0000-4000-8000-000000000003', 'salaries', true)$$,
  '42501', NULL, 'delegate cannot grant a permission they lack');
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit)
  VALUES ('a1a00000-0000-4000-8000-000000000003', 'fuel', true, true)$$,
  '42501', NULL, 'delegate cannot grant a flag (edit) beyond their own');
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_pay)
  VALUES ('a1a00000-0000-4000-8000-000000000003', 'apps', true, true)$$,
  '42501', NULL, 'delegate cannot grant the payment flag they lack');
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view)
  VALUES ('a1a00000-0000-4000-8000-000000000002', 'employees', true)$$,
  '42501', NULL, 'delegate cannot write their own permission rows');
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view)
  VALUES ('a1a00000-0000-4000-8000-000000000005', 'orders', true)$$,
  '42501', NULL, 'delegate cannot write permissions of an admin-role account');
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view)
  VALUES ('a1a00000-0000-4000-8000-000000000006', 'orders', true)$$,
  '42501', NULL, 'delegate cannot write permissions of a Super Admin');
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key)
  VALUES ('a1a00000-0000-4000-8000-000000000004', 'finance')$$,
  '42501', NULL, 'delegate cannot override a role-template permission they lack');
SELECT throws_ok($$UPDATE public.user_permissions SET can_delete = true
  WHERE user_id = 'a1a00000-0000-4000-8000-000000000003' AND permission_key = 'orders'$$,
  '42501', NULL, 'delegate cannot raise an existing row beyond their own permission');
SELECT lives_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
  VALUES ('a1a00000-0000-4000-8000-000000000003', 'orders', true, false, false, false, false)
  ON CONFLICT (user_id, permission_key) DO UPDATE
  SET can_view = excluded.can_view, can_edit = excluded.can_edit, can_delete = excluded.can_delete,
      can_approve = excluded.can_approve, can_pay = excluded.can_pay$$,
  'delegate may upsert (as userPermissionService does) a row within their permission');
SELECT lives_ok($$DELETE FROM public.user_permissions
  WHERE user_id = 'a1a00000-0000-4000-8000-000000000003' AND permission_key = 'alerts'$$,
  'delegate may delete a row within their permission');
-- USING filters rows the delegate may not touch, so these statements affect nothing.
UPDATE public.user_permissions SET can_view = false
  WHERE user_id = 'a1a00000-0000-4000-8000-000000000003' AND permission_key = 'finance';
DELETE FROM public.user_permissions
  WHERE user_id = 'a1a00000-0000-4000-8000-000000000003' AND permission_key = 'finance';
DELETE FROM public.user_permissions
  WHERE user_id = 'a1a00000-0000-4000-8000-000000000004' AND permission_key = 'salaries';
UPDATE public.user_permissions SET can_approve = true, can_pay = true
  WHERE user_id = 'a1a00000-0000-4000-8000-000000000002';
DELETE FROM public.user_permissions
  WHERE user_id = 'a1a00000-0000-4000-8000-000000000002' AND permission_key = 'salaries';
RESET ROLE;

SELECT results_eq(
 $$SELECT user_id::text, permission_key, can_view, can_edit, can_delete, can_approve, can_pay
   FROM public.user_permissions
   WHERE user_id::text LIKE 'a1a00000-%' ORDER BY user_id, permission_key$$,
 $$VALUES ('a1a00000-0000-4000-8000-000000000001', 'settings', true, true, true, false, false),
          ('a1a00000-0000-4000-8000-000000000002', 'orders', true, true, false, false, false),
          ('a1a00000-0000-4000-8000-000000000002', 'salaries', false, false, false, false, false),
          ('a1a00000-0000-4000-8000-000000000002', 'settings', true, true, true, false, false),
          ('a1a00000-0000-4000-8000-000000000003', 'finance', true, false, false, false, false),
          ('a1a00000-0000-4000-8000-000000000003', 'orders', true, false, false, false, false),
          ('a1a00000-0000-4000-8000-000000000003', 'vehicles', true, true, false, false, false),
          ('a1a00000-0000-4000-8000-000000000004', 'salaries', false, false, false, false, false)$$,
 'delegate changed only rows within their own permission; own, exceeding and template-protected rows are untouched'
);

-- ── Admin role (unchanged behaviour) ────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"a1a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'a1a00000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
  VALUES ('a1a00000-0000-4000-8000-000000000003', 'salaries', true, true, true, true, true)$$,
  'admin may still grant any permission');
SELECT lives_ok($$UPDATE public.user_permissions SET can_edit = true
  WHERE user_id = 'a1a00000-0000-4000-8000-000000000003' AND permission_key = 'finance'$$,
  'admin may still update any regular account row');
SELECT lives_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view)
  VALUES ('a1a00000-0000-4000-8000-000000000005', 'orders', true)$$,
  'admin may still manage another admin-role account');
SELECT lives_ok($$DELETE FROM public.user_permissions
  WHERE user_id = 'a1a00000-0000-4000-8000-000000000004' AND permission_key = 'salaries'$$,
  'admin may still delete any regular account row');
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view)
  VALUES ('a1a00000-0000-4000-8000-000000000006', 'orders', true)$$,
  '42501', NULL, 'admin still cannot write Super Admin permission rows');
RESET ROLE;

SELECT results_eq(
 $$SELECT user_id::text, permission_key, can_view, can_edit, can_delete, can_approve, can_pay
   FROM public.user_permissions
   WHERE user_id IN ('a1a00000-0000-4000-8000-000000000003', 'a1a00000-0000-4000-8000-000000000004',
                     'a1a00000-0000-4000-8000-000000000005')
     AND permission_key IN ('salaries', 'finance', 'orders')
   ORDER BY user_id, permission_key$$,
 $$VALUES ('a1a00000-0000-4000-8000-000000000003', 'finance', true, true, false, false, false),
          ('a1a00000-0000-4000-8000-000000000003', 'orders', true, false, false, false, false),
          ('a1a00000-0000-4000-8000-000000000003', 'salaries', true, true, true, true, true),
          ('a1a00000-0000-4000-8000-000000000005', 'orders', true, false, false, false, false)$$,
 'admin writes were applied'
);

-- ── Super Admin (unchanged behaviour) ───────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"a1a00000-0000-4000-8000-000000000006","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'a1a00000-0000-4000-8000-000000000006', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_approve)
  VALUES ('a1a00000-0000-4000-8000-000000000002', 'treasury', true, true)$$,
  'Super Admin may still write any account row');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
