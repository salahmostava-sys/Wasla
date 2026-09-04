-- Disposable local validation ONLY: reset container to Production-like 131400-applied / 131500-pending.
-- Keeps 131400 schema; removes 131500 artifacts if a prior local apply left them behind.

DROP TRIGGER IF EXISTS guard_profiles_super_admin_trigger ON public.profiles;
DROP FUNCTION IF EXISTS private.guard_profiles_super_admin();

ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS is_super_admin CASCADE;

CREATE OR REPLACE FUNCTION private.is_super_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT false;
$$;

CREATE OR REPLACE FUNCTION private.has_permission(
  p_resource text,
  p_action text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_allowed boolean;
  v_found boolean := false;
  v_permission_key text := public._permission_resource_key(p_resource);
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_active_user(auth.uid()) THEN
    RETURN false;
  END IF;

  SELECT
    CASE
      WHEN p_action = 'view' THEN permission.can_view
      WHEN p_action IN ('write', 'edit') THEN permission.can_edit
      WHEN p_action = 'approve' THEN permission.can_approve
      WHEN p_action = 'delete' THEN permission.can_delete
      ELSE false
    END,
    true
  INTO v_allowed, v_found
  FROM public.user_permissions AS permission
  WHERE permission.user_id = auth.uid()
    AND permission.permission_key = v_permission_key
  LIMIT 1;

  IF v_found THEN
    RETURN COALESCE(v_allowed, false);
  END IF;

  RETURN private.role_default_permission(auth.uid(), v_permission_key, p_action);
END;
$$;

DELETE FROM supabase_migrations.schema_migrations
WHERE version IN ('20260813140000', '20260813150000');

INSERT INTO supabase_migrations.schema_migrations (version)
VALUES ('20260813140000')
ON CONFLICT DO NOTHING;
