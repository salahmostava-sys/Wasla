-- F-06 (docs/BUG_REPORT_2026-11-04.md): the user_roles INSERT/UPDATE policies
-- (20261028090100) keep the admin role and Super Admin accounts out of reach of
-- a non-Super-Admin admin, but the DELETE policy did not: such an admin could
-- delete another admin's role row (demoting them), then reset their password
-- through the user-management API now that the target no longer "holds admin".
-- DELETE gets the same guards: outside Super Admin, only non-admin role rows
-- of non-Super-Admin accounts, and only by an admin with settings access.
BEGIN;

DROP POLICY IF EXISTS "unified_delete_policy" ON public.user_roles;
CREATE POLICY "unified_delete_policy" ON public.user_roles FOR DELETE
  USING (
    public.is_internal_user()
    AND public.has_permission('roles'::text, 'delete'::text)
    AND (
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
  );

COMMIT;
