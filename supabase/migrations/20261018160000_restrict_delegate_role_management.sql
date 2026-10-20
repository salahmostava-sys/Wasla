-- Mirror server/lib/domains/admin.js (assertDelegateAllowed) at the RLS layer.
--
-- The Users & Permissions screen changes roles with direct PostgREST writes to
-- public.user_roles (frontend/services/userPermissionService.ts upsertRole), so the
-- server-side guard alone did not bind it. Under 20260813150000 a settings delegate
-- (settings edit permission, neither Super Admin nor the admin role) could still
-- grant finance/hr, rewrite a finance/hr account's role, and change their own role.
--
-- After this migration a settings delegate may only:
--   * assign the regular roles operations/viewer,
--   * touch rows whose current role is operations/viewer,
--   * never insert, update or delete their own role row.
-- Super Admin and admin-role callers keep the 20260813150000 behaviour (admin
-- remains assignable only by Super Admin; Super Admin targets stay protected).
BEGIN;

DROP POLICY IF EXISTS "unified_insert_policy" ON public.user_roles;
CREATE POLICY "unified_insert_policy" ON public.user_roles FOR INSERT
  WITH CHECK (
    private.is_super_admin(auth.uid())
    OR (
      public.has_settings_management_access()
      AND role <> 'admin'::public.app_role
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = user_roles.user_id AND p.is_super_admin IS TRUE
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = user_roles.user_id AND ur.role = 'admin'::public.app_role
      )
      AND (
        public.has_role(auth.uid(), 'admin'::public.app_role)
        OR (
          role IN ('operations'::public.app_role, 'viewer'::public.app_role)
          AND user_id <> auth.uid()
          AND NOT EXISTS (
            SELECT 1 FROM public.user_roles ur
            WHERE ur.user_id = user_roles.user_id
              AND ur.role NOT IN ('operations'::public.app_role, 'viewer'::public.app_role)
          )
        )
      )
    )
  );

-- USING judges the current (old) row: a delegate cannot select a finance/hr/admin
-- row or their own row for update. WITH CHECK judges the new row: a delegate cannot
-- write a privileged role or move the row onto themselves.
DROP POLICY IF EXISTS "unified_update_policy" ON public.user_roles;
CREATE POLICY "unified_update_policy" ON public.user_roles FOR UPDATE
  USING (
    private.is_super_admin(auth.uid())
    OR (
      public.has_settings_management_access()
      AND role <> 'admin'::public.app_role
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = user_roles.user_id AND p.is_super_admin IS TRUE
      )
      AND (
        public.has_role(auth.uid(), 'admin'::public.app_role)
        OR (
          role IN ('operations'::public.app_role, 'viewer'::public.app_role)
          AND user_id <> auth.uid()
        )
      )
    )
  )
  WITH CHECK (
    private.is_super_admin(auth.uid())
    OR (
      public.has_settings_management_access()
      AND role <> 'admin'::public.app_role
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = user_roles.user_id AND p.is_super_admin IS TRUE
      )
      AND (
        public.has_role(auth.uid(), 'admin'::public.app_role)
        OR (
          role IN ('operations'::public.app_role, 'viewer'::public.app_role)
          AND user_id <> auth.uid()
        )
      )
    )
  );

-- Deleting a role row demotes the account, so the same target rule applies. This
-- only narrows the previous policy (roles/delete permission is still required).
DROP POLICY IF EXISTS "unified_delete_policy" ON public.user_roles;
CREATE POLICY "unified_delete_policy" ON public.user_roles FOR DELETE
  USING (
    public.is_internal_user()
    AND public.has_permission('roles'::text, 'delete'::text)
    AND (
      private.is_super_admin(auth.uid())
      OR public.has_role(auth.uid(), 'admin'::public.app_role)
      OR (
        role IN ('operations'::public.app_role, 'viewer'::public.app_role)
        AND user_id <> auth.uid()
      )
    )
  );

COMMIT;
