-- READ ONLY precheck / verification for
-- supabase/migrations/20261104120000_remove_role_template_permission_fallback.sql
--
-- Run it twice against Production with a read-only connection:
--   * BEFORE applying the migration: section 1 lists every explicit row the
--     migration's backfill will insert, i.e. every permission an active user
--     holds only through the hidden role-template fallback today and would
--     lose if the fallback were removed without the backfill.
--   * AFTER applying it: section 1 must return ZERO rows, and section 4 must
--     report has_permission_uses_template = false.
-- Nothing here writes: the whole script runs in a READ ONLY transaction that
-- is rolled back.

BEGIN TRANSACTION READ ONLY;

-- ---------------------------------------------------------------------------
-- Section 1. Active users who would lose a permission without the backfill
-- (one row per user and permission key). Expected after the migration: 0 rows.
-- The role is resolved exactly as private.role_default_permission() resolves it.
-- ---------------------------------------------------------------------------
WITH effective_role AS (
  SELECT
    profile.id AS user_id,
    profile.email,
    profile.is_super_admin,
    COALESCE(
      (
        SELECT user_role.role
        FROM public.user_roles AS user_role
        WHERE user_role.user_id = profile.id
        ORDER BY CASE user_role.role
          WHEN 'admin' THEN 1 WHEN 'finance' THEN 2 WHEN 'hr' THEN 3
          WHEN 'operations' THEN 4 WHEN 'viewer' THEN 5 ELSE 99
        END
        LIMIT 1
      ),
      'viewer'::public.app_role
    ) AS role,
    NOT EXISTS (
      SELECT 1 FROM public.user_roles AS user_role WHERE user_role.user_id = profile.id
    ) AS has_no_role_row
  FROM public.profiles AS profile
  WHERE profile.is_active IS TRUE
)
SELECT
  '1_would_lose_without_backfill' AS section,
  effective_role.user_id,
  effective_role.email,
  effective_role.role::text AS template_role,
  effective_role.has_no_role_row,
  effective_role.is_super_admin,
  template.permission_key,
  template.can_view,
  template.can_edit,
  template.can_delete,
  template.can_approve,
  template.can_pay
FROM effective_role
JOIN private.role_permission_templates AS template
  ON template.role = effective_role.role
WHERE (template.can_view OR template.can_edit OR template.can_delete
       OR template.can_approve OR template.can_pay)
  AND NOT EXISTS (
    SELECT 1
    FROM public.user_permissions AS permission
    WHERE permission.user_id = effective_role.user_id
      AND permission.permission_key = template.permission_key
  )
ORDER BY effective_role.email, template.permission_key;

-- ---------------------------------------------------------------------------
-- Section 2. Summary of section 1 per role and key (same rule).
-- ---------------------------------------------------------------------------
WITH effective_role AS (
  SELECT
    profile.id AS user_id,
    COALESCE(
      (
        SELECT user_role.role
        FROM public.user_roles AS user_role
        WHERE user_role.user_id = profile.id
        ORDER BY CASE user_role.role
          WHEN 'admin' THEN 1 WHEN 'finance' THEN 2 WHEN 'hr' THEN 3
          WHEN 'operations' THEN 4 WHEN 'viewer' THEN 5 ELSE 99
        END
        LIMIT 1
      ),
      'viewer'::public.app_role
    ) AS role
  FROM public.profiles AS profile
  WHERE profile.is_active IS TRUE
)
SELECT
  '2_backfill_summary' AS section,
  effective_role.role::text AS template_role,
  template.permission_key,
  count(*) AS users_without_explicit_row
FROM effective_role
JOIN private.role_permission_templates AS template
  ON template.role = effective_role.role
WHERE (template.can_view OR template.can_edit OR template.can_delete
       OR template.can_approve OR template.can_pay)
  AND NOT EXISTS (
    SELECT 1
    FROM public.user_permissions AS permission
    WHERE permission.user_id = effective_role.user_id
      AND permission.permission_key = template.permission_key
  )
GROUP BY effective_role.role, template.permission_key
ORDER BY effective_role.role::text, template.permission_key;

