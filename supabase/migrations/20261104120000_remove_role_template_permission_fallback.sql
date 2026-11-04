-- Remove the hidden role-template permission fallback (product decision
-- 2026-11-04, issue #126: "control permissions from the program UI only;
-- delete any hidden role template").
--
-- Before: private.has_permission() = inactive deny; Super Admin allow; an
-- explicit public.user_permissions row is authoritative; NO row -> the
-- caller's role template (private.role_default_permission() reading
-- private.role_permission_templates).
-- After:  inactive deny; Super Admin allow; an explicit row is authoritative;
-- NO row -> DENY. Role templates are no longer consulted at decision time.
--
-- private.role_permission_templates and private.role_default_permission() are
-- kept unchanged. They are reference data only: this migration reads the
-- table once for the backfill below, and the Users & Permissions screen
-- prefills a user's explicit rows from its own role defaults
-- (frontend DEFAULT_PERMISSIONS) when a user is created, a role is changed or
-- "reset to role defaults" is used; the admin edits those rows before or
-- after saving. The retired delegate helpers that still call
-- role_default_permission() (role_default_within_caller_authority,
-- permission_row_removal_within_caller_authority) are referenced by no policy
-- since 20261028090100 and are left in place.
--
-- (a) SAFETY BACKFILL. Every ACTIVE profile (is_active = true) receives an
--     explicit row for each permission key its role template grants at least
--     one flag for, copied flag for flag from the template, when it has no row
--     for that key yet. The role is chosen exactly as
--     private.role_default_permission() chose it (admin > finance > hr >
--     operations > viewer; viewer when the user holds no role). Existing rows,
--     explicit denies included, are never changed (ON CONFLICT DO NOTHING).
--     For every active user the effective permission is therefore identical
--     before and after this migration; only its source moves from the hidden
--     template into a row the screen shows and the admin can edit.
--     Not backfilled: inactive profiles (denied either way today; on
--     reactivation they hold only their explicit rows), template rows with
--     every flag false (a missing row already denies), and the UI-only page
--     keys app_settings / vehicle_report, which have no template.
--     TELEGRAM CAVEAT: the Telegram bots and the dashboard's Telegram
--     management actions read explicit rows only and never read templates,
--     so a backfilled row can WIDEN a user's Telegram access (for example an
--     operations or executive capability, sensitive rider data or fuel
--     import) although their database access is unchanged. Precheck sections
--     7 and 8 list exactly who gains what; review them before applying.
-- (b) private.has_permission() is redefined without the fallback. Signature,
--     LANGUAGE, STABLE, SECURITY DEFINER and search_path are unchanged;
--     CREATE OR REPLACE keeps the owner and the EXECUTE grants.
--     private.has_settings_management_access() is unchanged and follows.
--
-- Both steps run in one transaction behind locks that hold off concurrent
-- role, permission and activation writes, so no request can observe a
-- missing-row deny for a user the backfill was about to cover.
--
-- OPERATOR ORDER (Production is applied by a human only):
--   1. Precheck (read-only): run supabase/oneoff/role_template_fallback_precheck.sql
--      against Production and keep the output. Section 1 lists exactly the
--      rows this backfill inserts; section 3 lists UI-only page grants
--      (app_settings, vehicle_report) that no database template covers;
--      section 6 must show at least one active Super Admin; sections 7 and 8
--      list the Telegram widening described above.
--   2. Backup: this migration contains INSERT DML into public.user_permissions,
--      so take the backup the deploy gate requires.
--   3. Apply this migration FIRST through the supported deploy path
--      (npm run db:prepush, then npm run db:deploy:production), suggested
--      with SET lock_timeout = '5s' so the locks below fail fast (retry).
--   4. THEN deploy the server/frontend change: the new server code requires
--      an explicit settings row for user management, so deploying it before
--      the backfill would 403 every admin without one.
--   5. Verify: run the precheck again. Section 1 must return zero rows and
--      section 4 must report has_permission_uses_template = false.
BEGIN;

LOCK TABLE public.profiles, public.user_roles, public.user_permissions
  IN SHARE ROW EXCLUSIVE MODE;

-- ---------------------------------------------------------------------------
-- (a) Safety backfill: materialize the template grants still in effect.
-- ---------------------------------------------------------------------------

INSERT INTO public.user_permissions (
  user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay
)
SELECT
  effective_role.user_id,
  template.permission_key,
  template.can_view,
  template.can_edit,
  template.can_delete,
  template.can_approve,
  template.can_pay
FROM (
  SELECT
    profile.id AS user_id,
    COALESCE(
      (
        SELECT user_role.role
        FROM public.user_roles AS user_role
        WHERE user_role.user_id = profile.id
        ORDER BY CASE user_role.role
          WHEN 'admin' THEN 1
          WHEN 'finance' THEN 2
          WHEN 'hr' THEN 3
          WHEN 'operations' THEN 4
          WHEN 'viewer' THEN 5
          ELSE 99
        END
        LIMIT 1
      ),
      'viewer'::public.app_role
    ) AS role
  FROM public.profiles AS profile
  WHERE profile.is_active IS TRUE
) AS effective_role
JOIN private.role_permission_templates AS template
  ON template.role = effective_role.role
WHERE template.can_view
   OR template.can_edit
   OR template.can_delete
   OR template.can_approve
   OR template.can_pay
ON CONFLICT (user_id, permission_key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- (b) Effective permission without the role-template fallback.
-- ---------------------------------------------------------------------------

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

  IF private.is_super_admin(auth.uid()) THEN
    RETURN true;
  END IF;

  SELECT
    CASE
      WHEN p_action = 'view' THEN permission.can_view
      WHEN p_action IN ('write', 'edit') THEN permission.can_edit
      WHEN p_action = 'approve' THEN permission.can_approve
      WHEN p_action = 'pay' THEN permission.can_pay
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

  -- No explicit row: deny. Role templates are not consulted.
  RETURN false;
END;
$$;

COMMENT ON FUNCTION private.has_permission(text, text) IS
  'Effective permission: inactive deny; Super Admin allow; explicit user_permissions row authoritative; missing row denies. Role templates are not consulted.';

COMMENT ON FUNCTION private.has_settings_management_access() IS
  'Super Admin or an explicit settings edit permission row. Admin role alone is not sufficient.';

COMMENT ON FUNCTION private.role_default_permission(uuid, text, text) IS
  'Role-template lookup kept as reference data only; private.has_permission() no longer calls it (20261104120000).';

COMMIT;
