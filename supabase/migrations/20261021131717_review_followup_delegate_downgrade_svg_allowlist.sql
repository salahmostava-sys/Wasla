-- Review follow-up for 20261019120000 and 20261019120200 (both immutable).
--
-- 1) public.user_permissions — settings delegates may lower or remove permissions.
--    Under 20261019120000 the UPDATE/DELETE USING clauses required the CURRENT row
--    (and the role template) to be within the delegate's own permission, so a
--    delegate could not even turn a permission they do not hold off.
--    After this migration, for a settings delegate (settings management access,
--    neither Super Admin nor the admin role):
--      * UPDATE: any row of a delegable target (another, non-Super-Admin,
--        non-admin-role account) may be selected; WITH CHECK judges the RESULTING
--        row only: every flag left true must be held by the delegate. Lowering a
--        flag the delegate lacks to false is therefore allowed; raising is not.
--        A delegate may not move a row to another account or permission key
--        (that would hand the old key back to the role template); a trigger
--        rejects such updates because WITH CHECK cannot see the old row.
--      * DELETE: allowed only when the role-template value that applies after
--        the delete does not raise any flag the delegate lacks
--        (template true, row false, delegate lacks it => blocked).
--      * Own rows, Super Admin and admin-role targets stay protected; INSERT is
--        unchanged.
--    Super Admin and admin-role callers keep the previous behaviour.
--
-- 2) storage.buckets — 20261019120200 skipped a bucket whose only allowed MIME type
--    was image/svg+xml (an empty list means "any type"), so such a bucket kept
--    accepting SVG. Such a bucket now gets the safe raster allowlist
--    (jpeg, png, webp, gif); any other SVG entry is removed. Buckets without an
--    SVG entry, the size limit and all stored objects are left untouched.
BEGIN;

-- ── 1) user_permissions ─────────────────────────────────────────────────────

-- True when deleting the explicit row (handing the key back to the target's role
-- template) does not raise any flag beyond the caller's own effective permission.
CREATE OR REPLACE FUNCTION private.permission_row_removal_within_caller_authority(
  p_user_id uuid,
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
  SELECT private.caller_holds_permission_flags(
    p_permission_key,
    private.role_default_permission(p_user_id, public._permission_resource_key(p_permission_key), 'view')
      AND NOT COALESCE(p_can_view, false),
    private.role_default_permission(p_user_id, public._permission_resource_key(p_permission_key), 'edit')
      AND NOT COALESCE(p_can_edit, false),
    private.role_default_permission(p_user_id, public._permission_resource_key(p_permission_key), 'delete')
      AND NOT COALESCE(p_can_delete, false),
    private.role_default_permission(p_user_id, public._permission_resource_key(p_permission_key), 'approve')
      AND NOT COALESCE(p_can_approve, false),
    private.role_default_permission(p_user_id, public._permission_resource_key(p_permission_key), 'pay')
      AND NOT COALESCE(p_can_pay, false)
  );
$$;

COMMENT ON FUNCTION private.permission_row_removal_within_caller_authority(uuid, text, boolean, boolean, boolean, boolean, boolean) IS
  'True when every flag the target role template would raise after deleting the explicit row is held by auth.uid().';

REVOKE ALL ON FUNCTION private.permission_row_removal_within_caller_authority(uuid, text, boolean, boolean, boolean, boolean, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.permission_row_removal_within_caller_authority(uuid, text, boolean, boolean, boolean, boolean, boolean)
  TO authenticated, service_role;

-- WITH CHECK only sees the new row, so moving a row to another account or key
-- (which silently restores the old key's role template) is rejected here.
CREATE OR REPLACE FUNCTION private.prevent_delegate_permission_row_reassignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
BEGIN
  -- Migrations and service_role maintenance run without an end-user JWT.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS NOT DISTINCT FROM OLD.user_id
     AND NEW.permission_key IS NOT DISTINCT FROM OLD.permission_key THEN
    RETURN NEW;
  END IF;

  IF private.is_super_admin(auth.uid())
     OR public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Settings delegates cannot move a permission row to another account or permission key'
    USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION private.prevent_delegate_permission_row_reassignment() IS
  'Rejects user_permissions updates by settings delegates that change user_id or permission_key.';

REVOKE ALL ON FUNCTION private.prevent_delegate_permission_row_reassignment()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS prevent_delegate_permission_row_reassignment ON public.user_permissions;
CREATE TRIGGER prevent_delegate_permission_row_reassignment
  BEFORE UPDATE OF user_id, permission_key ON public.user_permissions
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_delegate_permission_row_reassignment();

-- USING: which rows may be selected (no flag cap, so a lowering can reach them).
-- WITH CHECK: the resulting row may only keep flags the delegate holds.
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
          OR private.is_delegable_permission_target(user_id)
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
          )
        )
      )
    )
  );

-- A delete is a removal; it is blocked only when the role template that takes
-- over would raise a flag the delegate lacks.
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
            AND private.permission_row_removal_within_caller_authority(
              user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay
            )
          )
        )
      )
    )
  );

-- ── 2) storage.buckets: no SVG, never an empty (= any type) list ────────────

-- Returns the MIME allowlist without image/svg+xml. A list that held only SVG
-- becomes the safe raster allowlist instead of an empty "any type" list.
-- NULL and lists without SVG are returned unchanged.
CREATE OR REPLACE FUNCTION private.svg_free_image_mime_types(p_mime_types text[])
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_mime_types IS NULL THEN NULL
    WHEN NOT EXISTS (
      SELECT 1 FROM unnest(p_mime_types) AS item(mime)
      WHERE lower(btrim(item.mime)) = 'image/svg+xml'
    ) THEN p_mime_types
    WHEN EXISTS (
      SELECT 1 FROM unnest(p_mime_types) AS item(mime)
      WHERE lower(btrim(item.mime)) <> 'image/svg+xml'
    ) THEN ARRAY(
      SELECT item.mime
      FROM unnest(p_mime_types) WITH ORDINALITY AS item(mime, ordinal)
      WHERE lower(btrim(item.mime)) <> 'image/svg+xml'
      ORDER BY item.ordinal
    )
    ELSE ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[]
  END;
$$;

COMMENT ON FUNCTION private.svg_free_image_mime_types(text[]) IS
  'Storage MIME allowlist without image/svg+xml; an SVG-only list becomes jpeg/png/webp/gif.';

REVOKE ALL ON FUNCTION private.svg_free_image_mime_types(text[])
  FROM PUBLIC, anon, authenticated, service_role;

UPDATE storage.buckets
SET allowed_mime_types = private.svg_free_image_mime_types(allowed_mime_types)
WHERE allowed_mime_types IS DISTINCT FROM private.svg_free_image_mime_types(allowed_mime_types);

COMMIT;
