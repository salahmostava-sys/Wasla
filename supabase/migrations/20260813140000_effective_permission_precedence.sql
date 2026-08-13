-- Effective permission precedence (feature/user-permissions-ui)
-- 1. inactive user -> deny
-- 2. explicit user_permissions row -> authoritative TRUE/FALSE
-- 3. missing row -> role template default
-- 4. super-admin (admin role) explicit DENY -> admin template (break-glass)
-- RLS: remove has_role(finance|hr|operations|viewer) bypasses; use has_permission only.

BEGIN;

CREATE TABLE IF NOT EXISTS private.role_permission_templates (
  role public.app_role NOT NULL,
  permission_key text NOT NULL,
  can_view boolean NOT NULL DEFAULT false,
  can_edit boolean NOT NULL DEFAULT false,
  can_delete boolean NOT NULL DEFAULT false,
  can_approve boolean NOT NULL DEFAULT false,
  PRIMARY KEY (role, permission_key)
);

ALTER TABLE private.role_permission_templates ENABLE ROW LEVEL SECURITY;

INSERT INTO private.role_permission_templates (
  role, permission_key, can_view, can_edit, can_delete, can_approve
)
SELECT *
FROM (
  VALUES
    ('admin'::public.app_role, 'employees', true, true, true, false),
    ('admin', 'attendance', true, true, true, false),
    ('admin', 'orders', true, true, true, false),
    ('admin', 'ai_analytics', true, true, true, false),
    ('admin', 'salaries', true, true, true, true),
    ('admin', 'advances', true, true, true, false),
    ('admin', 'vehicles', true, true, true, false),
    ('admin', 'alerts', true, true, true, false),
    ('admin', 'settings', true, true, true, false),
    ('admin', 'apps', true, true, true, false),
    ('admin', 'violation_resolver', true, true, true, false),
    ('admin', 'vehicle_assignment', true, true, true, false),
    ('admin', 'fuel', true, true, true, false),
    ('admin', 'maintenance', true, true, true, false),
    ('admin', 'employee_tiers', true, true, true, false),
    ('admin', 'salary_schemes', true, true, true, false),
    ('admin', 'finance', true, true, true, false),
    ('admin', 'wallet', true, true, true, false),
    ('admin', 'treasury', true, true, true, false),

    ('hr'::public.app_role, 'employees', true, true, false, false),
    ('hr', 'attendance', true, true, false, false),
    ('hr', 'orders', true, false, false, false),
    ('hr', 'ai_analytics', true, false, false, false),
    ('hr', 'salaries', true, false, false, false),
    ('hr', 'advances', true, false, false, false),
    ('hr', 'vehicles', true, false, false, false),
    ('hr', 'alerts', true, true, false, false),
    ('hr', 'settings', false, false, false, false),
    ('hr', 'apps', true, false, false, false),
    ('hr', 'violation_resolver', false, false, false, false),
    ('hr', 'vehicle_assignment', true, false, false, false),
    ('hr', 'fuel', true, false, false, false),
    ('hr', 'maintenance', false, false, false, false),
    ('hr', 'employee_tiers', true, true, true, false),
    ('hr', 'salary_schemes', true, false, false, false),
    ('hr', 'finance', false, false, false, false),
    ('hr', 'wallet', false, false, false, false),
    ('hr', 'treasury', false, false, false, false),

    ('finance'::public.app_role, 'employees', true, false, false, false),
    ('finance', 'attendance', true, false, false, false),
    ('finance', 'orders', true, false, false, false),
    ('finance', 'ai_analytics', true, false, false, false),
    ('finance', 'salaries', true, true, false, true),
    ('finance', 'advances', true, true, false, false),
    ('finance', 'vehicles', false, false, false, false),
    ('finance', 'alerts', true, false, false, false),
    ('finance', 'settings', false, false, false, false),
    ('finance', 'apps', true, false, false, false),
    ('finance', 'violation_resolver', true, true, true, false),
    ('finance', 'vehicle_assignment', true, false, false, false),
    ('finance', 'fuel', true, true, true, false),
    ('finance', 'maintenance', true, false, false, false),
    ('finance', 'employee_tiers', true, false, false, false),
    ('finance', 'salary_schemes', true, true, false, false),
    ('finance', 'finance', true, true, true, false),
    ('finance', 'wallet', true, true, false, false),
    ('finance', 'treasury', true, true, true, false),

    ('operations'::public.app_role, 'employees', true, true, false, false),
    ('operations', 'attendance', false, false, false, false),
    ('operations', 'orders', true, true, false, false),
    ('operations', 'ai_analytics', true, false, false, false),
    ('operations', 'finance', false, false, false, false),
    ('operations', 'salaries', false, false, false, false),
    ('operations', 'advances', false, false, false, false),
    ('operations', 'vehicles', true, true, false, false),
    ('operations', 'alerts', true, false, false, false),
    ('operations', 'settings', false, false, false, false),
    ('operations', 'apps', true, false, false, false),
    ('operations', 'violation_resolver', false, false, false, false),
    ('operations', 'vehicle_assignment', true, false, false, false),
    ('operations', 'fuel', true, false, false, false),
    ('operations', 'maintenance', true, true, true, false),
    ('operations', 'employee_tiers', true, false, false, false),
    ('operations', 'salary_schemes', false, false, false, false),
    ('operations', 'wallet', true, false, false, false),
    ('operations', 'treasury', false, false, false, false),

    ('viewer'::public.app_role, 'employees', false, false, false, false),
    ('viewer', 'attendance', false, false, false, false),
    ('viewer', 'orders', false, false, false, false),
    ('viewer', 'ai_analytics', false, false, false, false),
    ('viewer', 'finance', false, false, false, false),
    ('viewer', 'salaries', false, false, false, false),
    ('viewer', 'advances', false, false, false, false),
    ('viewer', 'vehicles', false, false, false, false),
    ('viewer', 'alerts', true, false, false, false),
    ('viewer', 'settings', false, false, false, false),
    ('viewer', 'apps', false, false, false, false),
    ('viewer', 'violation_resolver', false, false, false, false),
    ('viewer', 'vehicle_assignment', false, false, false, false),
    ('viewer', 'fuel', false, false, false, false),
    ('viewer', 'maintenance', true, false, false, false),
    ('viewer', 'employee_tiers', false, false, false, false),
    ('viewer', 'salary_schemes', false, false, false, false),
    ('viewer', 'wallet', false, false, false, false),
    ('viewer', 'treasury', false, false, false, false)
) AS seed(role, permission_key, can_view, can_edit, can_delete, can_approve)
ON CONFLICT (role, permission_key) DO UPDATE
SET
  can_view = EXCLUDED.can_view,
  can_edit = EXCLUDED.can_edit,
  can_delete = EXCLUDED.can_delete,
  can_approve = EXCLUDED.can_approve;

