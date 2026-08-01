-- Close a privilege-escalation gap in the settings-delegate feature added by
-- 20260710010000_allow_settings_delegate_permission_management.sql.
--
-- That migration let a non-admin user with a `user_permissions` row of
-- permission_key='settings', can_edit=true manage OTHER users' roles and
-- permissions (the intended feature: an admin can delegate the permission
-- matrix without handing out full admin). But the INSERT/UPDATE policies it
-- added placed no restriction on the row's target user_id or the role/
-- permission value being written. A settings-delegate could therefore:
--   UPDATE user_roles SET role = 'admin' WHERE user_id = auth.uid();
--   INSERT INTO user_permissions (user_id, permission_key, can_edit) VALUES (auth.uid(), 'finance', true);
-- and grant themselves full admin or arbitrary permissions in one write.
--
-- This mirrors, at the RLS layer, the guardrail server/lib/handlers.js already
-- enforces for the admin-update-user API path (assertDelegateAllowed): a
-- delegate must not be able to assign the admin role, or modify a row that
-- currently belongs to an admin. Real admins are unaffected.

BEGIN;

-- user_roles: a delegate may manage other users' roles, but may not assign
-- 'admin', and may not modify a row that currently belongs to an admin.
DROP POLICY IF EXISTS "unified_insert_policy" ON public."user_roles";
CREATE POLICY "unified_insert_policy" ON public."user_roles" FOR INSERT
  WITH CHECK (
    has_role(auth.uid(), 'admin'::app_role)
    OR (
      public.has_settings_management_access()
      AND role <> 'admin'::app_role
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = user_roles.user_id AND ur.role = 'admin'::app_role
      )
    )
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public."user_roles";
CREATE POLICY "unified_update_policy" ON public."user_roles" FOR UPDATE
  USING (
    has_role(auth.uid(), 'admin'::app_role)
    OR (public.has_settings_management_access() AND role <> 'admin'::app_role)
  )
  WITH CHECK (
    has_role(auth.uid(), 'admin'::app_role)
    OR (public.has_settings_management_access() AND role <> 'admin'::app_role)
  );

-- user_permissions: a delegate may manage other users' permission rows, but
-- may not write to their own row (which is exactly the self-escalation path).
DROP POLICY IF EXISTS "unified_insert_policy" ON public."user_permissions";
CREATE POLICY "unified_insert_policy" ON public."user_permissions" FOR INSERT
  WITH CHECK (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR (public.has_settings_management_access() AND user_id <> auth.uid())
    )
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public."user_permissions";
CREATE POLICY "unified_update_policy" ON public."user_permissions" FOR UPDATE
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR (public.has_settings_management_access() AND user_id <> auth.uid())
    )
  )
  WITH CHECK (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR (public.has_settings_management_access() AND user_id <> auth.uid())
    )
  );

COMMIT;