-- ---------------------------------------------------------------------------
-- Section 3. UI-only page keys. app_settings and vehicle_report have no
-- database template (no RLS policy reads them), but until this change the
-- dashboard showed those pages from its own role defaults
-- (frontend/shared/constants/permissionDefaults.ts) when a user had no row.
-- The dashboard now requires an explicit row, so these active, non-Super-Admin
-- users lose the page from the menu unless an admin grants it on the Users &
-- Permissions screen. The migration does NOT backfill these keys on purpose:
-- vehicle_report also gates the Telegram executive fleet domain, so writing it
-- would grant a capability the database never granted before.
-- The values below mirror DEFAULT_PERMISSIONS (frontend) for those two keys.
-- ---------------------------------------------------------------------------
WITH frontend_default (role, permission_key, can_view, can_edit, can_delete) AS (
  VALUES
    ('admin'::public.app_role, 'app_settings', true, true, true),
    ('hr'::public.app_role, 'app_settings', true, false, false),
    ('finance'::public.app_role, 'app_settings', true, false, false),
    ('operations'::public.app_role, 'app_settings', true, false, false),
    ('admin'::public.app_role, 'vehicle_report', true, true, true),
    ('finance'::public.app_role, 'vehicle_report', true, false, false),
    ('operations'::public.app_role, 'vehicle_report', true, true, true),
    ('viewer'::public.app_role, 'vehicle_report', true, false, false)
),
effective_role AS (
  SELECT
    profile.id AS user_id,
    profile.email,
    COALESCE(
      (
        SELECT user_role.role
        FROM public.user_roles AS user_role
        WHERE user_role.user_id = profile.id
        ORDER BY CASE user_role.role
          WHEN 'admin' THEN 1 WHEN 'finance' THEN 2 WHEN 'hr' THEN 3
          WHEN 'operations' THEN 4 WHEN 'viewer' THEN 5 ELSE 99
        END
        LIMIT 1
      ),
      'viewer'::public.app_role
    ) AS role
  FROM public.profiles AS profile
  WHERE profile.is_active IS TRUE
    AND profile.is_super_admin IS NOT TRUE
)
SELECT
  '3_ui_only_pages_without_row' AS section,
  effective_role.user_id,
  effective_role.email,
  effective_role.role::text AS ui_role,
  frontend_default.permission_key,
  frontend_default.can_view,
  frontend_default.can_edit,
  frontend_default.can_delete
FROM effective_role
JOIN frontend_default ON frontend_default.role = effective_role.role
WHERE NOT EXISTS (
  SELECT 1
  FROM public.user_permissions AS permission
  WHERE permission.user_id = effective_role.user_id
    AND permission.permission_key = frontend_default.permission_key
)
ORDER BY effective_role.email, frontend_default.permission_key;

-- ---------------------------------------------------------------------------
-- Section 4. Function state. Before the migration
-- has_permission_uses_template = true; after it, false.
-- ---------------------------------------------------------------------------
SELECT
  '4_function_state' AS section,
  (
    SELECT max(version)
    FROM supabase_migrations.schema_migrations
  ) AS latest_applied_migration,
  pg_get_functiondef('private.has_permission(text, text)'::regprocedure)
    ILIKE '%role_default_permission%' AS has_permission_uses_template,
  (SELECT count(*) FROM private.role_permission_templates) AS template_rows_kept;

-- ---------------------------------------------------------------------------
-- Section 5 (informational). Inactive profiles that hold template grants
-- without explicit rows. They are denied today and after the migration; if
-- one is reactivated later it holds only its explicit rows, so the admin
-- should apply role defaults (or set the rows) on the screen at that time.
-- ---------------------------------------------------------------------------
SELECT
  '5_inactive_without_rows' AS section,
  count(DISTINCT profile.id) AS inactive_profiles_relying_on_templates
FROM public.profiles AS profile
JOIN private.role_permission_templates AS template
  ON template.role = COALESCE(
    (
      SELECT user_role.role
      FROM public.user_roles AS user_role
      WHERE user_role.user_id = profile.id
      ORDER BY CASE user_role.role
        WHEN 'admin' THEN 1 WHEN 'finance' THEN 2 WHEN 'hr' THEN 3
        WHEN 'operations' THEN 4 WHEN 'viewer' THEN 5 ELSE 99
      END
      LIMIT 1
    ),
    'viewer'::public.app_role
  )
WHERE profile.is_active IS NOT TRUE
  AND (template.can_view OR template.can_edit OR template.can_delete
       OR template.can_approve OR template.can_pay)
  AND NOT EXISTS (
    SELECT 1
    FROM public.user_permissions AS permission
    WHERE permission.user_id = profile.id
      AND permission.permission_key = template.permission_key
  );

ROLLBACK;