CREATE OR REPLACE FUNCTION private.is_super_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  -- Placeholder: returns false until profiles.is_super_admin is introduced.
  -- See docs/permissions/SUPER_ADMIN_AUTHORIZATION.md
  SELECT false;
$$;

COMMENT ON FUNCTION private.is_super_admin(uuid) IS
  'Explicit Super Admin flag (profiles.is_super_admin) — NOT inferred from admin role. Implementation pending; see SUPER_ADMIN_AUTHORIZATION.md.';

CREATE OR REPLACE FUNCTION private.role_default_permission(
  p_user_id uuid,
  p_permission_key text,
  p_action text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_role public.app_role := 'viewer'::public.app_role;
  v_allowed boolean := false;
BEGIN
  SELECT ur.role
  INTO v_role
  FROM public.user_roles ur
  WHERE ur.user_id = p_user_id
  ORDER BY CASE ur.role
    WHEN 'admin' THEN 1
    WHEN 'finance' THEN 2
    WHEN 'hr' THEN 3
    WHEN 'operations' THEN 4
    WHEN 'viewer' THEN 5
    ELSE 99
  END
  LIMIT 1;

  v_role := COALESCE(v_role, 'viewer'::public.app_role);

  SELECT CASE
      WHEN p_action = 'view' THEN template.can_view
      WHEN p_action IN ('write', 'edit') THEN template.can_edit
      WHEN p_action = 'approve' THEN template.can_approve
      WHEN p_action = 'delete' THEN template.can_delete
      ELSE false
    END
  INTO v_allowed
  FROM private.role_permission_templates template
  WHERE template.role = v_role
    AND template.permission_key = p_permission_key
  LIMIT 1;

  RETURN COALESCE(v_allowed, false);
END;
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

COMMENT ON FUNCTION private.has_permission(text, text) IS
  'Effective permission: inactive deny; explicit user row authoritative; missing row uses role template. Super Admin bypass pending profiles.is_super_admin — see SUPER_ADMIN_AUTHORIZATION.md.';

-- ---------------------------------------------------------------------------
-- RLS: salary / finance tables — permission-only (no role bypass)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.salary_records;
CREATE POLICY "unified_select_policy" ON public.salary_records FOR SELECT
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('salary', 'view')
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.salary_records;
CREATE POLICY "unified_insert_policy" ON public.salary_records FOR INSERT
  WITH CHECK (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('salary', 'write')
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.salary_records;
CREATE POLICY "unified_update_policy" ON public.salary_records FOR UPDATE
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('salary', 'write')
  )
  WITH CHECK (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('salary', 'write')
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.salary_records;
CREATE POLICY "unified_delete_policy" ON public.salary_records FOR DELETE
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('salary', 'delete')
  );

DROP POLICY IF EXISTS "unified_select_policy" ON public.advances;
CREATE POLICY "unified_select_policy" ON public.advances FOR SELECT
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('financials', 'view')
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.advances;
CREATE POLICY "unified_insert_policy" ON public.advances FOR INSERT
  WITH CHECK (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('financials', 'write')
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.advances;
CREATE POLICY "unified_update_policy" ON public.advances FOR UPDATE
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('financials', 'write')
  )
  WITH CHECK (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('financials', 'write')
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.advances;
CREATE POLICY "unified_delete_policy" ON public.advances FOR DELETE
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('financials', 'delete')
  );

DROP POLICY IF EXISTS "unified_select_policy" ON public.advance_installments;
CREATE POLICY "unified_select_policy" ON public.advance_installments FOR SELECT
  USING (
    is_internal_user()
    AND private.advance_in_my_company(advance_id)
    AND has_permission('financials', 'view')
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.advance_installments;
CREATE POLICY "unified_insert_policy" ON public.advance_installments FOR INSERT
  WITH CHECK (
    is_internal_user()
    AND private.advance_in_my_company(advance_id)
    AND has_permission('financials', 'write')
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.advance_installments;
CREATE POLICY "unified_update_policy" ON public.advance_installments FOR UPDATE
  USING (
    is_internal_user()
    AND private.advance_in_my_company(advance_id)
    AND has_permission('financials', 'write')
  )
  WITH CHECK (
    is_internal_user()
    AND private.advance_in_my_company(advance_id)
    AND has_permission('financials', 'write')
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.advance_installments;
CREATE POLICY "unified_delete_policy" ON public.advance_installments FOR DELETE
  USING (
    is_internal_user()
    AND private.advance_in_my_company(advance_id)
    AND has_permission('financials', 'delete')
  );

DROP POLICY IF EXISTS "unified_select_policy" ON public.external_deductions;
CREATE POLICY "unified_select_policy" ON public.external_deductions FOR SELECT
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('financials', 'view')
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.external_deductions;
CREATE POLICY "unified_insert_policy" ON public.external_deductions FOR INSERT
  WITH CHECK (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('financials', 'write')
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.external_deductions;
CREATE POLICY "unified_update_policy" ON public.external_deductions FOR UPDATE
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('financials', 'write')
  )
  WITH CHECK (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('financials', 'write')
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.external_deductions;
CREATE POLICY "unified_delete_policy" ON public.external_deductions FOR DELETE
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('financials', 'delete')
  );

DROP POLICY IF EXISTS "unified_select_policy" ON public.pl_records;
CREATE POLICY "unified_select_policy" ON public.pl_records FOR SELECT
  USING (is_internal_user() AND has_permission('financials', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.pl_records;
CREATE POLICY "unified_insert_policy" ON public.pl_records FOR INSERT
  WITH CHECK (is_internal_user() AND has_permission('financials', 'write'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.pl_records;
CREATE POLICY "unified_update_policy" ON public.pl_records FOR UPDATE
  USING (is_internal_user() AND has_permission('financials', 'write'))
  WITH CHECK (is_internal_user() AND has_permission('financials', 'write'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.pl_records;
CREATE POLICY "unified_delete_policy" ON public.pl_records FOR DELETE
  USING (is_internal_user() AND has_permission('financials', 'delete'));

-- employees / apps (replace role OR branches added in prior fix migration)
DROP POLICY IF EXISTS "unified_insert_policy" ON public.employees;
CREATE POLICY "unified_insert_policy" ON public.employees FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('employees', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.employees;
CREATE POLICY "unified_update_policy" ON public.employees FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('employees', 'edit'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('employees', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.employees;
CREATE POLICY "unified_delete_policy" ON public.employees FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('employees', 'delete'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.employee_apps;
CREATE POLICY "unified_insert_policy" ON public.employee_apps FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('apps', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.employee_apps;
CREATE POLICY "unified_update_policy" ON public.employee_apps FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_permission('apps', 'edit'))
  WITH CHECK (is_active_user(auth.uid()) AND has_permission('apps', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.employee_apps;
CREATE POLICY "unified_delete_policy" ON public.employee_apps FOR DELETE
  USING (is_active_user(auth.uid()) AND has_permission('apps', 'delete'));

-- attendance / orders
DROP POLICY IF EXISTS "unified_select_policy" ON public.attendance;
CREATE POLICY "unified_select_policy" ON public.attendance FOR SELECT
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('attendance', 'view')
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.attendance;
CREATE POLICY "unified_insert_policy" ON public.attendance FOR INSERT
  WITH CHECK (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('attendance', 'write')
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.attendance;
CREATE POLICY "unified_update_policy" ON public.attendance FOR UPDATE
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('attendance', 'write')
  )
  WITH CHECK (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('attendance', 'write')
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.attendance;
CREATE POLICY "unified_delete_policy" ON public.attendance FOR DELETE
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('attendance', 'delete')
  );

DROP POLICY IF EXISTS "unified_select_policy" ON public.daily_orders;
CREATE POLICY "unified_select_policy" ON public.daily_orders FOR SELECT
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('work_orders', 'view')
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.daily_orders;
CREATE POLICY "unified_insert_policy" ON public.daily_orders FOR INSERT
  WITH CHECK (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('work_orders', 'write')
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.daily_orders;
CREATE POLICY "unified_update_policy" ON public.daily_orders FOR UPDATE
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('work_orders', 'write')
  )
  WITH CHECK (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('work_orders', 'write')
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.daily_orders;
CREATE POLICY "unified_delete_policy" ON public.daily_orders FOR DELETE
  USING (
    is_internal_user()
    AND employee_in_my_company(employee_id)
    AND has_permission('work_orders', 'delete')
  );

-- production hardening tables (replace role-only SELECT policies)
DROP POLICY IF EXISTS "unified_select_policy" ON public.locked_months;
CREATE POLICY "unified_select_policy" ON public.locked_months FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('finance', 'view'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.maintenance_logs;
CREATE POLICY "unified_select_policy" ON public.maintenance_logs FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('maintenance', 'view'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.vehicle_mileage_daily;
CREATE POLICY "unified_select_policy" ON public.vehicle_mileage_daily FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('fuel', 'view'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.salary_scheme_tiers;
CREATE POLICY "unified_select_policy" ON public.salary_scheme_tiers FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'view'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.pricing_rules;
CREATE POLICY "unified_select_policy" ON public.pricing_rules FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'view'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.salary_tiers;
CREATE POLICY "unified_select_policy" ON public.salary_tiers FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'view'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.scheme_month_snapshots;
CREATE POLICY "unified_select_policy" ON public.scheme_month_snapshots FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('salary_schemes', 'view'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.employee_roles;
CREATE POLICY "unified_select_policy" ON public.employee_roles FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('employees', 'view'));

DROP POLICY IF EXISTS "Active users can view maintenance_invoices" ON public.maintenance_invoices;
CREATE POLICY "Active users can view maintenance_invoices" ON public.maintenance_invoices FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('maintenance', 'view'));

DROP POLICY IF EXISTS "Active users can view maintenance invoice items" ON public.maintenance_invoice_items;
CREATE POLICY "Active users can view maintenance invoice items" ON public.maintenance_invoice_items FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()) AND has_permission('maintenance', 'view'));

COMMIT;
