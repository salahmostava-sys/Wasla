BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;
SELECT no_plan();

-- Regression (20261021131717): a settings delegate may lower or remove permissions on
-- another regular account even when the row holds flags the delegate lacks, but may
-- never raise beyond their own permission (directly, by moving a row, or by deleting
-- a row so the role template takes over). Own, admin-role and Super Admin rows stay
-- protected; admin behaviour is unchanged.
INSERT INTO auth.users(id, email) VALUES
 ('a5d00000-0000-4000-8000-000000000001', 'down-delegate@example.test'),
 ('a5d00000-0000-4000-8000-000000000002', 'down-viewer@example.test'),
 ('a5d00000-0000-4000-8000-000000000003', 'down-finance@example.test'),
 ('a5d00000-0000-4000-8000-000000000004', 'down-operations@example.test'),
 ('a5d00000-0000-4000-8000-000000000005', 'down-admin-target@example.test'),
 ('a5d00000-0000-4000-8000-000000000006', 'down-super@example.test'),
 ('a5d00000-0000-4000-8000-000000000007', 'down-admin@example.test');
INSERT INTO public.profiles(id, name, email, is_active) VALUES
 ('a5d00000-0000-4000-8000-000000000001', 'Down delegate', 'down-delegate@example.test', true),
 ('a5d00000-0000-4000-8000-000000000002', 'Down viewer', 'down-viewer@example.test', true),
 ('a5d00000-0000-4000-8000-000000000003', 'Down finance', 'down-finance@example.test', true),
 ('a5d00000-0000-4000-8000-000000000004', 'Down operations', 'down-operations@example.test', true),
 ('a5d00000-0000-4000-8000-000000000005', 'Down admin target', 'down-admin-target@example.test', true),
 ('a5d00000-0000-4000-8000-000000000006', 'Down super', 'down-super@example.test', true),
 ('a5d00000-0000-4000-8000-000000000007', 'Down admin', 'down-admin@example.test', true)
ON CONFLICT(id) DO UPDATE SET is_active = true;
-- Elevated fixture path: no JWT claims are set yet, so auth.uid() IS NULL.
UPDATE public.profiles SET is_super_admin = true WHERE id = 'a5d00000-0000-4000-8000-000000000006';
DELETE FROM public.user_roles WHERE user_id::text LIKE 'a5d00000-%';
INSERT INTO public.user_roles(user_id, role) VALUES
 ('a5d00000-0000-4000-8000-000000000001', 'operations'),
 ('a5d00000-0000-4000-8000-000000000002', 'viewer'),
 ('a5d00000-0000-4000-8000-000000000003', 'finance'),
 ('a5d00000-0000-4000-8000-000000000004', 'operations'),
 ('a5d00000-0000-4000-8000-000000000005', 'admin'),
 ('a5d00000-0000-4000-8000-000000000007', 'admin');
DELETE FROM public.user_permissions WHERE user_id::text LIKE 'a5d00000-%';
-- Delegate (operations role): settings management, orders view/edit, no salaries,
-- and (from the operations template) no finance/treasury, fuel view only, no pay.
-- Viewer template: finance/treasury/fuel all false. Finance template: salaries
-- view/edit/approve/pay, finance view/edit/delete. Operations template: orders view/edit.
INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay) VALUES
 ('a5d00000-0000-4000-8000-000000000001', 'settings', true, true, true, false, false),
 ('a5d00000-0000-4000-8000-000000000001', 'orders', true, true, false, false, false),
 ('a5d00000-0000-4000-8000-000000000001', 'salaries', false, false, false, false, false),
 ('a5d00000-0000-4000-8000-000000000002', 'finance', true, false, false, false, false),
 ('a5d00000-0000-4000-8000-000000000002', 'orders', true, false, false, false, false),
 ('a5d00000-0000-4000-8000-000000000002', 'fuel', true, true, false, false, false),
 ('a5d00000-0000-4000-8000-000000000002', 'treasury', true, false, false, false, false),
 ('a5d00000-0000-4000-8000-000000000003', 'salaries', false, false, false, false, false),
 ('a5d00000-0000-4000-8000-000000000003', 'finance', true, true, true, false, false),
 ('a5d00000-0000-4000-8000-000000000004', 'orders', false, false, false, false, false),
 ('a5d00000-0000-4000-8000-000000000005', 'orders', true, true, false, false, false),
 ('a5d00000-0000-4000-8000-000000000006', 'orders', true, true, false, false, false),
 ('a5d00000-0000-4000-8000-000000000007', 'settings', true, true, true, false, false);

