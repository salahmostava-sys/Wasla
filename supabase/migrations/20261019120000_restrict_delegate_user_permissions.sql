-- H1: bound what a settings delegate may write into public.user_permissions.
--
-- Under 20260813150000 (INSERT/UPDATE) and 20261004114426 (DELETE) any caller with
-- settings management access could write any permission_key/flag combination for
-- any non-Super-Admin account other than their own, i.e. grant permissions they do
-- not hold themselves.
--
-- After this migration a settings delegate (settings management access, neither
-- Super Admin nor the admin role) may only insert/update/delete a user_permissions
-- row when, for that permission_key, every flag (can_view/can_edit/can_delete/
-- can_approve/can_pay) set to true in
--   * the new row (INSERT/UPDATE WITH CHECK),
--   * the current row (UPDATE USING, DELETE USING), and
--   * the target's role template (the effective value whenever no explicit row
--     exists: before an INSERT and after a DELETE)
-- is also held by the delegate's own effective permission (private.has_permission).
-- A delegate can never write their own rows, nor rows of a Super Admin or an
-- admin-role account.
--
-- Super Admin and admin-role callers keep the previous behaviour unchanged
-- (settings management access required, no self-rows, Super Admin targets protected).
BEGIN;

-- True when the caller's effective permission covers every flag that is true.
CREATE OR REPLACE FUNCTION private.caller_holds_permission_flags(
  p_permission_key text,
  p_can_view boolean,
  p_can_edit boolean,
  p_can_delete boolean,
  p_can_approve boolean,
  p_can_pay boolean
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT (NOT COALESCE(p_can_view, false) OR private.has_permission(p_permission_key, 'view'))
     AND (NOT COALESCE(p_can_edit, false) OR private.has_permission(p_permission_key, 'edit'))
     AND (NOT COALESCE(p_can_delete, false) OR private.has_permission(p_permission_key, 'delete'))
     AND (NOT COALESCE(p_can_approve, false) OR private.has_permission(p_permission_key, 'approve'))
     AND (NOT COALESCE(p_can_pay, false) OR private.has_permission(p_permission_key, 'pay'));
$$;

COMMENT ON FUNCTION private.caller_holds_permission_flags(text, boolean, boolean, boolean, boolean, boolean) IS
  'True when auth.uid() effectively holds every true flag for the permission key. Used to cap delegate writes to user_permissions.';

-- True when the target's role-template value for the key (what applies while no
-- explicit row exists) does not exceed the caller's own effective permission.
CREATE OR REPLACE FUNCTION private.role_default_within_caller_authority(
  p_user_id uuid,
  p_permission_key text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.caller_holds_permission_flags(
    p_permission_key,
    private.role_default_permission(p_user_id, public._permission_resource_key(p_permission_key), 'view'),
    private.role_default_permission(p_user_id, public._permission_resource_key(p_permission_key), 'edit'),
    private.role_default_permission(p_user_id, public._permission_resource_key(p_permission_key), 'delete'),
    private.role_default_permission(p_user_id, public._permission_resource_key(p_permission_key), 'approve'),
    private.role_default_permission(p_user_id, public._permission_resource_key(p_permission_key), 'pay')
  );
$$;

COMMENT ON FUNCTION private.role_default_within_caller_authority(uuid, text) IS
  'True when the target role-template permission for the key is within auth.uid() effective permission.';

-- A delegate may only manage another, regular account.
CREATE OR REPLACE FUNCTION private.is_delegable_permission_target(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT p_user_id IS NOT NULL
    AND auth.uid() IS NOT NULL
    AND p_user_id <> auth.uid()
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = p_user_id AND p.is_super_admin IS TRUE
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = p_user_id AND ur.role = 'admin'::public.app_role
    );
$$;

COMMENT ON FUNCTION private.is_delegable_permission_target(uuid) IS
  'True when the account is neither the caller, a Super Admin, nor an admin-role account.';

REVOKE ALL ON FUNCTION private.caller_holds_permission_flags(text, boolean, boolean, boolean, boolean, boolean)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.role_default_within_caller_authority(uuid, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.is_delegable_permission_target(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.caller_holds_permission_flags(text, boolean, boolean, boolean, boolean, boolean)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.role_default_within_caller_authority(uuid, text)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_delegable_permission_target(uuid)
  TO authenticated, service_role;

DROP POLICY IF EXISTS "unified_insert_policy" ON public.user_permissions;
CREATE POLICY "unified_insert_policy" ON public.user_permissions FOR INSERT TO authenticated
  WITH CHECK (
    private.is_active_user(auth.uid())
    AND (
      private.is_super_admin(auth.uid())
      OR (
        private.has_settings_management_access()
        AND user_id <> auth.uid()
        AND NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = user_permissions.user_id AND p.is_super_admin IS TRUE
        )
        AND (
          public.has_role(auth.uid(), 'admin'::public.app_role)
          OR (
            private.is_delegable_permission_target(user_id)
            AND private.caller_holds_permission_flags(
              permission_key, can_view, can_edit, can_delete, can_approve, can_pay
            )
            AND private.role_default_within_caller_authority(user_id, permission_key)
          )
        )
      )
    )
  );

-- USING judges the current row (a delegate cannot select a row exceeding their own
-- permission); WITH CHECK judges the new row (cannot raise flags beyond their own
-- permission or move the row onto a protected account).
DROP POLICY IF EXISTS "unified_update_policy" ON public.user_permissions;
CREATE POLICY "unified_update_policy" ON public.user_permissions FOR UPDATE TO authenticated
  USING (
    private.is_active_user(auth.uid())
    AND (
      private.is_super_admin(auth.uid())
      OR (
        private.has_settings_management_access()
        AND user_id <> auth.uid()
        AND NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = user_permissions.user_id AND p.is_super_admin IS TRUE
        )
        AND (
          public.has_role(auth.uid(), 'admin'::public.app_role)
          OR (
            private.is_delegable_permission_target(user_id)
            AND private.caller_holds_permission_flags(
              permission_key, can_view, can_edit, can_delete, can_approve, can_pay
            )
            AND private.role_default_within_caller_authority(user_id, permission_key)
          )
        )
      )
    )
  )
  WITH CHECK (
    private.is_active_user(auth.uid())
    AND (
      private.is_super_admin(auth.uid())
      OR (
        private.has_settings_management_access()
        AND user_id <> auth.uid()
        AND NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = user_permissions.user_id AND p.is_super_admin IS TRUE
        )
        AND (
          public.has_role(auth.uid(), 'admin'::public.app_role)
          OR (
            private.is_delegable_permission_target(user_id)
            AND private.caller_holds_permission_flags(
              permission_key, can_view, can_edit, can_delete, can_approve, can_pay
            )
            AND private.role_default_within_caller_authority(user_id, permission_key)
          )
        )
      )
    )
  );

-- Deleting a row hands the account back to its role template, so both the removed
-- row and the resulting template value must be within the delegate's permission.
DROP POLICY IF EXISTS "unified_delete_policy" ON public.user_permissions;
CREATE POLICY "unified_delete_policy" ON public.user_permissions FOR DELETE TO authenticated
  USING (
    private.is_active_user(auth.uid())
    AND (
      private.is_super_admin(auth.uid())
      OR (
        private.has_settings_management_access()
        AND user_id <> auth.uid()
        AND NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = user_permissions.user_id AND p.is_super_admin IS TRUE
        )
        AND (
          public.has_role(auth.uid(), 'admin'::public.app_role)
          OR (
            private.is_delegable_permission_target(user_id)
            AND private.caller_holds_permission_flags(
              permission_key, can_view, can_edit, can_delete, can_approve, can_pay
            )
            AND private.role_default_within_caller_authority(user_id, permission_key)
          )
        )
      )
    )
  );

COMMIT;
