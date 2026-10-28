-- Only Super Admin and admin-role accounts manage other users' permissions and roles.
--
-- 20261018160000 and 20261019120000 let a settings delegate (settings edit
-- permission without the admin role) write a bounded set of user_roles and
-- user_permissions rows. Product decision 2026-10-28: that delegation is
-- removed. A caller now needs Super Admin, or the admin role together with
-- settings management access (an admin whose settings edit is explicitly
-- denied manages nobody). Every protection the admin branch already had is
-- unchanged: no self rows, Super Admin targets protected, and the admin role
-- assignable only by Super Admin.
--
-- server/lib/domains/admin.js applies the same rule to the user-management API.
-- The delegate helper functions (is_delegable_permission_target,
-- caller_holds_permission_flags, role_default_within_caller_authority,
-- permission_row_removal_within_caller_authority) are no longer referenced by
-- these policies and are left in place.
BEGIN;

DROP POLICY IF EXISTS "unified_insert_policy" ON public.user_permissions;
CREATE POLICY "unified_insert_policy" ON public.user_permissions FOR INSERT TO authenticated
  WITH CHECK (
    private.is_active_user(auth.uid())
    AND (
      private.is_super_admin(auth.uid())
      OR (
        private.has_settings_management_access()
        AND public.has_role(auth.uid(), 'admin'::public.app_role)
        AND user_id <> auth.uid()
        AND NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = user_permissions.user_id AND p.is_super_admin IS TRUE
        )
      )
    )
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.user_permissions;
CREATE POLICY "unified_update_policy" ON public.user_permissions FOR UPDATE TO authenticated
  USING (
    private.is_active_user(auth.uid())
    AND (
      private.is_super_admin(auth.uid())
      OR (
        private.has_settings_management_access()
        AND public.has_role(auth.uid(), 'admin'::public.app_role)
        AND user_id <> auth.uid()
        AND NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = user_permissions.user_id AND p.is_super_admin IS TRUE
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
        AND public.has_role(auth.uid(), 'admin'::public.app_role)
        AND user_id <> auth.uid()
        AND NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = user_permissions.user_id AND p.is_super_admin IS TRUE
        )
      )
    )
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.user_permissions;
CREATE POLICY "unified_delete_policy" ON public.user_permissions FOR DELETE TO authenticated
  USING (
    private.is_active_user(auth.uid())
    AND (
      private.is_super_admin(auth.uid())
      OR (
        private.has_settings_management_access()
        AND public.has_role(auth.uid(), 'admin'::public.app_role)
        AND user_id <> auth.uid()
        AND NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = user_permissions.user_id AND p.is_super_admin IS TRUE
        )
      )
    )
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.user_roles;
CREATE POLICY "unified_insert_policy" ON public.user_roles FOR INSERT
  WITH CHECK (
    private.is_super_admin(auth.uid())
    OR (
      public.has_settings_management_access()
      AND public.has_role(auth.uid(), 'admin'::public.app_role)
      AND role <> 'admin'::public.app_role
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = user_roles.user_id AND p.is_super_admin IS TRUE
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = user_roles.user_id AND ur.role = 'admin'::public.app_role
      )
    )
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.user_roles;
CREATE POLICY "unified_update_policy" ON public.user_roles FOR UPDATE
  USING (
    private.is_super_admin(auth.uid())
    OR (
      public.has_settings_management_access()
      AND public.has_role(auth.uid(), 'admin'::public.app_role)
      AND role <> 'admin'::public.app_role
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = user_roles.user_id AND p.is_super_admin IS TRUE
      )
    )
  )
  WITH CHECK (
    private.is_super_admin(auth.uid())
    OR (
      public.has_settings_management_access()
      AND public.has_role(auth.uid(), 'admin'::public.app_role)
      AND role <> 'admin'::public.app_role
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = user_roles.user_id AND p.is_super_admin IS TRUE
      )
    )
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.user_roles;
CREATE POLICY "unified_delete_policy" ON public.user_roles FOR DELETE
  USING (
    public.is_internal_user()
    AND public.has_permission('roles'::text, 'delete'::text)
    AND (
      private.is_super_admin(auth.uid())
      OR public.has_role(auth.uid(), 'admin'::public.app_role)
    )
  );

COMMIT;
