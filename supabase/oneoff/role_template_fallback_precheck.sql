-- READ ONLY precheck / verification for
-- supabase/migrations/20261104120000_remove_role_template_permission_fallback.sql
--
-- OPERATOR ORDER (Production, by a human only):
--   1. PRECHECK: run this script with a read-only connection and keep the
--      output. Review sections 1, 3, 6, 7 and 8 before going on.
--   2. BACKUP: take the backup the deploy gate requires (the migration inserts
--      rows into public.user_permissions).
--   3. APPLY THE MIGRATION FIRST (npm run db:prepush, then
--      npm run db:deploy:production). Suggested for the deploy session:
--        SET lock_timeout = '5s';
--      so the migration's table locks fail fast instead of queueing behind a
--      long-running transaction (then simply retry).
--   4. THEN deploy the server and frontend commits of the same change, not the
--      other way round: the new server code needs an explicit settings row for
--      user management, so until the backfill has written those rows every
--      admin without one would get 403.
--   5. PRECHECK AGAIN: section 1 must return ZERO rows and section 4 must
--      report has_permission_uses_template = false.
--
-- Section 1 lists every explicit row the migration's backfill will insert,
-- i.e. every permission an active user holds only through the hidden
-- role-template fallback today and would lose without the backfill.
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

-- ---------------------------------------------------------------------------
-- Section 6. Active Super Admins. Must be >= 1: a Super Admin is allowed
-- without any row and is the account that can always repair permissions on
-- the Users & Permissions screen if a row turns out wrong after the change.
-- Do NOT apply the migration while this is 0
-- (see docs/permissions/SUPER_ADMIN_RECOVERY.md).
-- ---------------------------------------------------------------------------
SELECT
  '6_active_super_admins' AS section,
  count(*) AS active_super_admins
FROM public.profiles AS profile
WHERE profile.is_active IS TRUE
  AND profile.is_super_admin IS TRUE;

