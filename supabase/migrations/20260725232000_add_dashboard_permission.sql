-- Add an explicit dashboard permission so the root route can be guarded by
-- the same per-user permission matrix as every other protected page.
--
-- The backend dashboard RPC already permits active admin/hr/finance/operations
-- roles and rejects viewer accounts. This backfill mirrors that rule while
-- preserving any dashboard permission row that may already exist.

WITH user_role_templates AS (
  SELECT
    users.id AS user_id,
    COALESCE(
      (
        SELECT user_roles.role::text
        FROM public.user_roles
        WHERE user_roles.user_id = users.id
        ORDER BY user_roles.role::text
        LIMIT 1
      ),
      'viewer'
    ) AS role_name
  FROM auth.users
)
INSERT INTO public.user_permissions (
  user_id,
  permission_key,
  can_view,
  can_edit,
  can_delete
)
SELECT
  user_role_templates.user_id,
  'dashboard',
  user_role_templates.role_name IN ('admin', 'hr', 'finance', 'operations'),
  false,
  false
FROM user_role_templates
ON CONFLICT (user_id, permission_key) DO NOTHING;

COMMENT ON COLUMN public.user_permissions.permission_key IS
  'Application page key, including dashboard, used by the per-user permission matrix.';