-- ── Catalog posture ─────────────────────────────────────────────────────────
SELECT ok(
  EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.user_permissions'::regclass
      AND tgname = 'prevent_delegate_permission_row_reassignment'
      AND NOT tgisinternal
  ),
  'user_permissions has the delegate row-reassignment guard trigger'
);
SELECT ok(
  NOT has_function_privilege('anon',
    'private.permission_row_removal_within_caller_authority(uuid, text, boolean, boolean, boolean, boolean, boolean)',
    'EXECUTE'),
  'anonymous callers cannot execute the removal helper'
);
SELECT ok(
  coalesce(array_to_string(
    (SELECT proconfig FROM pg_proc
     WHERE oid = 'private.permission_row_removal_within_caller_authority(uuid, text, boolean, boolean, boolean, boolean, boolean)'::regprocedure),
    ','), '') LIKE '%search_path%'
  AND coalesce(array_to_string(
    (SELECT proconfig FROM pg_proc
     WHERE oid = 'private.prevent_delegate_permission_row_reassignment()'::regprocedure),
    ','), '') LIKE '%search_path%',
  'new SECURITY DEFINER helpers pin search_path'
);

-- ── Delegate ────────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"a5d00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'a5d00000-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;

SELECT ok(public.has_settings_management_access(), 'fixture delegate holds settings management access');
SELECT ok(NOT public.has_permission('finance', 'view'), 'fixture delegate lacks finance.view');

-- Lowering.
SELECT lives_ok($$UPDATE public.user_permissions SET can_view = false
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000002' AND permission_key = 'finance'$$,
  'delegate may lower a permission they do not hold to false');
SELECT lives_ok($$UPDATE public.user_permissions SET can_view = false, can_edit = false, can_delete = false
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000003' AND permission_key = 'finance'$$,
  'delegate may lower an explicit row even when the role template exceeds their permission');
SELECT lives_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
  VALUES ('a5d00000-0000-4000-8000-000000000002', 'fuel', true, false, false, false, false)
  ON CONFLICT (user_id, permission_key) DO UPDATE
  SET user_id = excluded.user_id, permission_key = excluded.permission_key,
      can_view = excluded.can_view, can_edit = excluded.can_edit, can_delete = excluded.can_delete,
      can_approve = excluded.can_approve, can_pay = excluded.can_pay$$,
  'delegate may lower an exceeding row through the upsert used by userPermissionService');

-- Raising stays blocked.
SELECT throws_ok($$UPDATE public.user_permissions SET can_view = true
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000002' AND permission_key = 'finance'$$,
  '42501', NULL, 'delegate cannot raise a permission they lack');
SELECT throws_ok($$UPDATE public.user_permissions SET can_pay = true
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000002' AND permission_key = 'orders'$$,
  '42501', NULL, 'delegate cannot raise a flag they lack on a key they partly hold');
SELECT throws_ok($$UPDATE public.user_permissions SET can_edit = false
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000002' AND permission_key = 'treasury'$$,
  '42501', NULL, 'the resulting row must not keep a flag the delegate lacks');
-- The INSERT policy (20261019120000) is unchanged: an upsert re-checks the role template.
SELECT throws_ok($$INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
  VALUES ('a5d00000-0000-4000-8000-000000000003', 'salaries', false, false, false, false, false)
  ON CONFLICT (user_id, permission_key) DO UPDATE SET can_view = excluded.can_view$$,
  '42501', NULL, 'upsert on a key whose role template exceeds the delegate is still rejected by the INSERT policy');