-- ---------------------------------------------------------------------------
-- Section 7. TELEGRAM WIDENING - review before applying. The Telegram bots
-- read explicit user_permissions rows only (resolveTelegramActor and, after
-- this change, hasEffectiveWaslaPermission), never the role templates. A
-- backfilled row can therefore GIVE a linked user a Telegram capability they
-- do not have today, although their dashboard/database access is unchanged.
-- One row per active, verified telegram_actor_mappings link, backfilled key
-- and Telegram surface that key would open. link_allows = false: the link's
-- role or executive domains still block that surface.
-- already_granted_before = true only for request review on settings.can_edit
-- by the admin role, which the old JS template mirror already granted.
-- Sources: server/lib/telegram/actors.js (CAPABILITY_PERMISSIONS),
-- telegram/requests/catalog.js (REQUEST_TYPES_BY_MODULE) and
-- telegram/operations/adminConsole.js (sensitive rider data, fuel import).
-- vehicle_report (executive.fleet) is absent: it has no template and is not
-- backfilled.
-- ---------------------------------------------------------------------------
WITH effective_role AS (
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
),
backfill_row AS (
  -- Exactly the rows of section 1 (the rows the backfill inserts).
  SELECT
    effective_role.user_id, effective_role.email, effective_role.role,
    template.permission_key, template.can_view, template.can_edit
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
),
telegram_surface (surface, permission_key, field, link_role, executive_domain) AS (
  VALUES
    ('operations.requests.iban.review', 'settings', 'can_edit', 'operations', NULL),
    ('operations.riders', 'employees', 'can_view', 'operations', NULL),
    ('operations.attendance', 'attendance', 'can_view', 'operations', NULL),
    ('operations.orders', 'orders', 'can_view', 'operations', NULL),
    ('operations.vehicles', 'vehicles', 'can_view', 'operations', NULL),
    ('operations.maintenance', 'maintenance', 'can_view', 'operations', NULL),
    ('operations.violations', 'violation_resolver', 'can_view', 'operations', NULL),
    ('operations.documents', 'employees', 'can_view', 'operations', NULL),
    ('operations.expiries', 'alerts', 'can_view', 'operations', NULL),
    ('operations.requests', 'settings', 'can_view', 'operations', NULL),
    ('operations.summary', 'dashboard', 'can_view', 'operations', NULL),
    ('operations.alerts', 'alerts', 'can_view', 'operations', NULL),
    ('rider request review (all types)', 'settings', 'can_edit', 'operations', NULL),
    ('rider request review (attendance types)', 'attendance', 'can_edit', 'operations', NULL),
    ('rider search: sensitive identifiers', 'employees', 'can_edit', 'operations', NULL),
    ('/import_km, /import_fuel', 'fuel', 'can_edit', 'operations', NULL),
    ('executive.finance.payroll', 'salaries', 'can_view', 'executive', 'executive.finance.payroll'),
    ('executive.workforce', 'employees', 'can_view', 'executive', 'executive.workforce'),
    ('executive.operations', 'dashboard', 'can_view', 'executive', 'executive.operations'),
    ('executive.compliance', 'alerts', 'can_view', 'executive', 'executive.compliance'),
    ('executive.requests', 'settings', 'can_view', 'executive', 'executive.requests'),
    ('executive.summary', 'dashboard', 'can_view', 'executive', 'executive.summary'),
    ('executive.finance', 'finance', 'can_view', 'executive', 'executive.finance')
)
SELECT
  '7_telegram_capabilities_gained' AS section,
  backfill_row.user_id,
  backfill_row.email,
  backfill_row.role::text AS template_role,
  mapping.telegram_user_id,
  mapping.operations_enabled,
  mapping.executive_enabled,
  mapping.executive_domains,
  telegram_surface.surface,
  telegram_surface.permission_key,
  telegram_surface.field,
  CASE telegram_surface.link_role
    WHEN 'operations' THEN mapping.operations_enabled IS TRUE
    ELSE mapping.executive_enabled IS TRUE
      AND telegram_surface.executive_domain = ANY (mapping.executive_domains)
  END AS link_allows,
  (telegram_surface.surface = 'rider request review (all types)'
    AND backfill_row.role = 'admin'::public.app_role) AS already_granted_before
FROM backfill_row
JOIN public.telegram_actor_mappings AS mapping
  ON mapping.user_id = backfill_row.user_id
 AND mapping.is_active IS TRUE
 AND mapping.verified_at IS NOT NULL
JOIN telegram_surface
  ON telegram_surface.permission_key = backfill_row.permission_key
 AND CASE telegram_surface.field
       WHEN 'can_view' THEN backfill_row.can_view
       ELSE backfill_row.can_edit
     END
ORDER BY backfill_row.email, telegram_surface.surface;

-- ---------------------------------------------------------------------------
-- Section 8. The same widening on the dashboard's Telegram management
-- actions (server/lib/telegram/admin/actions.js). They read explicit rows only
-- and need no Telegram link: settings view/edit (control center, bot settings,
-- broadcasts), salaries (salary slips), employees, orders, violation_resolver.
-- One row per active user and backfilled key that opens such actions.
-- ---------------------------------------------------------------------------
WITH effective_role AS (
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
)
SELECT
  '8_dashboard_telegram_actions_gained' AS section,
  effective_role.user_id,
  effective_role.email,
  effective_role.role::text AS template_role,
  template.permission_key,
  template.can_view,
  template.can_edit
FROM effective_role
JOIN private.role_permission_templates AS template
  ON template.role = effective_role.role
WHERE template.permission_key IN ('settings', 'salaries', 'employees', 'orders', 'violation_resolver')
  AND (template.can_view OR template.can_edit)
  AND NOT EXISTS (
    SELECT 1
    FROM public.user_permissions AS permission
    WHERE permission.user_id = effective_role.user_id
      AND permission.permission_key = template.permission_key
  )
ORDER BY effective_role.email, template.permission_key;

ROLLBACK;
