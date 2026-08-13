-- Super Admin authorization (feature/user-permissions-ui)
-- Precedence: inactive -> deny; is_super_admin -> allow; user_permissions row -> authoritative; else role template.
-- Bootstrap: Salah@gmail.com (case-insensitive match against auth.users.email).

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Profile column
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_super_admin boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.profiles.is_super_admin IS
  'Explicit Super Admin flag. NOT inferred from user_roles.role = admin. Managed only by Super Admin or service_role recovery.';

-- ---------------------------------------------------------------------------
-- 2. Backend helpers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.is_super_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_user_id
      AND COALESCE(p.is_active, true)
      AND p.is_super_admin IS TRUE
  );
$$;

COMMENT ON FUNCTION private.is_super_admin(uuid) IS
  'True when profile exists, is active, and is_super_admin = true. Not inferred from admin role.';

CREATE OR REPLACE FUNCTION public.is_super_admin(p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.is_super_admin(p_user_id);
$$;

REVOKE ALL ON FUNCTION public.is_super_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.has_settings_management_access()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.is_super_admin(auth.uid())
    OR private.has_permission('settings', 'edit');
$$;

COMMENT ON FUNCTION private.has_settings_management_access() IS
  'Super Admin or effective settings edit permission (explicit row or role template). Admin role alone is not sufficient.';

CREATE OR REPLACE FUNCTION public.has_settings_management_access()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.has_settings_management_access();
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

  IF private.is_super_admin(auth.uid()) THEN
    RETURN true;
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

COMMENT ON FUNCTION private.has_permission(text, text) IS
  'Effective permission: inactive deny; super admin allow; explicit user row authoritative; missing row uses role template.';

-- ---------------------------------------------------------------------------
-- 3. Bootstrap first Super Admin (Salah@gmail.com, case-insensitive)
-- Must run BEFORE guard_profiles_super_admin — migration runner may not satisfy
-- the trigger's elevated-session condition (session_user + auth.uid() IS NULL).
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_target_email constant text := 'Salah@gmail.com';
  v_auth_match_count integer;
  v_profile_match_count integer;
  v_user_id uuid;
  v_profile_id uuid;
  v_profile_active boolean;
BEGIN
  SELECT count(*)::integer
  INTO v_auth_match_count
  FROM auth.users u
  WHERE lower(u.email) = lower(v_target_email);

  IF v_auth_match_count = 0 THEN
    RAISE EXCEPTION
      'Super Admin bootstrap failed: no auth.users row matches % (case-insensitive). Create the Production account before applying this migration.',
      v_target_email;
  END IF;

  IF v_auth_match_count > 1 THEN
    RAISE EXCEPTION
      'Super Admin bootstrap failed: % auth.users rows match % (case-insensitive). Resolve duplicate emails before applying this migration.',
      v_auth_match_count, v_target_email;
  END IF;

  SELECT u.id
  INTO v_user_id
  FROM auth.users u
  WHERE lower(u.email) = lower(v_target_email)
  LIMIT 1;

  SELECT count(*)::integer
  INTO v_profile_match_count
  FROM public.profiles p
  WHERE lower(p.email) = lower(v_target_email);

  IF v_profile_match_count = 0 THEN
    RAISE EXCEPTION
      'Super Admin bootstrap failed: no profiles row matches % (case-insensitive).',
      v_target_email;
  END IF;

  IF v_profile_match_count > 1 THEN
    RAISE EXCEPTION
      'Super Admin bootstrap failed: % profiles rows match % (case-insensitive). Resolve duplicate profile emails before applying this migration.',
      v_profile_match_count, v_target_email;
  END IF;

  SELECT p.id, COALESCE(p.is_active, true)
  INTO v_profile_id, v_profile_active
  FROM public.profiles p
  WHERE lower(p.email) = lower(v_target_email)
  LIMIT 1;

  IF v_profile_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION
      'Super Admin bootstrap failed: auth.users id % does not match profiles id % for %.',
      v_user_id, v_profile_id, v_target_email;
  END IF;

  IF NOT COALESCE(v_profile_active, true) THEN
    RAISE EXCEPTION
      'Super Admin bootstrap failed: profile for % is inactive.',
      v_target_email;
  END IF;

  UPDATE public.profiles
  SET
    is_super_admin = true,
    is_active = true,
    updated_at = now()
  WHERE id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Super Admin bootstrap failed: profile row missing for auth.users id % (email %).',
      v_user_id, v_target_email;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Last Super Admin + grant/revoke protection (triggers)
-- Installed AFTER bootstrap so the first Super Admin can be seeded safely.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.guard_profiles_super_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_elevated boolean := session_user IN ('postgres', 'supabase_admin', 'supabase_storage_admin')
    AND auth.uid() IS NULL;
  v_remaining integer;
  v_old_active_super boolean;
  v_new_active_super boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_super_admin IS TRUE AND NOT v_elevated THEN
      IF auth.uid() IS NULL OR NOT private.is_super_admin(auth.uid()) THEN
        RAISE EXCEPTION 'Only Super Admin can grant Super Admin status';
      END IF;
      IF NEW.id = auth.uid() THEN
        RAISE EXCEPTION 'Self-escalation to Super Admin is not allowed';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  v_old_active_super := COALESCE(OLD.is_super_admin, false) AND COALESCE(OLD.is_active, true);
  v_new_active_super := COALESCE(NEW.is_super_admin, false) AND COALESCE(NEW.is_active, true);

  IF TG_OP = 'UPDATE' THEN
    IF NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin THEN
      IF NOT v_elevated THEN
        IF auth.uid() IS NULL OR NOT private.is_super_admin(auth.uid()) THEN
          RAISE EXCEPTION 'Only Super Admin can grant or revoke Super Admin status';
        END IF;
        IF NEW.is_super_admin IS TRUE AND NEW.id = auth.uid() THEN
          RAISE EXCEPTION 'Self-escalation to Super Admin is not allowed';
        END IF;
      END IF;
    END IF;

    IF v_old_active_super AND NOT v_new_active_super THEN
      SELECT count(*)::integer
      INTO v_remaining
      FROM public.profiles p
      WHERE p.id <> OLD.id
        AND p.is_super_admin IS TRUE
        AND COALESCE(p.is_active, true);

      IF COALESCE(v_remaining, 0) = 0 THEN
        RAISE EXCEPTION 'Cannot demote or deactivate the last active Super Admin';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF v_old_active_super THEN
      SELECT count(*)::integer
      INTO v_remaining
      FROM public.profiles p
      WHERE p.id <> OLD.id
        AND p.is_super_admin IS TRUE
        AND COALESCE(p.is_active, true);

      IF COALESCE(v_remaining, 0) = 0 THEN
        RAISE EXCEPTION 'Cannot delete the last active Super Admin profile';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS guard_profiles_super_admin_trigger ON public.profiles;
CREATE TRIGGER guard_profiles_super_admin_trigger
  BEFORE INSERT OR UPDATE OR DELETE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_profiles_super_admin();

-- ---------------------------------------------------------------------------
-- 5. User / permission management RLS (Super Admin replaces admin role bypass)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_delete_policy" ON public.profiles;
CREATE POLICY "unified_delete_policy" ON public.profiles FOR DELETE
  USING (
    is_active_user(auth.uid())
    AND has_permission('settings', 'delete')
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.profiles;
CREATE POLICY "unified_insert_policy" ON public.profiles FOR INSERT
  WITH CHECK (public.has_settings_management_access());

DROP POLICY IF EXISTS "unified_select_policy" ON public.profiles;
CREATE POLICY "unified_select_policy" ON public.profiles FOR SELECT
  TO authenticated
  USING (
    auth.uid() = id
    OR (
      public.is_active_user(auth.uid())
      AND public.has_settings_management_access()
    )
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.profiles;
CREATE POLICY "unified_update_policy" ON public.profiles FOR UPDATE
  USING (
    auth.uid() = id
    OR (
      is_active_user(auth.uid())
      AND public.has_settings_management_access()
    )
  )
  WITH CHECK (
    auth.uid() = id
    OR (
      is_active_user(auth.uid())
      AND public.has_settings_management_access()
    )
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.user_permissions;
CREATE POLICY "unified_insert_policy" ON public.user_permissions FOR INSERT
  WITH CHECK (
    is_active_user(auth.uid())
    AND (
      private.is_super_admin(auth.uid())
      OR (
        public.has_settings_management_access()
        AND user_id <> auth.uid()
        AND NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = user_permissions.user_id AND p.is_super_admin IS TRUE
        )
      )
    )
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.user_permissions;
CREATE POLICY "unified_update_policy" ON public.user_permissions FOR UPDATE
  USING (
    is_active_user(auth.uid())
    AND (
      private.is_super_admin(auth.uid())
      OR (
        public.has_settings_management_access()
        AND user_id <> auth.uid()
        AND NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = user_permissions.user_id AND p.is_super_admin IS TRUE
        )
      )
    )
  )
  WITH CHECK (
    is_active_user(auth.uid())
    AND (
      private.is_super_admin(auth.uid())
      OR (
        public.has_settings_management_access()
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
      AND role <> 'admin'::app_role
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = user_roles.user_id AND p.is_super_admin IS TRUE
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = user_roles.user_id AND ur.role = 'admin'::app_role
      )
    )
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.user_roles;
CREATE POLICY "unified_update_policy" ON public.user_roles FOR UPDATE
  USING (
    private.is_super_admin(auth.uid())
    OR (
      public.has_settings_management_access()
      AND role <> 'admin'::app_role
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
      AND role <> 'admin'::app_role
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = user_roles.user_id AND p.is_super_admin IS TRUE
      )
    )
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.system_settings;
CREATE POLICY "unified_insert_policy" ON public.system_settings FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('settings', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.system_settings;
CREATE POLICY "unified_update_policy" ON public.system_settings FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('settings', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('settings', 'write'));

-- ---------------------------------------------------------------------------
-- 6. RLS sweep — sensitive modules (permission-only, no role bypass)
-- ---------------------------------------------------------------------------

-- salaries
DROP POLICY IF EXISTS "unified_select_policy" ON public.salary_month_snapshots;
CREATE POLICY "unified_select_policy" ON public.salary_month_snapshots FOR SELECT
  USING (is_active_user(auth.uid()) AND has_permission('salary', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.salary_month_snapshots;
CREATE POLICY "unified_insert_policy" ON public.salary_month_snapshots FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.salary_month_snapshots;
CREATE POLICY "unified_update_policy" ON public.salary_month_snapshots FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('salary', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.salary_month_snapshots;
CREATE POLICY "unified_delete_policy" ON public.salary_month_snapshots FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('salary', 'delete'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.salary_slip_templates;
CREATE POLICY "unified_select_policy" ON public.salary_slip_templates FOR SELECT
  USING (is_active_user(auth.uid()) AND has_permission('salary', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.salary_slip_templates;
CREATE POLICY "unified_insert_policy" ON public.salary_slip_templates FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.salary_slip_templates;
CREATE POLICY "unified_update_policy" ON public.salary_slip_templates FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('salary', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.salary_slip_templates;
CREATE POLICY "unified_delete_policy" ON public.salary_slip_templates FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('salary', 'delete'));

-- salary schemes
DROP POLICY IF EXISTS "unified_select_policy" ON public.salary_schemes;
CREATE POLICY "unified_select_policy" ON public.salary_schemes FOR SELECT
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.salary_schemes;
CREATE POLICY "unified_insert_policy" ON public.salary_schemes FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.salary_schemes;
CREATE POLICY "unified_update_policy" ON public.salary_schemes FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.salary_schemes;
CREATE POLICY "unified_delete_policy" ON public.salary_schemes FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'delete'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.salary_scheme_tiers;
CREATE POLICY "unified_insert_policy" ON public.salary_scheme_tiers FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.salary_scheme_tiers;
CREATE POLICY "unified_update_policy" ON public.salary_scheme_tiers FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.salary_scheme_tiers;
CREATE POLICY "unified_delete_policy" ON public.salary_scheme_tiers FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'delete'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.salary_tiers;
CREATE POLICY "unified_insert_policy" ON public.salary_tiers FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.salary_tiers;
CREATE POLICY "unified_update_policy" ON public.salary_tiers FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.salary_tiers;
CREATE POLICY "unified_delete_policy" ON public.salary_tiers FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'delete'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.scheme_month_snapshots;
CREATE POLICY "unified_insert_policy" ON public.scheme_month_snapshots FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.scheme_month_snapshots;
CREATE POLICY "unified_update_policy" ON public.scheme_month_snapshots FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.scheme_month_snapshots;
CREATE POLICY "unified_delete_policy" ON public.scheme_month_snapshots FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'delete'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.pricing_rules;
CREATE POLICY "unified_insert_policy" ON public.pricing_rules FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.pricing_rules;
CREATE POLICY "unified_update_policy" ON public.pricing_rules FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.pricing_rules;
CREATE POLICY "unified_delete_policy" ON public.pricing_rules FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'delete'));

-- employees (employee_roles write paths)
DROP POLICY IF EXISTS "unified_insert_policy" ON public.employee_roles;
CREATE POLICY "unified_insert_policy" ON public.employee_roles FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('employees', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.employee_roles;
CREATE POLICY "unified_update_policy" ON public.employee_roles FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('employees', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('employees', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.employee_roles;
CREATE POLICY "unified_delete_policy" ON public.employee_roles FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('employees', 'delete'));

-- orders
DROP POLICY IF EXISTS "unified_select_policy" ON public.order_import_batches;
CREATE POLICY "unified_select_policy" ON public.order_import_batches FOR SELECT
  USING (is_active_user(auth.uid()) AND has_permission('work_orders', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.order_import_batches;
CREATE POLICY "unified_insert_policy" ON public.order_import_batches FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('work_orders', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.order_import_batches;
CREATE POLICY "unified_update_policy" ON public.order_import_batches FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('work_orders', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('work_orders', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.order_import_batches;
CREATE POLICY "unified_delete_policy" ON public.order_import_batches FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('work_orders', 'delete'));

-- vehicles
DROP POLICY IF EXISTS "unified_select_policy" ON public.vehicles;
CREATE POLICY "unified_select_policy" ON public.vehicles FOR SELECT
  USING (is_active_user(auth.uid()) AND has_permission('vehicles', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.vehicles;
CREATE POLICY "unified_insert_policy" ON public.vehicles FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('vehicles', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.vehicles;
CREATE POLICY "unified_update_policy" ON public.vehicles FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('vehicles', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('vehicles', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.vehicles;
CREATE POLICY "unified_delete_policy" ON public.vehicles FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('vehicles', 'delete'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.vehicle_assignments;
CREATE POLICY "unified_select_policy" ON public.vehicle_assignments FOR SELECT
  USING (is_active_user(auth.uid()) AND has_permission('vehicle_assignment', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.vehicle_assignments;
CREATE POLICY "unified_insert_policy" ON public.vehicle_assignments FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('vehicle_assignment', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.vehicle_assignments;
CREATE POLICY "unified_update_policy" ON public.vehicle_assignments FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('vehicle_assignment', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('vehicle_assignment', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.vehicle_assignments;
CREATE POLICY "unified_delete_policy" ON public.vehicle_assignments FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('vehicle_assignment', 'delete'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.vehicle_mileage;
CREATE POLICY "unified_select_policy" ON public.vehicle_mileage FOR SELECT
  USING (is_active_user(auth.uid()) AND has_permission('fuel', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.vehicle_mileage;
CREATE POLICY "unified_insert_policy" ON public.vehicle_mileage FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('fuel', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.vehicle_mileage;
CREATE POLICY "unified_update_policy" ON public.vehicle_mileage FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('fuel', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('fuel', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.vehicle_mileage;
CREATE POLICY "unified_delete_policy" ON public.vehicle_mileage FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('fuel', 'delete'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.vehicle_mileage_daily;
CREATE POLICY "unified_insert_policy" ON public.vehicle_mileage_daily FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('fuel', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.vehicle_mileage_daily;
CREATE POLICY "unified_update_policy" ON public.vehicle_mileage_daily FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('fuel', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('fuel', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.vehicle_mileage_daily;
CREATE POLICY "unified_delete_policy" ON public.vehicle_mileage_daily FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('fuel', 'delete'));

DROP POLICY IF EXISTS vehicle_rental_assignments_write ON public.vehicle_rental_assignments;
CREATE POLICY vehicle_rental_assignments_write ON public.vehicle_rental_assignments
  FOR ALL TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('vehicles', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('vehicles', 'write'));

-- maintenance
DROP POLICY IF EXISTS "unified_insert_policy" ON public.maintenance_logs;
CREATE POLICY "unified_insert_policy" ON public.maintenance_logs FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('maintenance', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.maintenance_logs;
CREATE POLICY "unified_update_policy" ON public.maintenance_logs FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('maintenance', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('maintenance', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.maintenance_logs;
CREATE POLICY "unified_delete_policy" ON public.maintenance_logs FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('maintenance', 'delete'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.maintenance_parts;
CREATE POLICY "unified_select_policy" ON public.maintenance_parts FOR SELECT
  USING (is_active_user(auth.uid()) AND has_permission('maintenance', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.maintenance_parts;
CREATE POLICY "unified_insert_policy" ON public.maintenance_parts FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('maintenance', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.maintenance_parts;
CREATE POLICY "unified_update_policy" ON public.maintenance_parts FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('maintenance', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('maintenance', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.maintenance_parts;
CREATE POLICY "unified_delete_policy" ON public.maintenance_parts FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('maintenance', 'delete'));

DROP POLICY IF EXISTS "Active users can view maintenance invoice items" ON public.maintenance_invoice_items;
CREATE POLICY "Active users can view maintenance invoice items" ON public.maintenance_invoice_items
  FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('maintenance', 'view'));

DROP POLICY IF EXISTS "Admin operations can create maintenance invoice items" ON public.maintenance_invoice_items;
CREATE POLICY "Admin operations can create maintenance invoice items" ON public.maintenance_invoice_items
  FOR INSERT TO authenticated
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('maintenance', 'write'));

DROP POLICY IF EXISTS "Active users can view maintenance_invoices" ON public.maintenance_invoices;
CREATE POLICY "Active users can view maintenance_invoices" ON public.maintenance_invoices
  FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('maintenance', 'view'));

-- finance locked months (write paths; select fixed in 20260813140000)
DROP POLICY IF EXISTS "unified_insert_policy" ON public.locked_months;
CREATE POLICY "unified_insert_policy" ON public.locked_months FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('finance', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.locked_months;
CREATE POLICY "unified_update_policy" ON public.locked_months FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('finance', 'write'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('finance', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.locked_months;
CREATE POLICY "unified_delete_policy" ON public.locked_months FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('finance', 'delete'));

-- Retained direct role checks (documented — business rules, not module-access bypasses):
--   public.is_admin_or_hr(uid) — HR workflow helpers for employee-linked business rules
--   salary approval RPC guards — operational approval chain, not page ACL
--   telegram_notification_logs INSERT — operational notification routing
--   system_settings SELECT (true) — non-sensitive key/value readability; writes require settings permission

COMMIT;