-- Moving a row would hand the old key back to the role template.
SELECT throws_ok($$UPDATE public.user_permissions SET permission_key = 'advances'
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000003' AND permission_key = 'salaries'$$,
  '42501', NULL, 'delegate cannot move a row to another permission key');
SELECT throws_ok($$UPDATE public.user_permissions SET user_id = 'a5d00000-0000-4000-8000-000000000002'
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000003' AND permission_key = 'salaries'$$,
  '42501', NULL, 'delegate cannot move a row to another account');

-- Deleting.
DELETE FROM public.user_permissions
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000003' AND permission_key = 'salaries';
SELECT lives_ok($$DELETE FROM public.user_permissions
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000002' AND permission_key = 'treasury'$$,
  'delegate may remove a row they do not hold when the role template grants nothing');
SELECT lives_ok($$DELETE FROM public.user_permissions
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000004' AND permission_key = 'orders'$$,
  'delegate may remove a row when the role template only restores flags they hold');

-- Protected accounts: USING filters these rows, so the statements affect nothing.
UPDATE public.user_permissions SET can_edit = false
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000001' AND permission_key = 'orders';
UPDATE public.user_permissions SET can_edit = false
  WHERE user_id IN ('a5d00000-0000-4000-8000-000000000005', 'a5d00000-0000-4000-8000-000000000006');
DELETE FROM public.user_permissions
  WHERE user_id IN ('a5d00000-0000-4000-8000-000000000001', 'a5d00000-0000-4000-8000-000000000005',
                    'a5d00000-0000-4000-8000-000000000006');
RESET ROLE;

SELECT is(
  (SELECT count(*)::integer FROM public.user_permissions
   WHERE user_id = 'a5d00000-0000-4000-8000-000000000003' AND permission_key = 'salaries'),
  1,
  'delegate cannot delete a row when the role template would raise flags they lack'
);
SELECT results_eq(
 $$SELECT user_id::text, permission_key, can_view, can_edit, can_delete, can_approve, can_pay
   FROM public.user_permissions
   WHERE user_id::text LIKE 'a5d00000-%' ORDER BY user_id, permission_key$$,
 $$VALUES ('a5d00000-0000-4000-8000-000000000001', 'orders', true, true, false, false, false),
          ('a5d00000-0000-4000-8000-000000000001', 'salaries', false, false, false, false, false),
          ('a5d00000-0000-4000-8000-000000000001', 'settings', true, true, true, false, false),
          ('a5d00000-0000-4000-8000-000000000002', 'finance', false, false, false, false, false),
          ('a5d00000-0000-4000-8000-000000000002', 'fuel', true, false, false, false, false),
          ('a5d00000-0000-4000-8000-000000000002', 'orders', true, false, false, false, false),
          ('a5d00000-0000-4000-8000-000000000003', 'finance', false, false, false, false, false),
          ('a5d00000-0000-4000-8000-000000000003', 'salaries', false, false, false, false, false),
          ('a5d00000-0000-4000-8000-000000000005', 'orders', true, true, false, false, false),
          ('a5d00000-0000-4000-8000-000000000006', 'orders', true, true, false, false, false),
          ('a5d00000-0000-4000-8000-000000000007', 'settings', true, true, true, false, false)$$,
 'delegate lowered/removed only permitted rows; raises, moves, template-raising deletes and protected rows are untouched'
);

-- ── Admin role (unchanged behaviour) ────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"a5d00000-0000-4000-8000-000000000007","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'a5d00000-0000-4000-8000-000000000007', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$UPDATE public.user_permissions SET permission_key = 'advances'
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000003' AND permission_key = 'salaries'$$,
  'admin may still move a permission row');
SELECT lives_ok($$DELETE FROM public.user_permissions
  WHERE user_id = 'a5d00000-0000-4000-8000-000000000003' AND permission_key = 'finance'$$,
  'admin may still delete any regular account row');
RESET ROLE;

SELECT results_eq(
 $$SELECT permission_key FROM public.user_permissions
   WHERE user_id = 'a5d00000-0000-4000-8000-000000000003' ORDER BY permission_key$$,
 $$VALUES ('advances'::text)$$,
 'admin writes were applied'
);

SELECT * FROM finish();
ROLLBACK;
