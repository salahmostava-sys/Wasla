-- ==================================================
-- WASLA BASELINE - 006 FUNCTIONS, TRIGGERS & VIEWS
-- All functions with COMPLETE bodies from migration source of truth
-- ==================================================

-- ============================================================
-- PRIVATE SCHEMA FUNCTIONS (must be created before public wrappers)
-- ============================================================

-- Source: 20260327120000_finalize_remove_company_id_single_org.sql
CREATE OR REPLACE FUNCTION public.advance_in_my_company(_advance_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.advances AS a
    WHERE a.id = _advance_id
  );
$$;

-- Source: 20260722134829_align_alert_summary_with_page.sql
CREATE OR REPLACE FUNCTION private.alerts_summary_rpc(
  p_expiry_horizon date,
  p_urgent_horizon date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_summary jsonb;
BEGIN
  IF p_expiry_horizon IS NULL OR p_urgent_horizon IS NULL THEN
    RAISE EXCEPTION 'Alert horizons are required' USING ERRCODE = '22004';
  END IF;

  IF p_urgent_horizon > p_expiry_horizon THEN
    RAISE EXCEPTION 'Urgent horizon cannot exceed expiry horizon' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT COALESCE(public.has_permission('alerts', 'view'), false) THEN
    RAISE EXCEPTION 'Insufficient permission to view alerts' USING ERRCODE = '42501';
  END IF;

  WITH employee_alerts AS (
    SELECT
      due.prefix || employee.id::text AS source_key,
      due.due_date,
      due.due_date <= p_urgent_horizon
        AND (NOT due.is_probation OR due.due_date >= CURRENT_DATE) AS is_urgent
    FROM public.employees AS employee
    CROSS JOIN LATERAL (
      VALUES
        ('res-', employee.residency_expiry, false),
        ('prob-', employee.probation_end_date, true),
        ('hi-', employee.health_insurance_expiry, false),
        ('lic-', employee.license_expiry, false)
    ) AS due(prefix, due_date, is_probation)
    WHERE employee.status::text = 'active'
      AND COALESCE(lower(employee.sponsorship_status::text), '') <> ALL (
        ARRAY['absconded', 'expired', 'terminated', 'inactive', 'canceled', 'final_exit']
      )
      AND due.due_date IS NOT NULL
      AND due.due_date <= p_expiry_horizon
  ),
  vehicle_alerts AS (
    SELECT
      due.prefix || vehicle.id::text AS source_key,
      due.due_date,
      due.due_date <= p_urgent_horizon AS is_urgent
    FROM public.vehicles AS vehicle
    CROSS JOIN LATERAL (
      VALUES
        ('ins-', vehicle.insurance_expiry),
        ('auth-', vehicle.authorization_expiry)
    ) AS due(prefix, due_date)
    WHERE vehicle.status::text IN ('active', 'maintenance', 'rental')
      AND due.due_date IS NOT NULL
      AND due.due_date <= p_expiry_horizon
  ),
  platform_alerts AS (
    SELECT
      'pla-' || account.id::text AS source_key,
      account.iqama_expiry_date AS due_date,
      account.iqama_expiry_date <= p_urgent_horizon AS is_urgent
    FROM public.platform_accounts AS account
    WHERE account.status = 'active'
      AND account.iqama_expiry_date IS NOT NULL
      AND account.iqama_expiry_date <= p_expiry_horizon
  ),
  absconded_alerts AS (
    SELECT
      'absconded-' || employee.id::text AS source_key,
      CURRENT_DATE AS due_date,
      true AS is_urgent
    FROM public.employees AS employee
    WHERE employee.status::text = 'active'
      AND lower(employee.sponsorship_status::text) = 'absconded'
  ),
  rental_effective_dates AS (
    SELECT
      vehicle.id,
      GREATEST(CURRENT_DATE, vehicle.rental_start_date)::date AS effective_date,
      EXTRACT(DAY FROM vehicle.rental_start_date)::integer AS rental_day
    FROM public.vehicles AS vehicle
    WHERE vehicle.status::text = 'rental'
      AND vehicle.rental_start_date IS NOT NULL
  ),
  rental_current_month_due_dates AS (
    SELECT
      rental.id,
      rental.effective_date,
      rental.rental_day,
      (
        date_trunc('month', rental.effective_date)::date
        + LEAST(
          rental.rental_day,
          EXTRACT(DAY FROM (
            date_trunc('month', rental.effective_date) + INTERVAL '1 month - 1 day'
          ))::integer
        ) - 1
      )::date AS current_month_due_date
    FROM rental_effective_dates AS rental
  ),
  rental_alerts AS (
    SELECT
      'rental-' || rental.id::text AS source_key,
      due.next_due_date AS due_date,
      due.next_due_date <= CURRENT_DATE + 1 AS is_urgent
    FROM rental_current_month_due_dates AS rental
    CROSS JOIN LATERAL (
      SELECT CASE
        WHEN rental.current_month_due_date >= rental.effective_date
          THEN rental.current_month_due_date
        ELSE (
          (date_trunc('month', rental.effective_date) + INTERVAL '1 month')::date
          + LEAST(
            rental.rental_day,
            EXTRACT(DAY FROM (
              date_trunc('month', rental.effective_date) + INTERVAL '2 months - 1 day'
            ))::integer
          ) - 1
        )::date
      END AS next_due_date
    ) AS due
    WHERE due.next_due_date <= CURRENT_DATE + 5
  ),
  generated_alerts AS (
    SELECT * FROM employee_alerts
    UNION ALL
    SELECT * FROM vehicle_alerts
    UNION ALL
    SELECT * FROM platform_alerts
    UNION ALL
    SELECT * FROM absconded_alerts
    UNION ALL
    SELECT * FROM rental_alerts
  ),
  active_generated_alerts AS (
    SELECT generated.*
    FROM generated_alerts AS generated
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.alerts AS persisted
      WHERE persisted.source_key = generated.source_key
        AND (
          persisted.due_date IS NULL
          OR persisted.due_date = generated.due_date
          OR (
            persisted.status = 'snoozed'
            AND persisted.snoozed_until = persisted.due_date
          )
        )
        AND (
          persisted.is_resolved IS TRUE
          OR persisted.status = 'resolved'
        )
    )
  ),
  unique_persisted_alerts AS (
    SELECT
      COALESCE(persisted.source_key, persisted.id::text) AS source_key,
      COALESCE(persisted.due_date, CURRENT_DATE) AS due_date,
      COALESCE(persisted.due_date, CURRENT_DATE) <= p_urgent_horizon AS is_urgent
    FROM public.alerts AS persisted
    WHERE COALESCE(persisted.is_resolved, false) IS FALSE
      AND COALESCE(persisted.status, 'open') <> 'resolved'
      AND NOT EXISTS (
        SELECT 1
        FROM generated_alerts AS generated
        WHERE generated.source_key = persisted.source_key
          AND (
            persisted.due_date IS NULL
            OR persisted.due_date = generated.due_date
            OR (
              persisted.status = 'snoozed'
              AND persisted.snoozed_until = persisted.due_date
            )
          )
      )
  ),
  active_alerts AS (
    SELECT source_key, due_date, is_urgent FROM active_generated_alerts
    UNION ALL
    SELECT source_key, due_date, is_urgent FROM unique_persisted_alerts
  )
  SELECT jsonb_build_object(
    'unresolved_count', COUNT(*)::integer,
    'urgent_count', COUNT(*) FILTER (WHERE is_urgent)::integer
  )
  INTO v_summary
  FROM active_alerts;

  RETURN v_summary;
END;
$$;

-- Source: 20260726000000_salary_approval_endpoint.sql
CREATE OR REPLACE FUNCTION private.approve_salary_records(p_records jsonb)
RETURNS TABLE (
  employee_id uuid,
  id uuid,
  version integer
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_record record;
BEGIN
  IF v_actor IS NULL
    OR NOT private.has_permission('salary', 'approve')
  THEN
    RAISE EXCEPTION 'Salary approval permission is required'
      USING ERRCODE = '42501';
  END IF;

  IF p_records IS NULL
    OR jsonb_typeof(p_records) <> 'array'
    OR jsonb_array_length(p_records) NOT BETWEEN 1 AND 500
  THEN
    RAISE EXCEPTION 'Approval payload must contain between 1 and 500 salary records'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_records) AS input(
      employee_id uuid,
      month_year text,
      base_salary numeric,
      allowances numeric,
      attendance_deduction numeric,
      advance_deduction numeric,
      external_deduction numeric,
      manual_deduction numeric,
      net_salary numeric,
      payment_method text,
      sheet_snapshot jsonb,
      expected_version integer
    )
    GROUP BY input.employee_id, input.month_year
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Approval payload contains duplicate employee months'
      USING ERRCODE = '22023';
  END IF;

  FOR v_record IN
    SELECT *
    FROM jsonb_to_recordset(p_records) AS input(
      employee_id uuid,
      month_year text,
      base_salary numeric,
      allowances numeric,
      attendance_deduction numeric,
      advance_deduction numeric,
      external_deduction numeric,
      manual_deduction numeric,
      net_salary numeric,
      payment_method text,
      sheet_snapshot jsonb,
      expected_version integer
    )
  LOOP
    IF v_record.employee_id IS NULL
      OR v_record.month_year !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
      OR v_record.base_salary IS NULL OR v_record.base_salary < 0
      OR v_record.allowances IS NULL OR v_record.allowances < 0
      OR v_record.attendance_deduction IS NULL OR v_record.attendance_deduction < 0
      OR v_record.advance_deduction IS NULL OR v_record.advance_deduction < 0
      OR v_record.external_deduction IS NULL OR v_record.external_deduction < 0
      OR v_record.manual_deduction IS NULL OR v_record.manual_deduction < 0
      OR v_record.net_salary IS NULL OR v_record.net_salary < 0
      OR v_record.payment_method NOT IN ('bank', 'cash')
      OR v_record.sheet_snapshot IS NULL
      OR jsonb_typeof(v_record.sheet_snapshot) <> 'object'
      OR (v_record.expected_version IS NOT NULL AND v_record.expected_version < 1)
    THEN
      RAISE EXCEPTION 'Approval payload contains an invalid salary record'
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  -- Lock matching rows in a stable order before checking every version. If any
  -- record conflicts, the function raises before the first write.
  PERFORM salary.id
  FROM public.salary_records AS salary
  JOIN jsonb_to_recordset(p_records) AS input(
    employee_id uuid,
    month_year text,
    expected_version integer
  )
    ON input.employee_id = salary.employee_id
   AND input.month_year = salary.month_year
  ORDER BY salary.employee_id, salary.month_year
  FOR UPDATE OF salary;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_records) AS input(
      employee_id uuid,
      month_year text,
      expected_version integer
    )
    LEFT JOIN public.salary_records AS salary
      ON salary.employee_id = input.employee_id
     AND salary.month_year = input.month_year
    WHERE salary.is_approved
      OR (input.expected_version IS NULL AND salary.id IS NOT NULL)
      OR (
        input.expected_version IS NOT NULL
        AND (
          salary.id IS NULL
          OR salary.version IS DISTINCT FROM input.expected_version
        )
      )
  ) THEN
    RAISE EXCEPTION 'A salary record changed before approval; reload and try again'
      USING ERRCODE = '40001';
  END IF;

  PERFORM set_config('wasla.salary_approval_actor', v_actor::text, true);

  BEGIN
    UPDATE public.salary_records AS salary
    SET base_salary = input.base_salary,
        allowances = input.allowances,
        attendance_deduction = input.attendance_deduction,
        advance_deduction = input.advance_deduction,
        external_deduction = input.external_deduction,
        manual_deduction = input.manual_deduction,
        net_salary = input.net_salary,
        is_approved = true,
        approved_by = v_actor,
        approved_at = clock_timestamp(),
        payment_method = input.payment_method,
        sheet_snapshot = input.sheet_snapshot,
        updated_by = v_actor
    FROM jsonb_to_recordset(p_records) AS input(
      employee_id uuid,
      month_year text,
      base_salary numeric,
      allowances numeric,
      attendance_deduction numeric,
      advance_deduction numeric,
      external_deduction numeric,
      manual_deduction numeric,
      net_salary numeric,
      payment_method text,
      sheet_snapshot jsonb,
      expected_version integer
    )
    WHERE input.expected_version IS NOT NULL
      AND salary.employee_id = input.employee_id
      AND salary.month_year = input.month_year
      AND salary.version = input.expected_version;

    INSERT INTO public.salary_records (
      employee_id,
      month_year,
      base_salary,
      allowances,
      attendance_deduction,
      advance_deduction,
      external_deduction,
      manual_deduction,
      net_salary,
      is_approved,
      approved_by,
      approved_at,
      payment_method,
      sheet_snapshot,
      created_by,
      updated_by
    )
    SELECT
      input.employee_id,
      input.month_year,
      input.base_salary,
      input.allowances,
      input.attendance_deduction,
      input.advance_deduction,
      input.external_deduction,
      input.manual_deduction,
      input.net_salary,
      true,
      v_actor,
      clock_timestamp(),
      input.payment_method,
      input.sheet_snapshot,
      v_actor,
      v_actor
    FROM jsonb_to_recordset(p_records) AS input(
      employee_id uuid,
      month_year text,
      base_salary numeric,
      allowances numeric,
      attendance_deduction numeric,
      advance_deduction numeric,
      external_deduction numeric,
      manual_deduction numeric,
      net_salary numeric,
      payment_method text,
      sheet_snapshot jsonb,
      expected_version integer
    )
    WHERE input.expected_version IS NULL
    ORDER BY input.employee_id, input.month_year;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'A salary record changed before approval; reload and try again'
        USING ERRCODE = '40001';
  END;

  RETURN QUERY
  SELECT salary.employee_id, salary.id, salary.version
  FROM public.salary_records AS salary
  JOIN jsonb_to_recordset(p_records) AS input(
    employee_id uuid,
    month_year text
  )
    ON input.employee_id = salary.employee_id
   AND input.month_year = salary.month_year
  ORDER BY salary.employee_id, salary.month_year;
END;
$$;

-- ============================================================
-- PRIVATE SCHEMA FUNCTION IMPLEMENTATIONS (pre-wrapper)
-- Baseline extraction repair: missing bodies + schema migration
-- Source: migrations through 20260726000000 (pre-harden state)
-- ============================================================

REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql
-- The exposed wrapper is deliberately SECURITY INVOKER; the private
-- implementation performs the permission check under its hardened context.
CREATE OR REPLACE FUNCTION public.alerts_summary_rpc(
  p_expiry_horizon date,
  p_urgent_horizon date
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.alerts_summary_rpc(p_expiry_horizon, p_urgent_horizon);
$$;

-- Source: 20260309003821_2560e7e2-5dd9-4024-9c64-6b5e17cad969.sql
CREATE OR REPLACE FUNCTION public.is_active_user(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
  SELECT COALESCE(
    (SELECT is_active FROM public.profiles WHERE id = _user_id LIMIT 1),
    false
  )
$$;

-- Source: 20260226083236_a06ac86d-f40a-4105-8231-3099763861e3.sql
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

-- Source: 20260716000000_harden_active_users_and_file_access.sql
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
  SELECT ur.role
  FROM public.user_roles ur
  WHERE ur.user_id = auth.uid()
    AND public.is_active_user(auth.uid())
  ORDER BY CASE ur.role
    WHEN 'admin'      THEN 1
    WHEN 'finance'    THEN 2
    WHEN 'hr'         THEN 3
    WHEN 'operations' THEN 4
    WHEN 'viewer'     THEN 5
    ELSE 99
  END
  LIMIT 1;
$$;

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
CREATE OR REPLACE FUNCTION public.is_internal_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND COALESCE(p.is_active, true) IS TRUE
    )
    AND EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
    );
$$;

-- Source: 20260712000000_user_permissions_source_of_truth.sql
CREATE OR REPLACE FUNCTION public._permission_resource_key(p_resource text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public
AS $$
  SELECT CASE p_resource
    WHEN 'work_orders' THEN 'orders'
    WHEN 'daily_orders' THEN 'orders'
    WHEN 'salary' THEN 'salaries'
    WHEN 'financials' THEN 'finance'
    WHEN 'roles' THEN 'settings'
    WHEN 'audit' THEN 'settings'
    WHEN 'employee_apps' THEN 'apps'
    ELSE p_resource
  END;
$$;

CREATE OR REPLACE FUNCTION public.has_permission(p_resource text, p_action text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed boolean := false;
  v_permission_key text := public._permission_resource_key(p_resource);
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_user(auth.uid()) THEN
    RETURN false;
  END IF;

  SELECT CASE
      WHEN p_action = 'view' THEN up.can_view
      WHEN p_action IN ('write', 'edit') THEN up.can_edit
      WHEN p_action = 'approve' THEN up.can_approve
      WHEN p_action = 'delete' THEN up.can_delete
      ELSE false
    END
  INTO v_allowed
  FROM public.user_permissions up
  WHERE up.user_id = auth.uid()
    AND up.permission_key = v_permission_key
  LIMIT 1;

  RETURN COALESCE(v_allowed, false);
END;
$$;

-- Source: 20260710010000_allow_settings_delegate_permission_management.sql
CREATE OR REPLACE FUNCTION public.has_settings_management_access()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
  SELECT
    has_role(auth.uid(), 'admin'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key = 'settings'
        AND up.can_edit = true
    );
$$;

-- Source: 20260510010000_fix_security_warnings.sql
CREATE OR REPLACE FUNCTION public.is_admin_or_hr(uid uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
BEGIN
  RETURN (
    public.has_role(uid, 'admin'::public.app_role)
    OR public.has_role(uid, 'hr'::public.app_role)
  );
END;
$$;

-- Source: 20260327120000_finalize_remove_company_id_single_org.sql
CREATE OR REPLACE FUNCTION public.employee_in_my_company(_employee_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.employees AS e
    WHERE e.id = _employee_id
  );
$$;

-- Source: 20260402010000_assign_platform_account_rpc.sql
CREATE OR REPLACE FUNCTION public.assign_platform_account(
  p_account_id uuid,
  p_employee_id uuid,
  p_start_date date,
  p_notes text DEFAULT NULL,
  p_created_by uuid DEFAULT NULL
)
RETURNS public.account_assignments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
DECLARE
  v_assignment public.account_assignments;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.is_active_user(auth.uid())
     OR NOT (
       public.has_role(auth.uid(), 'admin')
       OR public.has_role(auth.uid(), 'hr')
     ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF p_account_id IS NULL THEN
    RAISE EXCEPTION 'account_id is required';
  END IF;

  IF p_employee_id IS NULL THEN
    RAISE EXCEPTION 'employee_id is required';
  END IF;

  IF p_start_date IS NULL THEN
    RAISE EXCEPTION 'start_date is required';
  END IF;

  PERFORM 1
  FROM public.platform_accounts
  WHERE id = p_account_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'platform account not found';
  END IF;

  PERFORM 1
  FROM public.employees
  WHERE id = p_employee_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'employee not found';
  END IF;

  UPDATE public.account_assignments
  SET end_date = CURRENT_DATE
  WHERE account_id = p_account_id
    AND end_date IS NULL;

  INSERT INTO public.account_assignments (
    account_id,
    employee_id,
    start_date,
    end_date,
    month_year,
    notes,
    created_by
  )
  VALUES (
    p_account_id,
    p_employee_id,
    p_start_date,
    NULL,
    to_char(p_start_date, 'YYYY-MM'),
    NULLIF(btrim(COALESCE(p_notes, '')), ''),
    COALESCE(p_created_by, auth.uid())
  )
  RETURNING * INTO v_assignment;

  UPDATE public.platform_accounts
  SET employee_id = p_employee_id
  WHERE id = p_account_id;

  RETURN v_assignment;
END;
$$;

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql
ALTER FUNCTION public.advance_in_my_company(uuid) SET SCHEMA private;
ALTER FUNCTION public.employee_in_my_company(uuid) SET SCHEMA private;
ALTER FUNCTION public.get_my_role() SET SCHEMA private;
ALTER FUNCTION public.has_permission(text, text) SET SCHEMA private;
ALTER FUNCTION public.has_role(uuid, public.app_role) SET SCHEMA private;
ALTER FUNCTION public.has_settings_management_access() SET SCHEMA private;
ALTER FUNCTION public.is_active_user(uuid) SET SCHEMA private;
ALTER FUNCTION public.is_admin_or_hr(uuid) SET SCHEMA private;
ALTER FUNCTION public.is_internal_user() SET SCHEMA private;
ALTER FUNCTION public.assign_platform_account(uuid, uuid, date, text, uuid) SET SCHEMA private;

-- Source: 20260726000000_salary_approval_endpoint.sql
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
  v_allowed boolean := false;
  v_permission_key text := public._permission_resource_key(p_resource);
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_active_user(auth.uid()) THEN
    RETURN false;
  END IF;

  SELECT CASE
      WHEN p_action = 'view' THEN permission.can_view
      WHEN p_action IN ('write', 'edit') THEN permission.can_edit
      WHEN p_action = 'approve' THEN permission.can_approve
      WHEN p_action = 'delete' THEN permission.can_delete
      ELSE false
    END
  INTO v_allowed
  FROM public.user_permissions AS permission
  WHERE permission.user_id = auth.uid()
    AND permission.permission_key = v_permission_key
  LIMIT 1;

  RETURN COALESCE(v_allowed, false);
END;
$$;

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql
CREATE FUNCTION public.assign_platform_account(
  p_account_id uuid,
  p_employee_id uuid,
  p_start_date date,
  p_notes text DEFAULT NULL,
  p_created_by uuid DEFAULT NULL
)
RETURNS public.account_assignments
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.assign_platform_account(
    p_account_id,
    p_employee_id,
    p_start_date,
    p_notes,
    auth.uid()
  );
$$;

-- Source: 20260725230000_harden_financial_inputs_rls.sql
CREATE OR REPLACE FUNCTION public.get_company_branding()
RETURNS TABLE (
  name text,
  name_en text,
  mol_establishment_number text,
  cr_number text,
  tax_number text,
  address text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = '' /* NOSONAR */
AS $$
  SELECT
    trade_register.name,
    trade_register.name_en,
    trade_register.mol_establishment_number,
    trade_register.cr_number,
    trade_register.tax_number,
    trade_register.address
  FROM public.trade_registers AS trade_register
  WHERE private.is_active_user(auth.uid())
  ORDER BY trade_register.created_at
  LIMIT 1;
$$;

ALTER FUNCTION public.get_company_branding() SET SCHEMA private;

-- Source: 20260726001000_fix_supabase_linter_findings.sql
CREATE FUNCTION public.get_company_branding()
RETURNS TABLE (
  name text,
  name_en text,
  mol_establishment_number text,
  cr_number text,
  tax_number text,
  address text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT *
  FROM private.get_company_branding();
$$;

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql
CREATE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.get_my_role();
$$;

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql
CREATE FUNCTION public.has_permission(p_resource text, p_action text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.has_permission(p_resource, p_action);
$$;

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql
CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT CASE
    WHEN auth.role() = 'service_role' OR _user_id = auth.uid()
      THEN private.has_role(_user_id, _role)
    ELSE false
  END;
$$;

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql
CREATE FUNCTION public.has_settings_management_access()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.has_settings_management_access();
$$;

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql
CREATE FUNCTION public.is_active_user(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT CASE
    WHEN auth.role() = 'service_role' OR _user_id = auth.uid()
      THEN private.is_active_user(_user_id)
    ELSE false
  END;
$$;

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql
CREATE FUNCTION public.is_admin_or_hr(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT CASE
    WHEN auth.role() = 'service_role' OR uid = auth.uid()
      THEN private.is_admin_or_hr(uid)
    ELSE false
  END;
$$;

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql
CREATE FUNCTION public.is_internal_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.is_internal_user();
$$;

-- Source: 20260721000001_fix_dashboard_rpc_active_column.sql
CREATE OR REPLACE FUNCTION private.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_effective_end DATE;
  v_prev_month TEXT;
  v_week_start DATE;
  v_prev_week_end DATE;
  v_prev_week_start DATE;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), _const_role_admin())
      OR public.has_role(auth.uid(), _const_role_hr())
      OR public.has_role(auth.uid(), _const_role_finance())
      OR public.has_role(auth.uid(), _const_role_operations())
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  v_start := to_date(p_month_year || '-01', 'YYYY-MM-DD');
  v_end := (v_start + INTERVAL '1 month - 1 day')::DATE;
  v_effective_end := LEAST(COALESCE(p_today, CURRENT_DATE), v_end);
  v_prev_month := to_char((v_start - INTERVAL '1 month')::DATE, 'YYYY-MM');
  v_week_start := (v_effective_end - INTERVAL '6 day')::DATE;
  v_prev_week_end := (v_week_start - INTERVAL '1 day')::DATE;
  v_prev_week_start := (v_prev_week_end - INTERVAL '6 day')::DATE;

  RETURN (
    WITH current_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = p_month_year
    ),
    prev_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = v_prev_month
    ),
    current_ranked AS (
      SELECT
        cm.employee_id,
        cm.employee_name,
        cm.city,
        cm.month_year,
        cm.total_orders,
        cm.active_days,
        cm.avg_orders_per_day,
        cm.consistency_days,
        cm.consistency_ratio,
        cm.best_day_orders,
        cm.last_active_date,
        cm.monthly_target_orders,
        cm.daily_target_orders,
        cm.target_achievement_pct,
        ROW_NUMBER() OVER (
          ORDER BY cm.total_orders DESC, cm.avg_orders_per_day DESC, cm.employee_name
        ) AS rank_position,
        COALESCE(pm.total_orders, 0) AS prev_total_orders,
        COALESCE(pm.active_days, 0) AS prev_active_days,
        COALESCE(pm.avg_orders_per_day, 0) AS prev_avg_orders_per_day,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 THEN
            ROUND(((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) * 100, 2)
          WHEN cm.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) >= 0.05 THEN 'up'
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) <= -0.05 THEN 'down'
          ELSE 'stable'
        END AS trend_code
      FROM current_month AS cm
      LEFT JOIN prev_month AS pm
        ON pm.employee_id = cm.employee_id
    ),
    leaderboard_date AS MATERIALIZED (
      SELECT MAX(date) AS date
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
        AND total_orders > 0
    ),
    current_day_ranked AS (
      SELECT
        d.employee_id,
        d.employee_name,
        d.total_orders,
        ROW_NUMBER() OVER (ORDER BY d.total_orders DESC, d.employee_name) AS top_rank,
        ROW_NUMBER() OVER (ORDER BY d.total_orders ASC, d.employee_name) AS low_rank
      FROM public.v_rider_daily_performance AS d
      JOIN leaderboard_date AS ld
        ON ld.date = d.date
    ),
    app_meta AS (
      SELECT
        a.id,
        a.name,
        COALESCE(a.brand_color, '#2563eb') AS brand_color,
        COALESCE(a.text_color, '#ffffff') AS text_color /* NOSONAR */
      FROM public.apps AS a
      WHERE a.is_active IS TRUE
    ),
    orders_by_app AS (
      SELECT
        p.app_id,
        MAX(p.app_name) AS app_name,
        MAX(p.brand_color) AS brand_color,
        COALESCE(MAX(am.text_color), '#ffffff') AS text_color, /* NOSONAR */
        SUM(p.total_orders)::INTEGER AS total_orders,
        COUNT(DISTINCT p.employee_id)::INTEGER AS rider_count
      FROM public.v_rider_daily_platform_orders AS p
      LEFT JOIN app_meta AS am
        ON am.id = p.app_id
      WHERE p.date BETWEEN v_start AND v_effective_end
      GROUP BY p.app_id
    ),
    prev_orders_by_app AS (
      SELECT
        p.app_id,
        SUM(p.total_orders)::INTEGER AS total_orders
      FROM public.v_rider_daily_platform_orders AS p
      WHERE p.date BETWEEN (v_start - INTERVAL '1 month')::DATE AND (v_start - INTERVAL '1 day')::DATE
      GROUP BY p.app_id
    ),
    app_targets AS (
      SELECT app_id, COALESCE(target_orders, 0)::INTEGER AS target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    app_comparison AS (
      SELECT
        oba.app_id,
        oba.app_name,
        oba.brand_color,
        oba.text_color,
        oba.total_orders,
        oba.rider_count,
        COALESCE(at.target_orders, 0) AS target_orders,
        COALESCE(po.total_orders, 0) AS previous_orders,
        CASE
          WHEN COALESCE(po.total_orders, 0) > 0 THEN
            ROUND(((oba.total_orders - po.total_orders)::NUMERIC / po.total_orders::NUMERIC) * 100, 2)
          WHEN oba.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(at.target_orders, 0) > 0 THEN
            ROUND((oba.total_orders::NUMERIC / at.target_orders::NUMERIC) * 100, 2)
          ELSE 0
        END AS target_achievement_pct
      FROM orders_by_app AS oba
      LEFT JOIN prev_orders_by_app AS po
        ON po.app_id = oba.app_id
      LEFT JOIN app_targets AS at
        ON at.app_id = oba.app_id
    ),
    orders_by_city AS (
      SELECT
        COALESCE(city, 'unknown') AS city,
        SUM(total_orders)::INTEGER AS orders
      FROM current_month
      GROUP BY city
    ),
    team_avg AS (
      SELECT
        ROUND(AVG(total_orders)::NUMERIC, 2) AS avg_total_orders
      FROM current_month
    ),
    performance_distribution AS (
      SELECT
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS excellent,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 1.0
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS good,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 0.8
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 1.0
        )::INTEGER AS average,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 0.8
        )::INTEGER AS weak
      FROM current_ranked AS cr
      CROSS JOIN team_avg AS ta
    ),
    month_comparison AS (
      SELECT
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM current_month), 0) AS current_orders,
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM prev_month), 0) AS previous_orders,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM current_month), 0) AS current_active_days,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM prev_month), 0) AS previous_active_days
    ),
    week_comparison AS (
      SELECT
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_week_start AND v_effective_end
        ), 0) AS current_orders,
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_prev_week_start AND v_prev_week_end
        ), 0) AS previous_orders
    ),
    daily_trend AS (
      SELECT
        date::TEXT AS date,
        SUM(total_orders)::INTEGER AS orders
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
      GROUP BY date
      ORDER BY date
    ),
    monthly_trend AS (
      SELECT
        ms.month_year,
        COALESCE(SUM(mp.total_orders), 0)::INTEGER AS total_orders,
        COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0)::INTEGER AS active_riders,
        ROUND(
          COALESCE(SUM(mp.total_orders), 0)::NUMERIC
          / NULLIF(COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0), 0),
          2
        ) AS avg_orders_per_rider
      FROM (
        SELECT to_char((v_start - (gs * INTERVAL '1 month'))::DATE, 'YYYY-MM') AS month_year
        FROM generate_series(5, 0, -1) AS gs
      ) AS ms
      LEFT JOIN public.v_rider_monthly_performance AS mp
        ON mp.month_year = ms.month_year
      GROUP BY ms.month_year
      ORDER BY ms.month_year
    ),
    alerts_source AS (
      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'declining'::TEXT AS alert_type,
        'high'::TEXT AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.prev_total_orders >= 50
        AND cr.growth_pct <= -20

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'inactive_recently'::TEXT AS alert_type,
        'high'::TEXT AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.total_orders > 0
        AND cr.last_active_date IS NOT NULL
        AND cr.last_active_date <= (v_effective_end - INTERVAL '3 day')::DATE

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'below_target'::TEXT AS alert_type,
        'medium'::TEXT AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.monthly_target_orders > 0
        AND cr.target_achievement_pct < 70

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'low_consistency'::TEXT AS alert_type,
        'medium'::TEXT AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.active_days >= 8
        AND cr.consistency_ratio < 0.5
    )
    SELECT jsonb_build_object(
      'summary', jsonb_build_object(
        'totalRiders', (SELECT COUNT(*) FROM current_month),
        'activeRiders', (SELECT COUNT(*) FILTER (WHERE total_orders > 0) FROM current_month),
        'totalEmployees', (SELECT COUNT(*) FROM public.employees WHERE status = 'active'),
        'totalOrders', (SELECT COALESCE(SUM(total_orders), 0)::INTEGER FROM current_month),
        'avgOrdersPerRider', (SELECT COALESCE(ROUND(AVG(total_orders)::NUMERIC, 2), 0) FROM current_month WHERE total_orders > 0),
        'monthYear', p_month_year,
        'today', p_today,
        'effectiveEndDate', v_effective_end
      ),
      'targets', (
        SELECT jsonb_build_object(
          'totalTargetOrders', COALESCE(SUM(target_orders), 0)::INTEGER,
          'targetAchievementPct',
            CASE
              WHEN COALESCE(SUM(target_orders), 0) > 0 THEN
                ROUND((
                  COALESCE((SELECT SUM(total_orders)::INTEGER FROM current_month), 0)::NUMERIC
                  / COALESCE(SUM(target_orders), 0)::NUMERIC
                ) * 100, 2)
              ELSE 0
            END
        )
        FROM public.app_targets
        WHERE month_year = p_month_year
      ),
      'performanceDistribution', (SELECT row_to_json(pd) FROM performance_distribution pd),
      'monthComparison', (SELECT row_to_json(mc) FROM month_comparison mc),
      'weekComparison', (SELECT row_to_json(wc) FROM week_comparison wc),
      'riderLeaderboard', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'employeeId', cr.employee_id,
            'employeeName', cr.employee_name,
            'city', cr.city,
            'totalOrders', cr.total_orders,
            'activeDays', cr.active_days,
            'avgOrdersPerDay', cr.avg_orders_per_day,
            'consistencyDays', cr.consistency_days,
            'consistencyRatio', cr.consistency_ratio,
            'bestDayOrders', cr.best_day_orders,
            'lastActiveDate', cr.last_active_date,
            'monthlyTargetOrders', cr.monthly_target_orders,
            'dailyTargetOrders', cr.daily_target_orders,
            'targetAchievementPct', cr.target_achievement_pct,
            'rankPosition', cr.rank_position,
            'prevTotalOrders', cr.prev_total_orders,
            'prevActiveDays', cr.prev_active_days,
            'prevAvgOrdersPerDay', cr.prev_avg_orders_per_day,
            'growthPct', cr.growth_pct,
            'trendCode', cr.trend_code
          )
        )
        FROM current_ranked cr
      ), '[]'::jsonb),
      'topRiderToday', (
        SELECT jsonb_build_object(
          'employeeId', cdr.employee_id,
          'employeeName', cdr.employee_name,
          'totalOrders', cdr.total_orders
        )
        FROM current_day_ranked cdr
        WHERE top_rank = 1
        LIMIT 1
      ),
      'lowestRiderToday', (
        SELECT jsonb_build_object(
          'employeeId', cdr.employee_id,
          'employeeName', cdr.employee_name,
          'totalOrders', cdr.total_orders
        )
        FROM current_day_ranked cdr
        WHERE low_rank = 1
        LIMIT 1
      ),
      'ordersByApp', COALESCE((
        SELECT jsonb_agg(row_to_json(oba))
        FROM app_comparison oba
      ), '[]'::jsonb),
      'ordersByCity', COALESCE((
        SELECT jsonb_agg(row_to_json(obc))
        FROM orders_by_city obc
      ), '[]'::jsonb),
      'dailyTrend', COALESCE((
        SELECT jsonb_agg(row_to_json(dt))
        FROM daily_trend dt
      ), '[]'::jsonb),
      'monthlyTrend', COALESCE((
        SELECT jsonb_agg(row_to_json(mt))
        FROM monthly_trend mt
      ), '[]'::jsonb),
      'alerts', COALESCE((
        SELECT jsonb_agg(row_to_json(a))
        FROM (
          SELECT * FROM alerts_source
          ORDER BY severity_rank ASC, total_orders DESC
        ) a
      ), '[]'::jsonb)
    )
  );
END;
$$;

-- Source: 20260714000000_system_integration_performance.sql
CREATE OR REPLACE FUNCTION public.replace_daily_orders_month_rpc(
  p_month_year TEXT,
  p_rows JSONB DEFAULT '[]'::jsonb,
  p_source_type TEXT DEFAULT 'manual',
  p_file_name TEXT DEFAULT NULL,
  p_target_app_id UUID DEFAULT NULL
)
RETURNS TABLE (
  batch_id UUID,
  saved_rows INTEGER,
  failed_rows INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_batch_id UUID;
  v_total_rows INTEGER := COALESCE(jsonb_array_length(COALESCE(p_rows, '[]'::jsonb)), 0);
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_role(auth.uid(), 'operations'::public.app_role)
      OR public.has_role(auth.uid(), 'hr'::public.app_role)
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  IF p_source_type NOT IN ('manual', 'excel', 'api') THEN
    RAISE EXCEPTION 'Invalid source_type';
  END IF;

  v_start := to_date(p_month_year || '-01', 'YYYY-MM-DD');
  v_end := (v_start + INTERVAL '1 month - 1 day')::DATE;

  INSERT INTO public.order_import_batches (
    month_year,
    source_type,
    file_name,
    target_app_id,
    status,
    total_rows,
    started_by,
    meta
  )
  VALUES (
    p_month_year,
    p_source_type,
    NULLIF(BTRIM(p_file_name), ''),
    p_target_app_id,
    'pending',
    v_total_rows,
    auth.uid(),
    jsonb_build_object(
      'replace_mode', 'month',
      'input_rows', v_total_rows
    )
  )
  RETURNING id INTO v_batch_id;

  IF v_total_rows > 0 THEN
    IF EXISTS (
      SELECT 1
      FROM jsonb_to_recordset(COALESCE(p_rows, '[]'::jsonb)) AS x(
        employee_id TEXT,
        app_id TEXT,
        date TEXT,
        orders_count INTEGER
      )
      WHERE x.date::DATE < v_start
         OR x.date::DATE > v_end
         OR x.orders_count <= 0
    ) THEN
      RAISE EXCEPTION 'Input rows must belong to the target month and have positive orders_count';
    END IF;
  END IF;

  DELETE
  FROM public.daily_orders
  WHERE date BETWEEN v_start AND v_end;

  IF v_total_rows > 0 THEN
    INSERT INTO public.daily_orders (
      employee_id,
      app_id,
      date,
      orders_count,
      status,
      source,
      created_by,
      import_batch_id
    )
    SELECT
      x.employee_id::UUID,
      x.app_id::UUID,
      x.date::DATE,
      x.orders_count,
      'confirmed',
      CASE
        WHEN p_source_type = 'excel' THEN 'excel_import'
        ELSE p_source_type
      END,
      auth.uid(),
      v_batch_id
    FROM jsonb_to_recordset(COALESCE(p_rows, '[]'::jsonb)) AS x(
      employee_id TEXT,
      app_id TEXT,
      date TEXT,
      orders_count INTEGER
    )
    ON CONFLICT (employee_id, date, app_id)
    DO UPDATE SET
      orders_count = EXCLUDED.orders_count,
      status = 'confirmed',
      source = EXCLUDED.source,
      import_batch_id = EXCLUDED.import_batch_id,
      updated_at = now();
  END IF;

  UPDATE public.order_import_batches
  SET
    status = 'completed',
    imported_rows = v_total_rows,
    skipped_rows = 0,
    error_count = 0,
    error_summary = '[]'::jsonb,
    completed_at = now(),
    updated_at = now()
  WHERE id = v_batch_id;

  batch_id := v_batch_id;
  saved_rows := v_total_rows;
  failed_rows := 0;
  RETURN NEXT;

EXCEPTION WHEN OTHERS THEN
  IF v_batch_id IS NOT NULL THEN
    UPDATE public.order_import_batches
    SET
      status = 'failed',
      imported_rows = 0,
      skipped_rows = 0,
      error_count = 1,
      error_summary = jsonb_build_array(SQLERRM),
      completed_at = now(),
      updated_at = now()
    WHERE id = v_batch_id;
  END IF;
  RAISE;
END;
$$;

ALTER FUNCTION public.replace_daily_orders_month_rpc(text, jsonb, text, text, uuid) SET SCHEMA private;

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql
CREATE FUNCTION public.replace_daily_orders_month_rpc(
  p_month_year text,
  p_rows jsonb DEFAULT '[]'::jsonb,
  p_source_type text DEFAULT 'manual',
  p_file_name text DEFAULT NULL,
  p_target_app_id uuid DEFAULT NULL
)
RETURNS TABLE(batch_id uuid, saved_rows integer, failed_rows integer)
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT *
  FROM private.replace_daily_orders_month_rpc(
    p_month_year,
    p_rows,
    p_source_type,
    p_file_name,
    p_target_app_id
  );
$$;

-- Source: 20260410000000_performance_engine_foundation.sql
CREATE OR REPLACE VIEW public.v_rider_daily_platform_orders AS
SELECT
  d.employee_id,
  COALESCE(e.name, '') AS employee_name,
  e.city,
  d.date,
  d.app_id,
  COALESCE(a.name, '—') AS app_name,
  COALESCE(a.brand_color, '#2563eb') AS brand_color,
  SUM(d.orders_count)::INTEGER AS total_orders
FROM public.daily_orders AS d
JOIN public.employees AS e ON e.id = d.employee_id
JOIN public.apps AS a ON a.id = d.app_id
WHERE d.orders_count > 0
  AND (d.status IS NULL OR d.status <> 'cancelled')
GROUP BY d.employee_id, e.name, e.city, d.date, d.app_id, a.name, a.brand_color;

CREATE OR REPLACE VIEW public.v_rider_daily_performance AS
SELECT
  p.employee_id,
  p.employee_name,
  p.city,
  p.date,
  SUM(p.total_orders)::INTEGER AS total_orders,
  COUNT(*) FILTER (WHERE p.total_orders > 0)::INTEGER AS active_platforms,
  COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'app_id', p.app_id,
        'app_name', p.app_name,
        'brand_color', p.brand_color,
        'orders', p.total_orders
      )
      ORDER BY p.total_orders DESC, p.app_name
    ),
    '[]'::jsonb
  ) AS platform_breakdown
FROM public.v_rider_daily_platform_orders AS p
GROUP BY p.employee_id, p.employee_name, p.city, p.date;

CREATE OR REPLACE VIEW public.v_rider_monthly_performance AS
WITH monthly_base AS (
  SELECT
    d.employee_id,
    d.employee_name,
    d.city,
    to_char(d.date, 'YYYY-MM') AS month_year,
    SUM(d.total_orders)::INTEGER AS total_orders,
    COUNT(*) FILTER (WHERE d.total_orders > 0)::INTEGER AS active_days,
    MAX(d.total_orders)::INTEGER AS best_day_orders,
    MAX(d.date) FILTER (WHERE d.total_orders > 0) AS last_active_date
  FROM public.v_rider_daily_performance AS d
  GROUP BY d.employee_id, d.employee_name, d.city, to_char(d.date, 'YYYY-MM')
),
consistency_base AS (
  SELECT
    d.employee_id,
    to_char(d.date, 'YYYY-MM') AS month_year,
    COUNT(*) FILTER (
      WHERE d.total_orders >= (mb.total_orders::NUMERIC / NULLIF(mb.active_days, 0))
    )::INTEGER AS consistency_days
  FROM public.v_rider_daily_performance AS d
  JOIN monthly_base AS mb
    ON mb.employee_id = d.employee_id
   AND mb.month_year = to_char(d.date, 'YYYY-MM')
  GROUP BY d.employee_id, to_char(d.date, 'YYYY-MM')
)
SELECT
  mb.employee_id,
  mb.employee_name,
  mb.city,
  mb.month_year,
  mb.total_orders,
  mb.active_days,
  ROUND(mb.total_orders::NUMERIC / NULLIF(mb.active_days, 0), 2) AS avg_orders_per_day,
  COALESCE(cb.consistency_days, 0) AS consistency_days,
  ROUND(COALESCE(cb.consistency_days, 0)::NUMERIC / NULLIF(mb.active_days, 0), 2) AS consistency_ratio,
  mb.best_day_orders,
  mb.last_active_date,
  COALESCE(t.monthly_target_orders, 0) AS monthly_target_orders,
  COALESCE(t.daily_target_orders, 0) AS daily_target_orders,
  CASE
    WHEN COALESCE(t.monthly_target_orders, 0) > 0 THEN
      ROUND((mb.total_orders::NUMERIC / t.monthly_target_orders::NUMERIC) * 100, 2)
    ELSE 0
  END AS target_achievement_pct
FROM monthly_base AS mb
LEFT JOIN consistency_base AS cb
  ON cb.employee_id = mb.employee_id AND cb.month_year = mb.month_year
LEFT JOIN public.employee_targets AS t
  ON t.employee_id = mb.employee_id AND t.month_year = mb.month_year;

-- Source: 20260410010000_performance_dashboard_rpcs.sql
CREATE OR REPLACE FUNCTION public.rider_profile_performance_rpc(
  p_employee_id UUID,
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_effective_end DATE;
  v_prev_month TEXT;
  v_week_start DATE;
  v_prev_week_end DATE;
  v_prev_week_start DATE;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'hr')
      OR public.has_role(auth.uid(), 'finance')
      OR public.has_role(auth.uid(), 'operations')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  v_start := to_date(p_month_year || public._const_dashboard_month_start_suffix(), public._const_dashboard_date_format());
  v_end := (v_start + public._const_dashboard_one_month() - public._const_dashboard_one_day())::DATE;
  v_effective_end := LEAST(COALESCE(p_today, CURRENT_DATE), v_end);
  v_prev_month := to_char((v_start - public._const_dashboard_one_month())::DATE, public._const_dashboard_month_format());
  v_week_start := (v_effective_end - public._const_dashboard_six_days())::DATE;
  v_prev_week_end := (v_week_start - public._const_dashboard_one_day())::DATE;
  v_prev_week_start := (v_prev_week_end - public._const_dashboard_six_days())::DATE;

  RETURN (
    WITH employee_base AS (
      SELECT
        e.id,
        e.name,
        e.phone,
        e.city,
        e.join_date
      FROM public.employees AS e
      WHERE e.id = p_employee_id
    ),
    employee_platforms AS (
      SELECT
        a.id AS app_id,
        a.name AS app_name,
        COALESCE(a.brand_color, '#2563eb') AS brand_color,
        ea.status
      FROM public.employee_apps AS ea
      JOIN public.apps AS a
        ON a.id = ea.app_id
      WHERE ea.employee_id = p_employee_id
      ORDER BY a.name
    ),
    current_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE employee_id = p_employee_id
        AND month_year = p_month_year
      LIMIT 1
    ),
    prev_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE employee_id = p_employee_id
        AND month_year = v_prev_month
      LIMIT 1
    ),
    current_rank AS (
      SELECT
        ranked.employee_id,
        ranked.rank_position,
        ranked.total_riders
      FROM (
        SELECT
          employee_id,
          ROW_NUMBER() OVER (
            ORDER BY total_orders DESC, avg_orders_per_day DESC, employee_name
          ) AS rank_position,
          COUNT(*) OVER () AS total_riders
        FROM public.v_rider_monthly_performance
        WHERE month_year = p_month_year
      ) AS ranked
      WHERE ranked.employee_id = p_employee_id
    ),
    employee_target AS (
      SELECT
        monthly_target_orders,
        daily_target_orders
      FROM public.employee_targets
      WHERE employee_id = p_employee_id
        AND month_year = p_month_year
      LIMIT 1
    ),
    monthly_series AS (
      SELECT to_char((v_start - (gs * public._const_dashboard_one_month()))::DATE, public._const_dashboard_month_format()) AS month_year
      FROM generate_series(2, 0, -1) AS gs
    ),
    last_three_months AS (
      SELECT
        ms.month_year,
        COALESCE(mp.total_orders, 0)::INTEGER AS total_orders,
        COALESCE(mp.avg_orders_per_day, 0) AS avg_orders_per_day,
        COALESCE(mp.active_days, 0)::INTEGER AS active_days,
        COALESCE(mp.consistency_ratio, 0) AS consistency_ratio,
        COALESCE(mp.target_achievement_pct, 0) AS target_achievement_pct
      FROM monthly_series AS ms
      LEFT JOIN public.v_rider_monthly_performance AS mp
        ON mp.employee_id = p_employee_id
       AND mp.month_year = ms.month_year
      ORDER BY ms.month_year
    ),
    recent_daily_orders AS (
      SELECT
        d.date::TEXT AS date,
        d.total_orders
      FROM public.v_rider_daily_performance AS d
      WHERE d.employee_id = p_employee_id
        AND d.date BETWEEN GREATEST(v_start, (v_effective_end - INTERVAL '20 day')::DATE) AND v_effective_end
      ORDER BY d.date
    ),
    platform_breakdown AS (
      SELECT
        p.app_id,
        MAX(p.app_name) AS app_name,
        MAX(p.brand_color) AS brand_color,
        SUM(p.total_orders)::INTEGER AS total_orders
      FROM public.v_rider_daily_platform_orders AS p
      WHERE p.employee_id = p_employee_id
        AND p.date BETWEEN v_start AND v_effective_end
      GROUP BY p.app_id
      ORDER BY total_orders DESC, app_name
    ),
    week_comparison AS (
      SELECT
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE employee_id = p_employee_id
            AND date BETWEEN v_week_start AND v_effective_end
        ), 0) AS current_orders,
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE employee_id = p_employee_id
            AND date BETWEEN v_prev_week_start AND v_prev_week_end
        ), 0) AS previous_orders
    ),
    salary_snapshot AS (
      SELECT
        base_salary,
        allowances,
        advance_deduction,
        external_deduction,
        manual_deduction,
        attendance_deduction,
        net_salary,
        is_approved,
        payment_method
      FROM public.salary_records
      WHERE employee_id = p_employee_id
        AND month_year = p_month_year
      LIMIT 1
    ),
    derived_metrics AS (
      SELECT
        COALESCE((SELECT total_orders FROM current_month), 0)::INTEGER AS current_orders,
        COALESCE((SELECT total_orders FROM prev_month), 0)::INTEGER AS previous_orders,
        COALESCE((SELECT active_days FROM current_month), 0)::INTEGER AS current_active_days,
        COALESCE((SELECT active_days FROM prev_month), 0)::INTEGER AS previous_active_days,
        COALESCE((SELECT avg_orders_per_day FROM current_month), 0) AS current_avg_orders_per_day,
        COALESCE((SELECT avg_orders_per_day FROM prev_month), 0) AS previous_avg_orders_per_day,
        COALESCE((SELECT consistency_ratio FROM current_month), 0) AS current_consistency_ratio,
        COALESCE((SELECT target_achievement_pct FROM current_month), 0) AS current_target_achievement_pct,
        COALESCE((SELECT monthly_target_orders FROM current_month), (SELECT monthly_target_orders FROM employee_target), 0)::INTEGER AS current_monthly_target_orders,
        COALESCE((SELECT daily_target_orders FROM current_month), (SELECT daily_target_orders FROM employee_target), 0)::INTEGER AS current_daily_target_orders,
        COALESCE((SELECT last_active_date FROM current_month), NULL) AS last_active_date
    ),
    alerts_source AS (
      SELECT
        'declining'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM derived_metrics
      WHERE previous_orders >= 30
        AND (
          CASE
            WHEN previous_orders > 0 THEN ((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100
            WHEN current_orders > 0 THEN 100
            ELSE 0
          END
        ) <= -20

      UNION ALL

      SELECT
        'inactive_recently'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM derived_metrics
      WHERE current_orders > 0
        AND last_active_date IS NOT NULL
        AND last_active_date <= (v_effective_end - INTERVAL '3 day')::DATE

      UNION ALL

      SELECT
        'below_target'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM derived_metrics
      WHERE current_monthly_target_orders > 0
        AND current_target_achievement_pct < 70

      UNION ALL

      SELECT
        'low_consistency'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM derived_metrics
      WHERE current_active_days >= 8
        AND current_consistency_ratio < 0.5
    ),
    judgment AS (
      SELECT
        CASE
          WHEN dm.current_orders = 0 THEN 'inactive'
          WHEN dm.previous_orders > 0
            AND (((dm.current_orders - dm.previous_orders)::NUMERIC / dm.previous_orders::NUMERIC) * 100) >= 10
            AND dm.current_consistency_ratio >= 0.65 THEN 'excellent_stable'
          WHEN dm.previous_orders > 0
            AND (((dm.current_orders - dm.previous_orders)::NUMERIC / dm.previous_orders::NUMERIC) * 100) <= -10 THEN 'declining'
          WHEN dm.current_monthly_target_orders > 0
            AND dm.current_target_achievement_pct < 60 THEN 'below_target'
          WHEN dm.current_consistency_ratio >= 0.7 THEN public._const_dashboard_trend_stable()
          ELSE 'average'
        END AS judgment_code,
        CASE
          WHEN dm.previous_orders > 0
            AND (((dm.current_orders - dm.previous_orders)::NUMERIC / dm.previous_orders::NUMERIC) * 100) >= 5 THEN 'up'
          WHEN dm.previous_orders > 0
            AND (((dm.current_orders - dm.previous_orders)::NUMERIC / dm.previous_orders::NUMERIC) * 100) <= -5 THEN 'down'
          ELSE public._const_dashboard_trend_stable()
        END AS trend_code
      FROM derived_metrics AS dm
    )
    SELECT jsonb_build_object(
      'monthYear', p_month_year,
      'effectiveEndDate', v_effective_end::TEXT,
      'employee', (
        SELECT jsonb_build_object(
          'employeeId', eb.id,
          'employeeName', eb.name,
          'phone', eb.phone,
          'city', eb.city,
          'joinDate', eb.join_date
        )
        FROM employee_base AS eb
      ),
      'summary', (
        SELECT jsonb_build_object(
          'totalOrders', dm.current_orders,
          'avgOrdersPerDay', dm.current_avg_orders_per_day,
          'activeDays', dm.current_active_days,
          'consistencyRatio', dm.current_consistency_ratio,
          'monthlyTargetOrders', dm.current_monthly_target_orders,
          'dailyTargetOrders', dm.current_daily_target_orders,
          'targetAchievementPct', dm.current_target_achievement_pct,
          'rank', COALESCE((SELECT rank_position FROM current_rank), 0),
          'rankOutOf', COALESCE((SELECT total_riders FROM current_rank), 0),
          'lastActiveDate', dm.last_active_date
        )
        FROM derived_metrics AS dm
      ),
      'comparison', jsonb_build_object(
        'month', (
          SELECT jsonb_build_object(
            'currentOrders', dm.current_orders,
            'previousOrders', dm.previous_orders,
            'growthPct',
              CASE
                WHEN dm.previous_orders > 0 THEN ROUND(((dm.current_orders - dm.previous_orders)::NUMERIC / dm.previous_orders::NUMERIC) * 100, 2)
                WHEN dm.current_orders > 0 THEN 100
                ELSE 0
              END,
            'currentAvgOrdersPerDay', dm.current_avg_orders_per_day,
            'previousAvgOrdersPerDay', dm.previous_avg_orders_per_day,
            'avgGrowthPct',
              CASE
                WHEN dm.previous_avg_orders_per_day > 0 THEN ROUND(((dm.current_avg_orders_per_day - dm.previous_avg_orders_per_day) / dm.previous_avg_orders_per_day) * 100, 2)
                WHEN dm.current_avg_orders_per_day > 0 THEN 100
                ELSE 0
              END,
            'currentActiveDays', dm.current_active_days,
            'previousActiveDays', dm.previous_active_days,
            'activeDaysDelta', dm.current_active_days - dm.previous_active_days
          )
          FROM derived_metrics AS dm
        ),
        'week', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END
          )
          FROM week_comparison
        )
      ),
      'platforms', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'appId', ep.app_id,
            'appName', ep.app_name,
            'brandColor', ep.brand_color,
            'status', ep.status
          )
          ORDER BY ep.app_name
        )
        FROM employee_platforms AS ep
      ), '[]'::jsonb),
      'platformBreakdown', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'appId', pb.app_id,
            'appName', pb.app_name,
            'brandColor', pb.brand_color,
            'orders', pb.total_orders
          )
          ORDER BY pb.total_orders DESC, pb.app_name
        )
        FROM platform_breakdown AS pb
      ), '[]'::jsonb),
      'recentDailyOrders', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'date', rdo.date,
            'orders', rdo.total_orders
          )
          ORDER BY rdo.date
        )
        FROM recent_daily_orders AS rdo
      ), '[]'::jsonb),
      'lastThreeMonths', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'monthYear', month_year,
            'totalOrders', total_orders,
            'avgOrdersPerDay', avg_orders_per_day,
            'activeDays', active_days,
            'consistencyRatio', consistency_ratio,
            'targetAchievementPct', target_achievement_pct
          )
          ORDER BY month_year
        )
        FROM last_three_months
      ), '[]'::jsonb),
      'trend', (
        SELECT jsonb_build_object(
          'trendCode', j.trend_code,
          'judgmentCode', j.judgment_code
        )
        FROM judgment AS j
      ),
      'alerts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'alertType', alert_type,
            'severity', severity
          )
          ORDER BY severity_rank, alert_type
        )
        FROM alerts_source
      ), '[]'::jsonb),
      'salary', (
        SELECT jsonb_build_object(
          'baseSalary', COALESCE(ss.base_salary, 0),
          'allowances', COALESCE(ss.allowances, 0),
          'attendanceDeduction', COALESCE(ss.attendance_deduction, 0),
          'advanceDeduction', COALESCE(ss.advance_deduction, 0),
          'externalDeduction', COALESCE(ss.external_deduction, 0),
          'manualDeduction', COALESCE(ss.manual_deduction, 0),
          'netSalary', COALESCE(ss.net_salary, 0),
          'isApproved', COALESCE(ss.is_approved, false),
          'paymentMethod', ss.payment_method
        )
        FROM salary_snapshot AS ss
      )
    )
  );
END;
$$;

ALTER FUNCTION public.rider_profile_performance_rpc(uuid, text, date) SET SCHEMA private;

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql
CREATE FUNCTION public.rider_profile_performance_rpc(
  p_employee_id uuid,
  p_month_year text,
  p_today date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.rider_profile_performance_rpc(
    p_employee_id,
    p_month_year,
    p_today
  );
$$;

-- Source: 20260726000000_salary_approval_endpoint.sql
CREATE OR REPLACE FUNCTION private.unapprove_salary_record(
  p_employee_id uuid,
  p_month_year text,
  p_expected_version integer
)
RETURNS TABLE (
  employee_id uuid,
  id uuid,
  version integer
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_salary public.salary_records%ROWTYPE;
BEGIN
  IF v_actor IS NULL
    OR NOT private.has_permission('salary', 'approve')
  THEN
    RAISE EXCEPTION 'Salary approval permission is required'
      USING ERRCODE = '42501';
  END IF;

  IF p_employee_id IS NULL
    OR p_month_year !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
    OR p_expected_version IS NULL
    OR p_expected_version < 1
  THEN
    RAISE EXCEPTION 'Invalid salary unapproval request'
      USING ERRCODE = '22023';
  END IF;

  SELECT salary.*
  INTO v_salary
  FROM public.salary_records AS salary
  WHERE salary.employee_id = p_employee_id
    AND salary.month_year = p_month_year
  FOR UPDATE;

  IF NOT FOUND OR v_salary.version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'A salary record changed before unapproval; reload and try again'
      USING ERRCODE = '40001';
  END IF;

  IF NOT v_salary.is_approved THEN
    RAISE EXCEPTION 'Only an approved salary record can be unapproved'
      USING ERRCODE = '55000';
  END IF;

  PERFORM set_config('wasla.salary_unapproval_actor', v_actor::text, true);

  RETURN QUERY
  UPDATE public.salary_records AS salary
  SET is_approved = false,
      approved_by = NULL,
      approved_at = NULL,
      sheet_snapshot = NULL,
      updated_by = v_actor
  WHERE salary.id = v_salary.id
  RETURNING salary.employee_id, salary.id, salary.version;
END;
$$;

-- ============================================================
-- PUBLIC SCHEMA FUNCTIONS
-- ============================================================

-- Source: 20260628130100_define_missing_constants.sql
CREATE OR REPLACE FUNCTION _const_approval_approved() RETURNS TEXT
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'approved'::TEXT; $$;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_calc_calculated() RETURNS TEXT AS $$
  SELECT 'calculated'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_calc_method_mixed() RETURNS TEXT AS $$
  SELECT 'mixed'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260628130100_define_missing_constants.sql
CREATE OR REPLACE FUNCTION _const_work_orders() RETURNS TEXT
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'orders'::TEXT; $$;

CREATE OR REPLACE FUNCTION _const_work_shift() RETURNS TEXT
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'shift'::TEXT; $$;

-- Source: 20260702000000_fix_all_recursive_constants.sql
CREATE OR REPLACE FUNCTION _const_calc_method_orders() RETURNS TEXT AS $$
  SELECT 'orders'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_calc_method_orders_fallback() RETURNS TEXT AS $$
  SELECT 'orders_fallback'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260702000000_fix_all_recursive_constants.sql
CREATE OR REPLACE FUNCTION _const_calc_method_shift() RETURNS TEXT AS $$
  SELECT 'shift'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_calc_method_shift_fixed() RETURNS TEXT AS $$
  SELECT 'shift_fixed'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_calc_method_shift_full_month() RETURNS TEXT AS $$
  SELECT 'shift_full_month'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_calc_source_v6() RETURNS TEXT AS $$
  SELECT 'engine_v6_shift_fallback'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_calc_source_v7() RETURNS TEXT AS $$
  SELECT 'engine_v7_shift_fixed'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260410010000_performance_dashboard_rpcs.sql
CREATE OR REPLACE FUNCTION public._const_dashboard_alert_high() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''high''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_medium() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''medium''::TEXT;';

CREATE INDEX IF NOT EXISTS idx_daily_orders_perf_date_employee
  ON public.daily_orders(date, employee_id, app_id)
  WHERE orders_count > 0;

CREATE INDEX IF NOT EXISTS idx_salary_records_month_employee
  ON public.salary_records(month_year, employee_id);

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_effective_end DATE;
  v_prev_month TEXT;
  v_week_start DATE;
  v_prev_week_end DATE;
  v_prev_week_start DATE;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'hr')
      OR public.has_role(auth.uid(), 'finance')
      OR public.has_role(auth.uid(), 'operations')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  v_start := to_date(p_month_year || public._const_dashboard_month_start_suffix(), public._const_dashboard_date_format());
  v_end := (v_start + public._const_dashboard_one_month() - public._const_dashboard_one_day())::DATE;
  v_effective_end := LEAST(COALESCE(p_today, CURRENT_DATE), v_end);
  v_prev_month := to_char((v_start - public._const_dashboard_one_month())::DATE, public._const_dashboard_month_format());
  v_week_start := (v_effective_end - public._const_dashboard_six_days())::DATE;
  v_prev_week_end := (v_week_start - public._const_dashboard_one_day())::DATE;
  v_prev_week_start := (v_prev_week_end - public._const_dashboard_six_days())::DATE;

  RETURN (
    WITH current_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = p_month_year
    ),
    prev_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = v_prev_month
    ),
    current_ranked AS (
      SELECT
        cm.employee_id,
        cm.employee_name,
        cm.city,
        cm.month_year,
        cm.total_orders,
        cm.active_days,
        cm.avg_orders_per_day,
        cm.consistency_days,
        cm.consistency_ratio,
        cm.best_day_orders,
        cm.last_active_date,
        cm.monthly_target_orders,
        cm.daily_target_orders,
        cm.target_achievement_pct,
        ROW_NUMBER() OVER (
          ORDER BY cm.total_orders DESC, cm.avg_orders_per_day DESC, cm.employee_name
        ) AS rank_position,
        COALESCE(pm.total_orders, 0) AS prev_total_orders,
        COALESCE(pm.active_days, 0) AS prev_active_days,
        COALESCE(pm.avg_orders_per_day, 0) AS prev_avg_orders_per_day,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 THEN
            ROUND(((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) * 100, 2)
          WHEN cm.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) >= 0.05 THEN 'up'
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) <= -0.05 THEN 'down'
          ELSE public._const_dashboard_trend_stable()
        END AS trend_code
      FROM current_month AS cm
      LEFT JOIN prev_month AS pm
        ON pm.employee_id = cm.employee_id
    ),
    leaderboard_date AS MATERIALIZED (
      SELECT MAX(date) AS date
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
        AND total_orders > 0
    ),
    current_day_ranked AS (
      SELECT
        d.employee_id,
        d.employee_name,
        d.total_orders,
        ROW_NUMBER() OVER (ORDER BY d.total_orders DESC, d.employee_name) AS top_rank,
        ROW_NUMBER() OVER (ORDER BY d.total_orders ASC, d.employee_name) AS low_rank
      FROM public.v_rider_daily_performance AS d
      JOIN leaderboard_date AS ld
        ON ld.date = d.date
    ),
    app_meta AS (
      SELECT
        a.id,
        a.name,
        COALESCE(a.brand_color, '#2563eb') AS brand_color,
        COALESCE(a.text_color, public._const_dashboard_text_color_default()) AS text_color
      FROM public.apps AS a
      WHERE a.is_active IS TRUE
    ),
    orders_by_app AS (
      SELECT
        p.app_id,
        MAX(p.app_name) AS app_name,
        MAX(p.brand_color) AS brand_color,
        COALESCE(MAX(am.text_color), public._const_dashboard_text_color_default()) AS text_color,
        SUM(p.total_orders)::INTEGER AS total_orders,
        COUNT(DISTINCT p.employee_id)::INTEGER AS rider_count
      FROM public.v_rider_daily_platform_orders AS p
      LEFT JOIN app_meta AS am
        ON am.id = p.app_id
      WHERE p.date BETWEEN v_start AND v_effective_end
      GROUP BY p.app_id
    ),
    prev_orders_by_app AS (
      SELECT
        p.app_id,
        SUM(p.total_orders)::INTEGER AS total_orders
      FROM public.v_rider_daily_platform_orders AS p
      WHERE p.date BETWEEN (v_start - public._const_dashboard_one_month())::DATE AND (v_start - public._const_dashboard_one_day())::DATE
      GROUP BY p.app_id
    ),
    app_targets AS (
      SELECT app_id, COALESCE(target_orders, 0)::INTEGER AS target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    app_comparison AS (
      SELECT
        oba.app_id,
        oba.app_name,
        oba.brand_color,
        oba.text_color,
        oba.total_orders,
        oba.rider_count,
        COALESCE(at.target_orders, 0) AS target_orders,
        COALESCE(po.total_orders, 0) AS previous_orders,
        CASE
          WHEN COALESCE(po.total_orders, 0) > 0 THEN
            ROUND(((oba.total_orders - po.total_orders)::NUMERIC / po.total_orders::NUMERIC) * 100, 2)
          WHEN oba.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(at.target_orders, 0) > 0 THEN
            ROUND((oba.total_orders::NUMERIC / at.target_orders::NUMERIC) * 100, 2)
          ELSE 0
        END AS target_achievement_pct
      FROM orders_by_app AS oba
      LEFT JOIN prev_orders_by_app AS po
        ON po.app_id = oba.app_id
      LEFT JOIN app_targets AS at
        ON at.app_id = oba.app_id
    ),
    orders_by_city AS (
      SELECT
        COALESCE(city, 'unknown') AS city,
        SUM(total_orders)::INTEGER AS orders
      FROM current_month
      GROUP BY city
    ),
    team_avg AS (
      SELECT
        ROUND(AVG(total_orders)::NUMERIC, 2) AS avg_total_orders
      FROM current_month
    ),
    performance_distribution AS (
      SELECT
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS excellent,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 0.8
        )::INTEGER AS weak,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 0.8
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS average
      FROM current_ranked AS cr
      CROSS JOIN team_avg AS ta
    ),
    month_comparison AS (
      SELECT
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM current_month), 0) AS current_orders,
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM prev_month), 0) AS previous_orders,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM current_month), 0) AS current_active_days,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM prev_month), 0) AS previous_active_days
    ),
    week_comparison AS (
      SELECT
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_week_start AND v_effective_end
        ), 0) AS current_orders,
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_prev_week_start AND v_prev_week_end
        ), 0) AS previous_orders
    ),
    daily_trend AS (
      SELECT
        date::TEXT AS date,
        SUM(total_orders)::INTEGER AS orders
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
      GROUP BY date
      ORDER BY date
    ),
    monthly_trend AS (
      SELECT
        ms.month_year,
        COALESCE(SUM(mp.total_orders), 0)::INTEGER AS total_orders,
        COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0)::INTEGER AS active_riders,
        ROUND(
          COALESCE(SUM(mp.total_orders), 0)::NUMERIC
          / NULLIF(COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0), 0),
          2
        ) AS avg_orders_per_rider
      FROM (
        SELECT to_char((v_start - (gs * public._const_dashboard_one_month()))::DATE, public._const_dashboard_month_format()) AS month_year
        FROM generate_series(5, 0, -1) AS gs
      ) AS ms
      LEFT JOIN public.v_rider_monthly_performance AS mp
        ON mp.month_year = ms.month_year
      GROUP BY ms.month_year
      ORDER BY ms.month_year
    ),
    active_employees AS (
      SELECT COUNT(*)::INTEGER AS total
      FROM public.employees
      WHERE status = 'active'
    ),
    targets_summary AS (
      SELECT
        COALESCE(SUM(target_orders), 0)::INTEGER AS total_target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    alerts_source AS (
      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'declining'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.prev_total_orders >= 50
        AND cr.growth_pct <= -20

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'inactive_recently'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.total_orders > 0
        AND cr.last_active_date IS NOT NULL
        AND cr.last_active_date <= (v_effective_end - INTERVAL '3 day')::DATE

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'below_target'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.monthly_target_orders > 0
        AND cr.target_achievement_pct < 70

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'low_consistency'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.active_days >= 8
        AND cr.consistency_ratio < 0.5
    )
    SELECT jsonb_build_object(
      'monthYear', p_month_year,
      'effectiveEndDate', v_effective_end::TEXT,
      'leaderboardDate', COALESCE((SELECT date::TEXT FROM leaderboard_date), v_effective_end::TEXT),
      'summary', jsonb_build_object(
        'totalOrders', COALESCE((SELECT current_orders FROM month_comparison), 0),
        'activeRiders', COALESCE((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
        'activeEmployees', COALESCE((SELECT total FROM active_employees), 0),
        'avgOrdersPerRider', COALESCE((
          SELECT ROUND(
            COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
            / NULLIF((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
            2
          )
        ), 0),
        'topPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE top_rank = 1
        ),
        'lowPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE low_rank = 1
        ),
        'topPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders,
            'rank', rank_position
          )
          FROM current_ranked
          WHERE rank_position = 1
        ),
        'lowPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_ranked
          WHERE total_orders > 0
          ORDER BY total_orders ASC, employee_name
          LIMIT 1
        )
      ),
      'comparison', jsonb_build_object(
        'month', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END,
            'currentActiveDays', current_active_days,
            'previousActiveDays', previous_active_days,
            'activeDaysDelta', current_active_days - previous_active_days
          )
          FROM month_comparison
        ),
        'week', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END
          )
          FROM week_comparison
        )
      ),
      'targets', (
        SELECT jsonb_build_object(
          'totalTargetOrders', total_target_orders,
          'targetAchievementPct',
            CASE
              WHEN total_target_orders > 0 THEN
                ROUND((
                  COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
                  / total_target_orders::NUMERIC
                ) * 100, 2)
              ELSE 0
            END
        )
        FROM targets_summary
      ),
      'distribution', (
        SELECT jsonb_build_object(
          'excellent', excellent,
          'average', average,
          'weak', weak
        )
        FROM performance_distribution
      ),
      'ordersByApp', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'appId', app_id,
            'appName', app_name,
            'brandColor', brand_color,
            'textColor', text_color,
            'orders', total_orders,
            'riders', rider_count,
            'targetOrders', target_orders,
            'targetAchievementPct', target_achievement_pct,
            'previousOrders', previous_orders,
            'growthPct', growth_pct
          )
          ORDER BY total_orders DESC, app_name
        )
        FROM app_comparison
      ), '[]'::jsonb),
      'ordersByCity', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'city', city,
            'orders', orders
          )
          ORDER BY orders DESC, city
        )
        FROM orders_by_city
      ), '[]'::jsonb),
      'dailyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'date', date,
            'orders', orders
          )
          ORDER BY date
        )
        FROM daily_trend
      ), '[]'::jsonb),
      'monthlyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'monthYear', month_year,
            'totalOrders', total_orders,
            'activeRiders', active_riders,
            'avgOrdersPerRider', COALESCE(avg_orders_per_rider, 0)
          )
          ORDER BY month_year
        )
        FROM monthly_trend
      ), '[]'::jsonb),
      'rankings', jsonb_build_object(
        'topPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY rank_position
          )
          FROM (
            SELECT *
            FROM current_ranked
            ORDER BY rank_position
            LIMIT 10
          ) AS ranked_top
        ), '[]'::jsonb),
        'lowPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY total_orders ASC, employee_name
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE total_orders > 0
            ORDER BY total_orders ASC, employee_name
            LIMIT 10
          ) AS ranked_low
        ), '[]'::jsonb),
        'mostImproved', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct DESC, total_orders DESC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct > 0
            ORDER BY growth_pct DESC, total_orders DESC
            LIMIT 10
          ) AS ranked_improved
        ), '[]'::jsonb),
        'mostDeclined', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct ASC, total_orders ASC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct < 0
            ORDER BY growth_pct ASC, total_orders ASC
            LIMIT 10
          ) AS ranked_declined
        ), '[]'::jsonb)
      ),
      'alerts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'alertType', alert_type,
            'severity', severity,
            'totalOrders', total_orders,
            'activeDays', active_days,
            'growthPct', growth_pct,
            'lastActiveDate', last_active_date,
            'targetAchievementPct', target_achievement_pct,
            'consistencyRatio', consistency_ratio
          )
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
        )
        FROM (
          SELECT *
          FROM alerts_source
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
          LIMIT 12
        ) AS ranked_alerts
      ), '[]'::jsonb)
    )
  );
END;
$$;

-- Source: 20260410010000_performance_dashboard_rpcs.sql
CREATE OR REPLACE FUNCTION public._const_dashboard_alert_medium() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''medium''::TEXT;';

CREATE INDEX IF NOT EXISTS idx_daily_orders_perf_date_employee
  ON public.daily_orders(date, employee_id, app_id)
  WHERE orders_count > 0;

CREATE INDEX IF NOT EXISTS idx_salary_records_month_employee
  ON public.salary_records(month_year, employee_id);

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_effective_end DATE;
  v_prev_month TEXT;
  v_week_start DATE;
  v_prev_week_end DATE;
  v_prev_week_start DATE;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'hr')
      OR public.has_role(auth.uid(), 'finance')
      OR public.has_role(auth.uid(), 'operations')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  v_start := to_date(p_month_year || public._const_dashboard_month_start_suffix(), public._const_dashboard_date_format());
  v_end := (v_start + public._const_dashboard_one_month() - public._const_dashboard_one_day())::DATE;
  v_effective_end := LEAST(COALESCE(p_today, CURRENT_DATE), v_end);
  v_prev_month := to_char((v_start - public._const_dashboard_one_month())::DATE, public._const_dashboard_month_format());
  v_week_start := (v_effective_end - public._const_dashboard_six_days())::DATE;
  v_prev_week_end := (v_week_start - public._const_dashboard_one_day())::DATE;
  v_prev_week_start := (v_prev_week_end - public._const_dashboard_six_days())::DATE;

  RETURN (
    WITH current_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = p_month_year
    ),
    prev_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = v_prev_month
    ),
    current_ranked AS (
      SELECT
        cm.employee_id,
        cm.employee_name,
        cm.city,
        cm.month_year,
        cm.total_orders,
        cm.active_days,
        cm.avg_orders_per_day,
        cm.consistency_days,
        cm.consistency_ratio,
        cm.best_day_orders,
        cm.last_active_date,
        cm.monthly_target_orders,
        cm.daily_target_orders,
        cm.target_achievement_pct,
        ROW_NUMBER() OVER (
          ORDER BY cm.total_orders DESC, cm.avg_orders_per_day DESC, cm.employee_name
        ) AS rank_position,
        COALESCE(pm.total_orders, 0) AS prev_total_orders,
        COALESCE(pm.active_days, 0) AS prev_active_days,
        COALESCE(pm.avg_orders_per_day, 0) AS prev_avg_orders_per_day,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 THEN
            ROUND(((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) * 100, 2)
          WHEN cm.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) >= 0.05 THEN 'up'
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) <= -0.05 THEN 'down'
          ELSE public._const_dashboard_trend_stable()
        END AS trend_code
      FROM current_month AS cm
      LEFT JOIN prev_month AS pm
        ON pm.employee_id = cm.employee_id
    ),
    leaderboard_date AS MATERIALIZED (
      SELECT MAX(date) AS date
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
        AND total_orders > 0
    ),
    current_day_ranked AS (
      SELECT
        d.employee_id,
        d.employee_name,
        d.total_orders,
        ROW_NUMBER() OVER (ORDER BY d.total_orders DESC, d.employee_name) AS top_rank,
        ROW_NUMBER() OVER (ORDER BY d.total_orders ASC, d.employee_name) AS low_rank
      FROM public.v_rider_daily_performance AS d
      JOIN leaderboard_date AS ld
        ON ld.date = d.date
    ),
    app_meta AS (
      SELECT
        a.id,
        a.name,
        COALESCE(a.brand_color, '#2563eb') AS brand_color,
        COALESCE(a.text_color, public._const_dashboard_text_color_default()) AS text_color
      FROM public.apps AS a
      WHERE a.is_active IS TRUE
    ),
    orders_by_app AS (
      SELECT
        p.app_id,
        MAX(p.app_name) AS app_name,
        MAX(p.brand_color) AS brand_color,
        COALESCE(MAX(am.text_color), public._const_dashboard_text_color_default()) AS text_color,
        SUM(p.total_orders)::INTEGER AS total_orders,
        COUNT(DISTINCT p.employee_id)::INTEGER AS rider_count
      FROM public.v_rider_daily_platform_orders AS p
      LEFT JOIN app_meta AS am
        ON am.id = p.app_id
      WHERE p.date BETWEEN v_start AND v_effective_end
      GROUP BY p.app_id
    ),
    prev_orders_by_app AS (
      SELECT
        p.app_id,
        SUM(p.total_orders)::INTEGER AS total_orders
      FROM public.v_rider_daily_platform_orders AS p
      WHERE p.date BETWEEN (v_start - public._const_dashboard_one_month())::DATE AND (v_start - public._const_dashboard_one_day())::DATE
      GROUP BY p.app_id
    ),
    app_targets AS (
      SELECT app_id, COALESCE(target_orders, 0)::INTEGER AS target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    app_comparison AS (
      SELECT
        oba.app_id,
        oba.app_name,
        oba.brand_color,
        oba.text_color,
        oba.total_orders,
        oba.rider_count,
        COALESCE(at.target_orders, 0) AS target_orders,
        COALESCE(po.total_orders, 0) AS previous_orders,
        CASE
          WHEN COALESCE(po.total_orders, 0) > 0 THEN
            ROUND(((oba.total_orders - po.total_orders)::NUMERIC / po.total_orders::NUMERIC) * 100, 2)
          WHEN oba.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(at.target_orders, 0) > 0 THEN
            ROUND((oba.total_orders::NUMERIC / at.target_orders::NUMERIC) * 100, 2)
          ELSE 0
        END AS target_achievement_pct
      FROM orders_by_app AS oba
      LEFT JOIN prev_orders_by_app AS po
        ON po.app_id = oba.app_id
      LEFT JOIN app_targets AS at
        ON at.app_id = oba.app_id
    ),
    orders_by_city AS (
      SELECT
        COALESCE(city, 'unknown') AS city,
        SUM(total_orders)::INTEGER AS orders
      FROM current_month
      GROUP BY city
    ),
    team_avg AS (
      SELECT
        ROUND(AVG(total_orders)::NUMERIC, 2) AS avg_total_orders
      FROM current_month
    ),
    performance_distribution AS (
      SELECT
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS excellent,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 0.8
        )::INTEGER AS weak,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 0.8
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS average
      FROM current_ranked AS cr
      CROSS JOIN team_avg AS ta
    ),
    month_comparison AS (
      SELECT
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM current_month), 0) AS current_orders,
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM prev_month), 0) AS previous_orders,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM current_month), 0) AS current_active_days,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM prev_month), 0) AS previous_active_days
    ),
    week_comparison AS (
      SELECT
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_week_start AND v_effective_end
        ), 0) AS current_orders,
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_prev_week_start AND v_prev_week_end
        ), 0) AS previous_orders
    ),
    daily_trend AS (
      SELECT
        date::TEXT AS date,
        SUM(total_orders)::INTEGER AS orders
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
      GROUP BY date
      ORDER BY date
    ),
    monthly_trend AS (
      SELECT
        ms.month_year,
        COALESCE(SUM(mp.total_orders), 0)::INTEGER AS total_orders,
        COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0)::INTEGER AS active_riders,
        ROUND(
          COALESCE(SUM(mp.total_orders), 0)::NUMERIC
          / NULLIF(COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0), 0),
          2
        ) AS avg_orders_per_rider
      FROM (
        SELECT to_char((v_start - (gs * public._const_dashboard_one_month()))::DATE, public._const_dashboard_month_format()) AS month_year
        FROM generate_series(5, 0, -1) AS gs
      ) AS ms
      LEFT JOIN public.v_rider_monthly_performance AS mp
        ON mp.month_year = ms.month_year
      GROUP BY ms.month_year
      ORDER BY ms.month_year
    ),
    active_employees AS (
      SELECT COUNT(*)::INTEGER AS total
      FROM public.employees
      WHERE status = 'active'
    ),
    targets_summary AS (
      SELECT
        COALESCE(SUM(target_orders), 0)::INTEGER AS total_target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    alerts_source AS (
      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'declining'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.prev_total_orders >= 50
        AND cr.growth_pct <= -20

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'inactive_recently'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.total_orders > 0
        AND cr.last_active_date IS NOT NULL
        AND cr.last_active_date <= (v_effective_end - INTERVAL '3 day')::DATE

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'below_target'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.monthly_target_orders > 0
        AND cr.target_achievement_pct < 70

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'low_consistency'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.active_days >= 8
        AND cr.consistency_ratio < 0.5
    )
    SELECT jsonb_build_object(
      'monthYear', p_month_year,
      'effectiveEndDate', v_effective_end::TEXT,
      'leaderboardDate', COALESCE((SELECT date::TEXT FROM leaderboard_date), v_effective_end::TEXT),
      'summary', jsonb_build_object(
        'totalOrders', COALESCE((SELECT current_orders FROM month_comparison), 0),
        'activeRiders', COALESCE((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
        'activeEmployees', COALESCE((SELECT total FROM active_employees), 0),
        'avgOrdersPerRider', COALESCE((
          SELECT ROUND(
            COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
            / NULLIF((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
            2
          )
        ), 0),
        'topPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE top_rank = 1
        ),
        'lowPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE low_rank = 1
        ),
        'topPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders,
            'rank', rank_position
          )
          FROM current_ranked
          WHERE rank_position = 1
        ),
        'lowPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_ranked
          WHERE total_orders > 0
          ORDER BY total_orders ASC, employee_name
          LIMIT 1
        )
      ),
      'comparison', jsonb_build_object(
        'month', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END,
            'currentActiveDays', current_active_days,
            'previousActiveDays', previous_active_days,
            'activeDaysDelta', current_active_days - previous_active_days
          )
          FROM month_comparison
        ),
        'week', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END
          )
          FROM week_comparison
        )
      ),
      'targets', (
        SELECT jsonb_build_object(
          'totalTargetOrders', total_target_orders,
          'targetAchievementPct',
            CASE
              WHEN total_target_orders > 0 THEN
                ROUND((
                  COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
                  / total_target_orders::NUMERIC
                ) * 100, 2)
              ELSE 0
            END
        )
        FROM targets_summary
      ),
      'distribution', (
        SELECT jsonb_build_object(
          'excellent', excellent,
          'average', average,
          'weak', weak
        )
        FROM performance_distribution
      ),
      'ordersByApp', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'appId', app_id,
            'appName', app_name,
            'brandColor', brand_color,
            'textColor', text_color,
            'orders', total_orders,
            'riders', rider_count,
            'targetOrders', target_orders,
            'targetAchievementPct', target_achievement_pct,
            'previousOrders', previous_orders,
            'growthPct', growth_pct
          )
          ORDER BY total_orders DESC, app_name
        )
        FROM app_comparison
      ), '[]'::jsonb),
      'ordersByCity', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'city', city,
            'orders', orders
          )
          ORDER BY orders DESC, city
        )
        FROM orders_by_city
      ), '[]'::jsonb),
      'dailyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'date', date,
            'orders', orders
          )
          ORDER BY date
        )
        FROM daily_trend
      ), '[]'::jsonb),
      'monthlyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'monthYear', month_year,
            'totalOrders', total_orders,
            'activeRiders', active_riders,
            'avgOrdersPerRider', COALESCE(avg_orders_per_rider, 0)
          )
          ORDER BY month_year
        )
        FROM monthly_trend
      ), '[]'::jsonb),
      'rankings', jsonb_build_object(
        'topPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY rank_position
          )
          FROM (
            SELECT *
            FROM current_ranked
            ORDER BY rank_position
            LIMIT 10
          ) AS ranked_top
        ), '[]'::jsonb),
        'lowPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY total_orders ASC, employee_name
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE total_orders > 0
            ORDER BY total_orders ASC, employee_name
            LIMIT 10
          ) AS ranked_low
        ), '[]'::jsonb),
        'mostImproved', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct DESC, total_orders DESC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct > 0
            ORDER BY growth_pct DESC, total_orders DESC
            LIMIT 10
          ) AS ranked_improved
        ), '[]'::jsonb),
        'mostDeclined', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct ASC, total_orders ASC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct < 0
            ORDER BY growth_pct ASC, total_orders ASC
            LIMIT 10
          ) AS ranked_declined
        ), '[]'::jsonb)
      ),
      'alerts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'alertType', alert_type,
            'severity', severity,
            'totalOrders', total_orders,
            'activeDays', active_days,
            'growthPct', growth_pct,
            'lastActiveDate', last_active_date,
            'targetAchievementPct', target_achievement_pct,
            'consistencyRatio', consistency_ratio
          )
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
        )
        FROM (
          SELECT *
          FROM alerts_source
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
          LIMIT 12
        ) AS ranked_alerts
      ), '[]'::jsonb)
    )
  );
END;
$$;

-- Source: 20260410010000_performance_dashboard_rpcs.sql
CREATE OR REPLACE FUNCTION public._const_dashboard_date_format() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''YYYY-MM-DD''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_month_start_suffix() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''-01''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_one_month() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''1 month'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_one_day() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''1 day'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_six_days() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''6 day'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_text_color_default() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''#ffffff''::TEXT;'; /* NOSONAR */

CREATE OR REPLACE FUNCTION public._const_dashboard_trend_stable() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''stable''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_high() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''high''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_medium() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''medium''::TEXT;';

CREATE INDEX IF NOT EXISTS idx_daily_orders_perf_date_employee
  ON public.daily_orders(date, employee_id, app_id)
  WHERE orders_count > 0;

CREATE INDEX IF NOT EXISTS idx_salary_records_month_employee
  ON public.salary_records(month_year, employee_id);

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_effective_end DATE;
  v_prev_month TEXT;
  v_week_start DATE;
  v_prev_week_end DATE;
  v_prev_week_start DATE;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'hr')
      OR public.has_role(auth.uid(), 'finance')
      OR public.has_role(auth.uid(), 'operations')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  v_start := to_date(p_month_year || public._const_dashboard_month_start_suffix(), public._const_dashboard_date_format());
  v_end := (v_start + public._const_dashboard_one_month() - public._const_dashboard_one_day())::DATE;
  v_effective_end := LEAST(COALESCE(p_today, CURRENT_DATE), v_end);
  v_prev_month := to_char((v_start - public._const_dashboard_one_month())::DATE, public._const_dashboard_month_format());
  v_week_start := (v_effective_end - public._const_dashboard_six_days())::DATE;
  v_prev_week_end := (v_week_start - public._const_dashboard_one_day())::DATE;
  v_prev_week_start := (v_prev_week_end - public._const_dashboard_six_days())::DATE;

  RETURN (
    WITH current_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = p_month_year
    ),
    prev_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = v_prev_month
    ),
    current_ranked AS (
      SELECT
        cm.employee_id,
        cm.employee_name,
        cm.city,
        cm.month_year,
        cm.total_orders,
        cm.active_days,
        cm.avg_orders_per_day,
        cm.consistency_days,
        cm.consistency_ratio,
        cm.best_day_orders,
        cm.last_active_date,
        cm.monthly_target_orders,
        cm.daily_target_orders,
        cm.target_achievement_pct,
        ROW_NUMBER() OVER (
          ORDER BY cm.total_orders DESC, cm.avg_orders_per_day DESC, cm.employee_name
        ) AS rank_position,
        COALESCE(pm.total_orders, 0) AS prev_total_orders,
        COALESCE(pm.active_days, 0) AS prev_active_days,
        COALESCE(pm.avg_orders_per_day, 0) AS prev_avg_orders_per_day,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 THEN
            ROUND(((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) * 100, 2)
          WHEN cm.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) >= 0.05 THEN 'up'
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) <= -0.05 THEN 'down'
          ELSE public._const_dashboard_trend_stable()
        END AS trend_code
      FROM current_month AS cm
      LEFT JOIN prev_month AS pm
        ON pm.employee_id = cm.employee_id
    ),
    leaderboard_date AS MATERIALIZED (
      SELECT MAX(date) AS date
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
        AND total_orders > 0
    ),
    current_day_ranked AS (
      SELECT
        d.employee_id,
        d.employee_name,
        d.total_orders,
        ROW_NUMBER() OVER (ORDER BY d.total_orders DESC, d.employee_name) AS top_rank,
        ROW_NUMBER() OVER (ORDER BY d.total_orders ASC, d.employee_name) AS low_rank
      FROM public.v_rider_daily_performance AS d
      JOIN leaderboard_date AS ld
        ON ld.date = d.date
    ),
    app_meta AS (
      SELECT
        a.id,
        a.name,
        COALESCE(a.brand_color, '#2563eb') AS brand_color,
        COALESCE(a.text_color, public._const_dashboard_text_color_default()) AS text_color
      FROM public.apps AS a
      WHERE a.is_active IS TRUE
    ),
    orders_by_app AS (
      SELECT
        p.app_id,
        MAX(p.app_name) AS app_name,
        MAX(p.brand_color) AS brand_color,
        COALESCE(MAX(am.text_color), public._const_dashboard_text_color_default()) AS text_color,
        SUM(p.total_orders)::INTEGER AS total_orders,
        COUNT(DISTINCT p.employee_id)::INTEGER AS rider_count
      FROM public.v_rider_daily_platform_orders AS p
      LEFT JOIN app_meta AS am
        ON am.id = p.app_id
      WHERE p.date BETWEEN v_start AND v_effective_end
      GROUP BY p.app_id
    ),
    prev_orders_by_app AS (
      SELECT
        p.app_id,
        SUM(p.total_orders)::INTEGER AS total_orders
      FROM public.v_rider_daily_platform_orders AS p
      WHERE p.date BETWEEN (v_start - public._const_dashboard_one_month())::DATE AND (v_start - public._const_dashboard_one_day())::DATE
      GROUP BY p.app_id
    ),
    app_targets AS (
      SELECT app_id, COALESCE(target_orders, 0)::INTEGER AS target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    app_comparison AS (
      SELECT
        oba.app_id,
        oba.app_name,
        oba.brand_color,
        oba.text_color,
        oba.total_orders,
        oba.rider_count,
        COALESCE(at.target_orders, 0) AS target_orders,
        COALESCE(po.total_orders, 0) AS previous_orders,
        CASE
          WHEN COALESCE(po.total_orders, 0) > 0 THEN
            ROUND(((oba.total_orders - po.total_orders)::NUMERIC / po.total_orders::NUMERIC) * 100, 2)
          WHEN oba.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(at.target_orders, 0) > 0 THEN
            ROUND((oba.total_orders::NUMERIC / at.target_orders::NUMERIC) * 100, 2)
          ELSE 0
        END AS target_achievement_pct
      FROM orders_by_app AS oba
      LEFT JOIN prev_orders_by_app AS po
        ON po.app_id = oba.app_id
      LEFT JOIN app_targets AS at
        ON at.app_id = oba.app_id
    ),
    orders_by_city AS (
      SELECT
        COALESCE(city, 'unknown') AS city,
        SUM(total_orders)::INTEGER AS orders
      FROM current_month
      GROUP BY city
    ),
    team_avg AS (
      SELECT
        ROUND(AVG(total_orders)::NUMERIC, 2) AS avg_total_orders
      FROM current_month
    ),
    performance_distribution AS (
      SELECT
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS excellent,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 0.8
        )::INTEGER AS weak,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 0.8
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS average
      FROM current_ranked AS cr
      CROSS JOIN team_avg AS ta
    ),
    month_comparison AS (
      SELECT
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM current_month), 0) AS current_orders,
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM prev_month), 0) AS previous_orders,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM current_month), 0) AS current_active_days,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM prev_month), 0) AS previous_active_days
    ),
    week_comparison AS (
      SELECT
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_week_start AND v_effective_end
        ), 0) AS current_orders,
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_prev_week_start AND v_prev_week_end
        ), 0) AS previous_orders
    ),
    daily_trend AS (
      SELECT
        date::TEXT AS date,
        SUM(total_orders)::INTEGER AS orders
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
      GROUP BY date
      ORDER BY date
    ),
    monthly_trend AS (
      SELECT
        ms.month_year,
        COALESCE(SUM(mp.total_orders), 0)::INTEGER AS total_orders,
        COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0)::INTEGER AS active_riders,
        ROUND(
          COALESCE(SUM(mp.total_orders), 0)::NUMERIC
          / NULLIF(COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0), 0),
          2
        ) AS avg_orders_per_rider
      FROM (
        SELECT to_char((v_start - (gs * public._const_dashboard_one_month()))::DATE, public._const_dashboard_month_format()) AS month_year
        FROM generate_series(5, 0, -1) AS gs
      ) AS ms
      LEFT JOIN public.v_rider_monthly_performance AS mp
        ON mp.month_year = ms.month_year
      GROUP BY ms.month_year
      ORDER BY ms.month_year
    ),
    active_employees AS (
      SELECT COUNT(*)::INTEGER AS total
      FROM public.employees
      WHERE status = 'active'
    ),
    targets_summary AS (
      SELECT
        COALESCE(SUM(target_orders), 0)::INTEGER AS total_target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    alerts_source AS (
      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'declining'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.prev_total_orders >= 50
        AND cr.growth_pct <= -20

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'inactive_recently'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.total_orders > 0
        AND cr.last_active_date IS NOT NULL
        AND cr.last_active_date <= (v_effective_end - INTERVAL '3 day')::DATE

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'below_target'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.monthly_target_orders > 0
        AND cr.target_achievement_pct < 70

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'low_consistency'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.active_days >= 8
        AND cr.consistency_ratio < 0.5
    )
    SELECT jsonb_build_object(
      'monthYear', p_month_year,
      'effectiveEndDate', v_effective_end::TEXT,
      'leaderboardDate', COALESCE((SELECT date::TEXT FROM leaderboard_date), v_effective_end::TEXT),
      'summary', jsonb_build_object(
        'totalOrders', COALESCE((SELECT current_orders FROM month_comparison), 0),
        'activeRiders', COALESCE((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
        'activeEmployees', COALESCE((SELECT total FROM active_employees), 0),
        'avgOrdersPerRider', COALESCE((
          SELECT ROUND(
            COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
            / NULLIF((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
            2
          )
        ), 0),
        'topPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE top_rank = 1
        ),
        'lowPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE low_rank = 1
        ),
        'topPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders,
            'rank', rank_position
          )
          FROM current_ranked
          WHERE rank_position = 1
        ),
        'lowPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_ranked
          WHERE total_orders > 0
          ORDER BY total_orders ASC, employee_name
          LIMIT 1
        )
      ),
      'comparison', jsonb_build_object(
        'month', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END,
            'currentActiveDays', current_active_days,
            'previousActiveDays', previous_active_days,
            'activeDaysDelta', current_active_days - previous_active_days
          )
          FROM month_comparison
        ),
        'week', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END
          )
          FROM week_comparison
        )
      ),
      'targets', (
        SELECT jsonb_build_object(
          'totalTargetOrders', total_target_orders,
          'targetAchievementPct',
            CASE
              WHEN total_target_orders > 0 THEN
                ROUND((
                  COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
                  / total_target_orders::NUMERIC
                ) * 100, 2)
              ELSE 0
            END
        )
        FROM targets_summary
      ),
      'distribution', (
        SELECT jsonb_build_object(
          'excellent', excellent,
          'average', average,
          'weak', weak
        )
        FROM performance_distribution
      ),
      'ordersByApp', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'appId', app_id,
            'appName', app_name,
            'brandColor', brand_color,
            'textColor', text_color,
            'orders', total_orders,
            'riders', rider_count,
            'targetOrders', target_orders,
            'targetAchievementPct', target_achievement_pct,
            'previousOrders', previous_orders,
            'growthPct', growth_pct
          )
          ORDER BY total_orders DESC, app_name
        )
        FROM app_comparison
      ), '[]'::jsonb),
      'ordersByCity', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'city', city,
            'orders', orders
          )
          ORDER BY orders DESC, city
        )
        FROM orders_by_city
      ), '[]'::jsonb),
      'dailyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'date', date,
            'orders', orders
          )
          ORDER BY date
        )
        FROM daily_trend
      ), '[]'::jsonb),
      'monthlyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'monthYear', month_year,
            'totalOrders', total_orders,
            'activeRiders', active_riders,
            'avgOrdersPerRider', COALESCE(avg_orders_per_rider, 0)
          )
          ORDER BY month_year
        )
        FROM monthly_trend
      ), '[]'::jsonb),
      'rankings', jsonb_build_object(
        'topPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY rank_position
          )
          FROM (
            SELECT *
            FROM current_ranked
            ORDER BY rank_position
            LIMIT 10
          ) AS ranked_top
        ), '[]'::jsonb),
        'lowPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY total_orders ASC, employee_name
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE total_orders > 0
            ORDER BY total_orders ASC, employee_name
            LIMIT 10
          ) AS ranked_low
        ), '[]'::jsonb),
        'mostImproved', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct DESC, total_orders DESC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct > 0
            ORDER BY growth_pct DESC, total_orders DESC
            LIMIT 10
          ) AS ranked_improved
        ), '[]'::jsonb),
        'mostDeclined', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct ASC, total_orders ASC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct < 0
            ORDER BY growth_pct ASC, total_orders ASC
            LIMIT 10
          ) AS ranked_declined
        ), '[]'::jsonb)
      ),
      'alerts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'alertType', alert_type,
            'severity', severity,
            'totalOrders', total_orders,
            'activeDays', active_days,
            'growthPct', growth_pct,
            'lastActiveDate', last_active_date,
            'targetAchievementPct', target_achievement_pct,
            'consistencyRatio', consistency_ratio
          )
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
        )
        FROM (
          SELECT *
          FROM alerts_source
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
          LIMIT 12
        ) AS ranked_alerts
      ), '[]'::jsonb)
    )
  );
END;
$$;

-- Source: 20260410010000_performance_dashboard_rpcs.sql
CREATE OR REPLACE FUNCTION public._const_dashboard_month_format() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''YYYY-MM''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_date_format() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''YYYY-MM-DD''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_month_start_suffix() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''-01''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_one_month() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''1 month'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_one_day() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''1 day'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_six_days() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''6 day'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_text_color_default() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''#ffffff''::TEXT;'; /* NOSONAR */

CREATE OR REPLACE FUNCTION public._const_dashboard_trend_stable() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''stable''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_high() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''high''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_medium() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''medium''::TEXT;';

CREATE INDEX IF NOT EXISTS idx_daily_orders_perf_date_employee
  ON public.daily_orders(date, employee_id, app_id)
  WHERE orders_count > 0;

CREATE INDEX IF NOT EXISTS idx_salary_records_month_employee
  ON public.salary_records(month_year, employee_id);

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_effective_end DATE;
  v_prev_month TEXT;
  v_week_start DATE;
  v_prev_week_end DATE;
  v_prev_week_start DATE;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'hr')
      OR public.has_role(auth.uid(), 'finance')
      OR public.has_role(auth.uid(), 'operations')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  v_start := to_date(p_month_year || public._const_dashboard_month_start_suffix(), public._const_dashboard_date_format());
  v_end := (v_start + public._const_dashboard_one_month() - public._const_dashboard_one_day())::DATE;
  v_effective_end := LEAST(COALESCE(p_today, CURRENT_DATE), v_end);
  v_prev_month := to_char((v_start - public._const_dashboard_one_month())::DATE, public._const_dashboard_month_format());
  v_week_start := (v_effective_end - public._const_dashboard_six_days())::DATE;
  v_prev_week_end := (v_week_start - public._const_dashboard_one_day())::DATE;
  v_prev_week_start := (v_prev_week_end - public._const_dashboard_six_days())::DATE;

  RETURN (
    WITH current_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = p_month_year
    ),
    prev_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = v_prev_month
    ),
    current_ranked AS (
      SELECT
        cm.employee_id,
        cm.employee_name,
        cm.city,
        cm.month_year,
        cm.total_orders,
        cm.active_days,
        cm.avg_orders_per_day,
        cm.consistency_days,
        cm.consistency_ratio,
        cm.best_day_orders,
        cm.last_active_date,
        cm.monthly_target_orders,
        cm.daily_target_orders,
        cm.target_achievement_pct,
        ROW_NUMBER() OVER (
          ORDER BY cm.total_orders DESC, cm.avg_orders_per_day DESC, cm.employee_name
        ) AS rank_position,
        COALESCE(pm.total_orders, 0) AS prev_total_orders,
        COALESCE(pm.active_days, 0) AS prev_active_days,
        COALESCE(pm.avg_orders_per_day, 0) AS prev_avg_orders_per_day,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 THEN
            ROUND(((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) * 100, 2)
          WHEN cm.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) >= 0.05 THEN 'up'
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) <= -0.05 THEN 'down'
          ELSE public._const_dashboard_trend_stable()
        END AS trend_code
      FROM current_month AS cm
      LEFT JOIN prev_month AS pm
        ON pm.employee_id = cm.employee_id
    ),
    leaderboard_date AS MATERIALIZED (
      SELECT MAX(date) AS date
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
        AND total_orders > 0
    ),
    current_day_ranked AS (
      SELECT
        d.employee_id,
        d.employee_name,
        d.total_orders,
        ROW_NUMBER() OVER (ORDER BY d.total_orders DESC, d.employee_name) AS top_rank,
        ROW_NUMBER() OVER (ORDER BY d.total_orders ASC, d.employee_name) AS low_rank
      FROM public.v_rider_daily_performance AS d
      JOIN leaderboard_date AS ld
        ON ld.date = d.date
    ),
    app_meta AS (
      SELECT
        a.id,
        a.name,
        COALESCE(a.brand_color, '#2563eb') AS brand_color,
        COALESCE(a.text_color, public._const_dashboard_text_color_default()) AS text_color
      FROM public.apps AS a
      WHERE a.is_active IS TRUE
    ),
    orders_by_app AS (
      SELECT
        p.app_id,
        MAX(p.app_name) AS app_name,
        MAX(p.brand_color) AS brand_color,
        COALESCE(MAX(am.text_color), public._const_dashboard_text_color_default()) AS text_color,
        SUM(p.total_orders)::INTEGER AS total_orders,
        COUNT(DISTINCT p.employee_id)::INTEGER AS rider_count
      FROM public.v_rider_daily_platform_orders AS p
      LEFT JOIN app_meta AS am
        ON am.id = p.app_id
      WHERE p.date BETWEEN v_start AND v_effective_end
      GROUP BY p.app_id
    ),
    prev_orders_by_app AS (
      SELECT
        p.app_id,
        SUM(p.total_orders)::INTEGER AS total_orders
      FROM public.v_rider_daily_platform_orders AS p
      WHERE p.date BETWEEN (v_start - public._const_dashboard_one_month())::DATE AND (v_start - public._const_dashboard_one_day())::DATE
      GROUP BY p.app_id
    ),
    app_targets AS (
      SELECT app_id, COALESCE(target_orders, 0)::INTEGER AS target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    app_comparison AS (
      SELECT
        oba.app_id,
        oba.app_name,
        oba.brand_color,
        oba.text_color,
        oba.total_orders,
        oba.rider_count,
        COALESCE(at.target_orders, 0) AS target_orders,
        COALESCE(po.total_orders, 0) AS previous_orders,
        CASE
          WHEN COALESCE(po.total_orders, 0) > 0 THEN
            ROUND(((oba.total_orders - po.total_orders)::NUMERIC / po.total_orders::NUMERIC) * 100, 2)
          WHEN oba.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(at.target_orders, 0) > 0 THEN
            ROUND((oba.total_orders::NUMERIC / at.target_orders::NUMERIC) * 100, 2)
          ELSE 0
        END AS target_achievement_pct
      FROM orders_by_app AS oba
      LEFT JOIN prev_orders_by_app AS po
        ON po.app_id = oba.app_id
      LEFT JOIN app_targets AS at
        ON at.app_id = oba.app_id
    ),
    orders_by_city AS (
      SELECT
        COALESCE(city, 'unknown') AS city,
        SUM(total_orders)::INTEGER AS orders
      FROM current_month
      GROUP BY city
    ),
    team_avg AS (
      SELECT
        ROUND(AVG(total_orders)::NUMERIC, 2) AS avg_total_orders
      FROM current_month
    ),
    performance_distribution AS (
      SELECT
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS excellent,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 0.8
        )::INTEGER AS weak,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 0.8
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS average
      FROM current_ranked AS cr
      CROSS JOIN team_avg AS ta
    ),
    month_comparison AS (
      SELECT
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM current_month), 0) AS current_orders,
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM prev_month), 0) AS previous_orders,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM current_month), 0) AS current_active_days,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM prev_month), 0) AS previous_active_days
    ),
    week_comparison AS (
      SELECT
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_week_start AND v_effective_end
        ), 0) AS current_orders,
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_prev_week_start AND v_prev_week_end
        ), 0) AS previous_orders
    ),
    daily_trend AS (
      SELECT
        date::TEXT AS date,
        SUM(total_orders)::INTEGER AS orders
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
      GROUP BY date
      ORDER BY date
    ),
    monthly_trend AS (
      SELECT
        ms.month_year,
        COALESCE(SUM(mp.total_orders), 0)::INTEGER AS total_orders,
        COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0)::INTEGER AS active_riders,
        ROUND(
          COALESCE(SUM(mp.total_orders), 0)::NUMERIC
          / NULLIF(COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0), 0),
          2
        ) AS avg_orders_per_rider
      FROM (
        SELECT to_char((v_start - (gs * public._const_dashboard_one_month()))::DATE, public._const_dashboard_month_format()) AS month_year
        FROM generate_series(5, 0, -1) AS gs
      ) AS ms
      LEFT JOIN public.v_rider_monthly_performance AS mp
        ON mp.month_year = ms.month_year
      GROUP BY ms.month_year
      ORDER BY ms.month_year
    ),
    active_employees AS (
      SELECT COUNT(*)::INTEGER AS total
      FROM public.employees
      WHERE status = 'active'
    ),
    targets_summary AS (
      SELECT
        COALESCE(SUM(target_orders), 0)::INTEGER AS total_target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    alerts_source AS (
      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'declining'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.prev_total_orders >= 50
        AND cr.growth_pct <= -20

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'inactive_recently'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.total_orders > 0
        AND cr.last_active_date IS NOT NULL
        AND cr.last_active_date <= (v_effective_end - INTERVAL '3 day')::DATE

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'below_target'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.monthly_target_orders > 0
        AND cr.target_achievement_pct < 70

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'low_consistency'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.active_days >= 8
        AND cr.consistency_ratio < 0.5
    )
    SELECT jsonb_build_object(
      'monthYear', p_month_year,
      'effectiveEndDate', v_effective_end::TEXT,
      'leaderboardDate', COALESCE((SELECT date::TEXT FROM leaderboard_date), v_effective_end::TEXT),
      'summary', jsonb_build_object(
        'totalOrders', COALESCE((SELECT current_orders FROM month_comparison), 0),
        'activeRiders', COALESCE((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
        'activeEmployees', COALESCE((SELECT total FROM active_employees), 0),
        'avgOrdersPerRider', COALESCE((
          SELECT ROUND(
            COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
            / NULLIF((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
            2
          )
        ), 0),
        'topPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE top_rank = 1
        ),
        'lowPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE low_rank = 1
        ),
        'topPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders,
            'rank', rank_position
          )
          FROM current_ranked
          WHERE rank_position = 1
        ),
        'lowPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_ranked
          WHERE total_orders > 0
          ORDER BY total_orders ASC, employee_name
          LIMIT 1
        )
      ),
      'comparison', jsonb_build_object(
        'month', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END,
            'currentActiveDays', current_active_days,
            'previousActiveDays', previous_active_days,
            'activeDaysDelta', current_active_days - previous_active_days
          )
          FROM month_comparison
        ),
        'week', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END
          )
          FROM week_comparison
        )
      ),
      'targets', (
        SELECT jsonb_build_object(
          'totalTargetOrders', total_target_orders,
          'targetAchievementPct',
            CASE
              WHEN total_target_orders > 0 THEN
                ROUND((
                  COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
                  / total_target_orders::NUMERIC
                ) * 100, 2)
              ELSE 0
            END
        )
        FROM targets_summary
      ),
      'distribution', (
        SELECT jsonb_build_object(
          'excellent', excellent,
          'average', average,
          'weak', weak
        )
        FROM performance_distribution
      ),
      'ordersByApp', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'appId', app_id,
            'appName', app_name,
            'brandColor', brand_color,
            'textColor', text_color,
            'orders', total_orders,
            'riders', rider_count,
            'targetOrders', target_orders,
            'targetAchievementPct', target_achievement_pct,
            'previousOrders', previous_orders,
            'growthPct', growth_pct
          )
          ORDER BY total_orders DESC, app_name
        )
        FROM app_comparison
      ), '[]'::jsonb),
      'ordersByCity', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'city', city,
            'orders', orders
          )
          ORDER BY orders DESC, city
        )
        FROM orders_by_city
      ), '[]'::jsonb),
      'dailyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'date', date,
            'orders', orders
          )
          ORDER BY date
        )
        FROM daily_trend
      ), '[]'::jsonb),
      'monthlyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'monthYear', month_year,
            'totalOrders', total_orders,
            'activeRiders', active_riders,
            'avgOrdersPerRider', COALESCE(avg_orders_per_rider, 0)
          )
          ORDER BY month_year
        )
        FROM monthly_trend
      ), '[]'::jsonb),
      'rankings', jsonb_build_object(
        'topPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY rank_position
          )
          FROM (
            SELECT *
            FROM current_ranked
            ORDER BY rank_position
            LIMIT 10
          ) AS ranked_top
        ), '[]'::jsonb),
        'lowPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY total_orders ASC, employee_name
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE total_orders > 0
            ORDER BY total_orders ASC, employee_name
            LIMIT 10
          ) AS ranked_low
        ), '[]'::jsonb),
        'mostImproved', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct DESC, total_orders DESC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct > 0
            ORDER BY growth_pct DESC, total_orders DESC
            LIMIT 10
          ) AS ranked_improved
        ), '[]'::jsonb),
        'mostDeclined', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct ASC, total_orders ASC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct < 0
            ORDER BY growth_pct ASC, total_orders ASC
            LIMIT 10
          ) AS ranked_declined
        ), '[]'::jsonb)
      ),
      'alerts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'alertType', alert_type,
            'severity', severity,
            'totalOrders', total_orders,
            'activeDays', active_days,
            'growthPct', growth_pct,
            'lastActiveDate', last_active_date,
            'targetAchievementPct', target_achievement_pct,
            'consistencyRatio', consistency_ratio
          )
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
        )
        FROM (
          SELECT *
          FROM alerts_source
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
          LIMIT 12
        ) AS ranked_alerts
      ), '[]'::jsonb)
    )
  );
END;
$$;

-- Source: 20260410010000_performance_dashboard_rpcs.sql
CREATE OR REPLACE FUNCTION public._const_dashboard_month_start_suffix() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''-01''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_one_month() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''1 month'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_one_day() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''1 day'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_six_days() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''6 day'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_text_color_default() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''#ffffff''::TEXT;'; /* NOSONAR */

CREATE OR REPLACE FUNCTION public._const_dashboard_trend_stable() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''stable''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_high() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''high''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_medium() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''medium''::TEXT;';

CREATE INDEX IF NOT EXISTS idx_daily_orders_perf_date_employee
  ON public.daily_orders(date, employee_id, app_id)
  WHERE orders_count > 0;

CREATE INDEX IF NOT EXISTS idx_salary_records_month_employee
  ON public.salary_records(month_year, employee_id);

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_effective_end DATE;
  v_prev_month TEXT;
  v_week_start DATE;
  v_prev_week_end DATE;
  v_prev_week_start DATE;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'hr')
      OR public.has_role(auth.uid(), 'finance')
      OR public.has_role(auth.uid(), 'operations')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  v_start := to_date(p_month_year || public._const_dashboard_month_start_suffix(), public._const_dashboard_date_format());
  v_end := (v_start + public._const_dashboard_one_month() - public._const_dashboard_one_day())::DATE;
  v_effective_end := LEAST(COALESCE(p_today, CURRENT_DATE), v_end);
  v_prev_month := to_char((v_start - public._const_dashboard_one_month())::DATE, public._const_dashboard_month_format());
  v_week_start := (v_effective_end - public._const_dashboard_six_days())::DATE;
  v_prev_week_end := (v_week_start - public._const_dashboard_one_day())::DATE;
  v_prev_week_start := (v_prev_week_end - public._const_dashboard_six_days())::DATE;

  RETURN (
    WITH current_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = p_month_year
    ),
    prev_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = v_prev_month
    ),
    current_ranked AS (
      SELECT
        cm.employee_id,
        cm.employee_name,
        cm.city,
        cm.month_year,
        cm.total_orders,
        cm.active_days,
        cm.avg_orders_per_day,
        cm.consistency_days,
        cm.consistency_ratio,
        cm.best_day_orders,
        cm.last_active_date,
        cm.monthly_target_orders,
        cm.daily_target_orders,
        cm.target_achievement_pct,
        ROW_NUMBER() OVER (
          ORDER BY cm.total_orders DESC, cm.avg_orders_per_day DESC, cm.employee_name
        ) AS rank_position,
        COALESCE(pm.total_orders, 0) AS prev_total_orders,
        COALESCE(pm.active_days, 0) AS prev_active_days,
        COALESCE(pm.avg_orders_per_day, 0) AS prev_avg_orders_per_day,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 THEN
            ROUND(((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) * 100, 2)
          WHEN cm.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) >= 0.05 THEN 'up'
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) <= -0.05 THEN 'down'
          ELSE public._const_dashboard_trend_stable()
        END AS trend_code
      FROM current_month AS cm
      LEFT JOIN prev_month AS pm
        ON pm.employee_id = cm.employee_id
    ),
    leaderboard_date AS MATERIALIZED (
      SELECT MAX(date) AS date
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
        AND total_orders > 0
    ),
    current_day_ranked AS (
      SELECT
        d.employee_id,
        d.employee_name,
        d.total_orders,
        ROW_NUMBER() OVER (ORDER BY d.total_orders DESC, d.employee_name) AS top_rank,
        ROW_NUMBER() OVER (ORDER BY d.total_orders ASC, d.employee_name) AS low_rank
      FROM public.v_rider_daily_performance AS d
      JOIN leaderboard_date AS ld
        ON ld.date = d.date
    ),
    app_meta AS (
      SELECT
        a.id,
        a.name,
        COALESCE(a.brand_color, '#2563eb') AS brand_color,
        COALESCE(a.text_color, public._const_dashboard_text_color_default()) AS text_color
      FROM public.apps AS a
      WHERE a.is_active IS TRUE
    ),
    orders_by_app AS (
      SELECT
        p.app_id,
        MAX(p.app_name) AS app_name,
        MAX(p.brand_color) AS brand_color,
        COALESCE(MAX(am.text_color), public._const_dashboard_text_color_default()) AS text_color,
        SUM(p.total_orders)::INTEGER AS total_orders,
        COUNT(DISTINCT p.employee_id)::INTEGER AS rider_count
      FROM public.v_rider_daily_platform_orders AS p
      LEFT JOIN app_meta AS am
        ON am.id = p.app_id
      WHERE p.date BETWEEN v_start AND v_effective_end
      GROUP BY p.app_id
    ),
    prev_orders_by_app AS (
      SELECT
        p.app_id,
        SUM(p.total_orders)::INTEGER AS total_orders
      FROM public.v_rider_daily_platform_orders AS p
      WHERE p.date BETWEEN (v_start - public._const_dashboard_one_month())::DATE AND (v_start - public._const_dashboard_one_day())::DATE
      GROUP BY p.app_id
    ),
    app_targets AS (
      SELECT app_id, COALESCE(target_orders, 0)::INTEGER AS target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    app_comparison AS (
      SELECT
        oba.app_id,
        oba.app_name,
        oba.brand_color,
        oba.text_color,
        oba.total_orders,
        oba.rider_count,
        COALESCE(at.target_orders, 0) AS target_orders,
        COALESCE(po.total_orders, 0) AS previous_orders,
        CASE
          WHEN COALESCE(po.total_orders, 0) > 0 THEN
            ROUND(((oba.total_orders - po.total_orders)::NUMERIC / po.total_orders::NUMERIC) * 100, 2)
          WHEN oba.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(at.target_orders, 0) > 0 THEN
            ROUND((oba.total_orders::NUMERIC / at.target_orders::NUMERIC) * 100, 2)
          ELSE 0
        END AS target_achievement_pct
      FROM orders_by_app AS oba
      LEFT JOIN prev_orders_by_app AS po
        ON po.app_id = oba.app_id
      LEFT JOIN app_targets AS at
        ON at.app_id = oba.app_id
    ),
    orders_by_city AS (
      SELECT
        COALESCE(city, 'unknown') AS city,
        SUM(total_orders)::INTEGER AS orders
      FROM current_month
      GROUP BY city
    ),
    team_avg AS (
      SELECT
        ROUND(AVG(total_orders)::NUMERIC, 2) AS avg_total_orders
      FROM current_month
    ),
    performance_distribution AS (
      SELECT
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS excellent,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 0.8
        )::INTEGER AS weak,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 0.8
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS average
      FROM current_ranked AS cr
      CROSS JOIN team_avg AS ta
    ),
    month_comparison AS (
      SELECT
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM current_month), 0) AS current_orders,
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM prev_month), 0) AS previous_orders,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM current_month), 0) AS current_active_days,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM prev_month), 0) AS previous_active_days
    ),
    week_comparison AS (
      SELECT
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_week_start AND v_effective_end
        ), 0) AS current_orders,
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_prev_week_start AND v_prev_week_end
        ), 0) AS previous_orders
    ),
    daily_trend AS (
      SELECT
        date::TEXT AS date,
        SUM(total_orders)::INTEGER AS orders
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
      GROUP BY date
      ORDER BY date
    ),
    monthly_trend AS (
      SELECT
        ms.month_year,
        COALESCE(SUM(mp.total_orders), 0)::INTEGER AS total_orders,
        COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0)::INTEGER AS active_riders,
        ROUND(
          COALESCE(SUM(mp.total_orders), 0)::NUMERIC
          / NULLIF(COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0), 0),
          2
        ) AS avg_orders_per_rider
      FROM (
        SELECT to_char((v_start - (gs * public._const_dashboard_one_month()))::DATE, public._const_dashboard_month_format()) AS month_year
        FROM generate_series(5, 0, -1) AS gs
      ) AS ms
      LEFT JOIN public.v_rider_monthly_performance AS mp
        ON mp.month_year = ms.month_year
      GROUP BY ms.month_year
      ORDER BY ms.month_year
    ),
    active_employees AS (
      SELECT COUNT(*)::INTEGER AS total
      FROM public.employees
      WHERE status = 'active'
    ),
    targets_summary AS (
      SELECT
        COALESCE(SUM(target_orders), 0)::INTEGER AS total_target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    alerts_source AS (
      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'declining'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.prev_total_orders >= 50
        AND cr.growth_pct <= -20

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'inactive_recently'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.total_orders > 0
        AND cr.last_active_date IS NOT NULL
        AND cr.last_active_date <= (v_effective_end - INTERVAL '3 day')::DATE

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'below_target'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.monthly_target_orders > 0
        AND cr.target_achievement_pct < 70

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'low_consistency'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.active_days >= 8
        AND cr.consistency_ratio < 0.5
    )
    SELECT jsonb_build_object(
      'monthYear', p_month_year,
      'effectiveEndDate', v_effective_end::TEXT,
      'leaderboardDate', COALESCE((SELECT date::TEXT FROM leaderboard_date), v_effective_end::TEXT),
      'summary', jsonb_build_object(
        'totalOrders', COALESCE((SELECT current_orders FROM month_comparison), 0),
        'activeRiders', COALESCE((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
        'activeEmployees', COALESCE((SELECT total FROM active_employees), 0),
        'avgOrdersPerRider', COALESCE((
          SELECT ROUND(
            COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
            / NULLIF((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
            2
          )
        ), 0),
        'topPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE top_rank = 1
        ),
        'lowPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE low_rank = 1
        ),
        'topPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders,
            'rank', rank_position
          )
          FROM current_ranked
          WHERE rank_position = 1
        ),
        'lowPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_ranked
          WHERE total_orders > 0
          ORDER BY total_orders ASC, employee_name
          LIMIT 1
        )
      ),
      'comparison', jsonb_build_object(
        'month', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END,
            'currentActiveDays', current_active_days,
            'previousActiveDays', previous_active_days,
            'activeDaysDelta', current_active_days - previous_active_days
          )
          FROM month_comparison
        ),
        'week', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END
          )
          FROM week_comparison
        )
      ),
      'targets', (
        SELECT jsonb_build_object(
          'totalTargetOrders', total_target_orders,
          'targetAchievementPct',
            CASE
              WHEN total_target_orders > 0 THEN
                ROUND((
                  COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
                  / total_target_orders::NUMERIC
                ) * 100, 2)
              ELSE 0
            END
        )
        FROM targets_summary
      ),
      'distribution', (
        SELECT jsonb_build_object(
          'excellent', excellent,
          'average', average,
          'weak', weak
        )
        FROM performance_distribution
      ),
      'ordersByApp', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'appId', app_id,
            'appName', app_name,
            'brandColor', brand_color,
            'textColor', text_color,
            'orders', total_orders,
            'riders', rider_count,
            'targetOrders', target_orders,
            'targetAchievementPct', target_achievement_pct,
            'previousOrders', previous_orders,
            'growthPct', growth_pct
          )
          ORDER BY total_orders DESC, app_name
        )
        FROM app_comparison
      ), '[]'::jsonb),
      'ordersByCity', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'city', city,
            'orders', orders
          )
          ORDER BY orders DESC, city
        )
        FROM orders_by_city
      ), '[]'::jsonb),
      'dailyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'date', date,
            'orders', orders
          )
          ORDER BY date
        )
        FROM daily_trend
      ), '[]'::jsonb),
      'monthlyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'monthYear', month_year,
            'totalOrders', total_orders,
            'activeRiders', active_riders,
            'avgOrdersPerRider', COALESCE(avg_orders_per_rider, 0)
          )
          ORDER BY month_year
        )
        FROM monthly_trend
      ), '[]'::jsonb),
      'rankings', jsonb_build_object(
        'topPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY rank_position
          )
          FROM (
            SELECT *
            FROM current_ranked
            ORDER BY rank_position
            LIMIT 10
          ) AS ranked_top
        ), '[]'::jsonb),
        'lowPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY total_orders ASC, employee_name
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE total_orders > 0
            ORDER BY total_orders ASC, employee_name
            LIMIT 10
          ) AS ranked_low
        ), '[]'::jsonb),
        'mostImproved', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct DESC, total_orders DESC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct > 0
            ORDER BY growth_pct DESC, total_orders DESC
            LIMIT 10
          ) AS ranked_improved
        ), '[]'::jsonb),
        'mostDeclined', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct ASC, total_orders ASC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct < 0
            ORDER BY growth_pct ASC, total_orders ASC
            LIMIT 10
          ) AS ranked_declined
        ), '[]'::jsonb)
      ),
      'alerts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'alertType', alert_type,
            'severity', severity,
            'totalOrders', total_orders,
            'activeDays', active_days,
            'growthPct', growth_pct,
            'lastActiveDate', last_active_date,
            'targetAchievementPct', target_achievement_pct,
            'consistencyRatio', consistency_ratio
          )
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
        )
        FROM (
          SELECT *
          FROM alerts_source
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
          LIMIT 12
        ) AS ranked_alerts
      ), '[]'::jsonb)
    )
  );
END;
$$;

-- Source: 20260410010000_performance_dashboard_rpcs.sql
CREATE OR REPLACE FUNCTION public._const_dashboard_one_day() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''1 day'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_six_days() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''6 day'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_text_color_default() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''#ffffff''::TEXT;'; /* NOSONAR */

CREATE OR REPLACE FUNCTION public._const_dashboard_trend_stable() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''stable''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_high() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''high''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_medium() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''medium''::TEXT;';

CREATE INDEX IF NOT EXISTS idx_daily_orders_perf_date_employee
  ON public.daily_orders(date, employee_id, app_id)
  WHERE orders_count > 0;

CREATE INDEX IF NOT EXISTS idx_salary_records_month_employee
  ON public.salary_records(month_year, employee_id);

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_effective_end DATE;
  v_prev_month TEXT;
  v_week_start DATE;
  v_prev_week_end DATE;
  v_prev_week_start DATE;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'hr')
      OR public.has_role(auth.uid(), 'finance')
      OR public.has_role(auth.uid(), 'operations')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  v_start := to_date(p_month_year || public._const_dashboard_month_start_suffix(), public._const_dashboard_date_format());
  v_end := (v_start + public._const_dashboard_one_month() - public._const_dashboard_one_day())::DATE;
  v_effective_end := LEAST(COALESCE(p_today, CURRENT_DATE), v_end);
  v_prev_month := to_char((v_start - public._const_dashboard_one_month())::DATE, public._const_dashboard_month_format());
  v_week_start := (v_effective_end - public._const_dashboard_six_days())::DATE;
  v_prev_week_end := (v_week_start - public._const_dashboard_one_day())::DATE;
  v_prev_week_start := (v_prev_week_end - public._const_dashboard_six_days())::DATE;

  RETURN (
    WITH current_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = p_month_year
    ),
    prev_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = v_prev_month
    ),
    current_ranked AS (
      SELECT
        cm.employee_id,
        cm.employee_name,
        cm.city,
        cm.month_year,
        cm.total_orders,
        cm.active_days,
        cm.avg_orders_per_day,
        cm.consistency_days,
        cm.consistency_ratio,
        cm.best_day_orders,
        cm.last_active_date,
        cm.monthly_target_orders,
        cm.daily_target_orders,
        cm.target_achievement_pct,
        ROW_NUMBER() OVER (
          ORDER BY cm.total_orders DESC, cm.avg_orders_per_day DESC, cm.employee_name
        ) AS rank_position,
        COALESCE(pm.total_orders, 0) AS prev_total_orders,
        COALESCE(pm.active_days, 0) AS prev_active_days,
        COALESCE(pm.avg_orders_per_day, 0) AS prev_avg_orders_per_day,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 THEN
            ROUND(((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) * 100, 2)
          WHEN cm.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) >= 0.05 THEN 'up'
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) <= -0.05 THEN 'down'
          ELSE public._const_dashboard_trend_stable()
        END AS trend_code
      FROM current_month AS cm
      LEFT JOIN prev_month AS pm
        ON pm.employee_id = cm.employee_id
    ),
    leaderboard_date AS MATERIALIZED (
      SELECT MAX(date) AS date
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
        AND total_orders > 0
    ),
    current_day_ranked AS (
      SELECT
        d.employee_id,
        d.employee_name,
        d.total_orders,
        ROW_NUMBER() OVER (ORDER BY d.total_orders DESC, d.employee_name) AS top_rank,
        ROW_NUMBER() OVER (ORDER BY d.total_orders ASC, d.employee_name) AS low_rank
      FROM public.v_rider_daily_performance AS d
      JOIN leaderboard_date AS ld
        ON ld.date = d.date
    ),
    app_meta AS (
      SELECT
        a.id,
        a.name,
        COALESCE(a.brand_color, '#2563eb') AS brand_color,
        COALESCE(a.text_color, public._const_dashboard_text_color_default()) AS text_color
      FROM public.apps AS a
      WHERE a.is_active IS TRUE
    ),
    orders_by_app AS (
      SELECT
        p.app_id,
        MAX(p.app_name) AS app_name,
        MAX(p.brand_color) AS brand_color,
        COALESCE(MAX(am.text_color), public._const_dashboard_text_color_default()) AS text_color,
        SUM(p.total_orders)::INTEGER AS total_orders,
        COUNT(DISTINCT p.employee_id)::INTEGER AS rider_count
      FROM public.v_rider_daily_platform_orders AS p
      LEFT JOIN app_meta AS am
        ON am.id = p.app_id
      WHERE p.date BETWEEN v_start AND v_effective_end
      GROUP BY p.app_id
    ),
    prev_orders_by_app AS (
      SELECT
        p.app_id,
        SUM(p.total_orders)::INTEGER AS total_orders
      FROM public.v_rider_daily_platform_orders AS p
      WHERE p.date BETWEEN (v_start - public._const_dashboard_one_month())::DATE AND (v_start - public._const_dashboard_one_day())::DATE
      GROUP BY p.app_id
    ),
    app_targets AS (
      SELECT app_id, COALESCE(target_orders, 0)::INTEGER AS target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    app_comparison AS (
      SELECT
        oba.app_id,
        oba.app_name,
        oba.brand_color,
        oba.text_color,
        oba.total_orders,
        oba.rider_count,
        COALESCE(at.target_orders, 0) AS target_orders,
        COALESCE(po.total_orders, 0) AS previous_orders,
        CASE
          WHEN COALESCE(po.total_orders, 0) > 0 THEN
            ROUND(((oba.total_orders - po.total_orders)::NUMERIC / po.total_orders::NUMERIC) * 100, 2)
          WHEN oba.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(at.target_orders, 0) > 0 THEN
            ROUND((oba.total_orders::NUMERIC / at.target_orders::NUMERIC) * 100, 2)
          ELSE 0
        END AS target_achievement_pct
      FROM orders_by_app AS oba
      LEFT JOIN prev_orders_by_app AS po
        ON po.app_id = oba.app_id
      LEFT JOIN app_targets AS at
        ON at.app_id = oba.app_id
    ),
    orders_by_city AS (
      SELECT
        COALESCE(city, 'unknown') AS city,
        SUM(total_orders)::INTEGER AS orders
      FROM current_month
      GROUP BY city
    ),
    team_avg AS (
      SELECT
        ROUND(AVG(total_orders)::NUMERIC, 2) AS avg_total_orders
      FROM current_month
    ),
    performance_distribution AS (
      SELECT
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS excellent,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 0.8
        )::INTEGER AS weak,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 0.8
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS average
      FROM current_ranked AS cr
      CROSS JOIN team_avg AS ta
    ),
    month_comparison AS (
      SELECT
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM current_month), 0) AS current_orders,
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM prev_month), 0) AS previous_orders,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM current_month), 0) AS current_active_days,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM prev_month), 0) AS previous_active_days
    ),
    week_comparison AS (
      SELECT
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_week_start AND v_effective_end
        ), 0) AS current_orders,
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_prev_week_start AND v_prev_week_end
        ), 0) AS previous_orders
    ),
    daily_trend AS (
      SELECT
        date::TEXT AS date,
        SUM(total_orders)::INTEGER AS orders
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
      GROUP BY date
      ORDER BY date
    ),
    monthly_trend AS (
      SELECT
        ms.month_year,
        COALESCE(SUM(mp.total_orders), 0)::INTEGER AS total_orders,
        COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0)::INTEGER AS active_riders,
        ROUND(
          COALESCE(SUM(mp.total_orders), 0)::NUMERIC
          / NULLIF(COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0), 0),
          2
        ) AS avg_orders_per_rider
      FROM (
        SELECT to_char((v_start - (gs * public._const_dashboard_one_month()))::DATE, public._const_dashboard_month_format()) AS month_year
        FROM generate_series(5, 0, -1) AS gs
      ) AS ms
      LEFT JOIN public.v_rider_monthly_performance AS mp
        ON mp.month_year = ms.month_year
      GROUP BY ms.month_year
      ORDER BY ms.month_year
    ),
    active_employees AS (
      SELECT COUNT(*)::INTEGER AS total
      FROM public.employees
      WHERE status = 'active'
    ),
    targets_summary AS (
      SELECT
        COALESCE(SUM(target_orders), 0)::INTEGER AS total_target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    alerts_source AS (
      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'declining'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.prev_total_orders >= 50
        AND cr.growth_pct <= -20

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'inactive_recently'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.total_orders > 0
        AND cr.last_active_date IS NOT NULL
        AND cr.last_active_date <= (v_effective_end - INTERVAL '3 day')::DATE

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'below_target'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.monthly_target_orders > 0
        AND cr.target_achievement_pct < 70

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'low_consistency'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.active_days >= 8
        AND cr.consistency_ratio < 0.5
    )
    SELECT jsonb_build_object(
      'monthYear', p_month_year,
      'effectiveEndDate', v_effective_end::TEXT,
      'leaderboardDate', COALESCE((SELECT date::TEXT FROM leaderboard_date), v_effective_end::TEXT),
      'summary', jsonb_build_object(
        'totalOrders', COALESCE((SELECT current_orders FROM month_comparison), 0),
        'activeRiders', COALESCE((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
        'activeEmployees', COALESCE((SELECT total FROM active_employees), 0),
        'avgOrdersPerRider', COALESCE((
          SELECT ROUND(
            COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
            / NULLIF((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
            2
          )
        ), 0),
        'topPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE top_rank = 1
        ),
        'lowPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE low_rank = 1
        ),
        'topPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders,
            'rank', rank_position
          )
          FROM current_ranked
          WHERE rank_position = 1
        ),
        'lowPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_ranked
          WHERE total_orders > 0
          ORDER BY total_orders ASC, employee_name
          LIMIT 1
        )
      ),
      'comparison', jsonb_build_object(
        'month', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END,
            'currentActiveDays', current_active_days,
            'previousActiveDays', previous_active_days,
            'activeDaysDelta', current_active_days - previous_active_days
          )
          FROM month_comparison
        ),
        'week', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END
          )
          FROM week_comparison
        )
      ),
      'targets', (
        SELECT jsonb_build_object(
          'totalTargetOrders', total_target_orders,
          'targetAchievementPct',
            CASE
              WHEN total_target_orders > 0 THEN
                ROUND((
                  COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
                  / total_target_orders::NUMERIC
                ) * 100, 2)
              ELSE 0
            END
        )
        FROM targets_summary
      ),
      'distribution', (
        SELECT jsonb_build_object(
          'excellent', excellent,
          'average', average,
          'weak', weak
        )
        FROM performance_distribution
      ),
      'ordersByApp', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'appId', app_id,
            'appName', app_name,
            'brandColor', brand_color,
            'textColor', text_color,
            'orders', total_orders,
            'riders', rider_count,
            'targetOrders', target_orders,
            'targetAchievementPct', target_achievement_pct,
            'previousOrders', previous_orders,
            'growthPct', growth_pct
          )
          ORDER BY total_orders DESC, app_name
        )
        FROM app_comparison
      ), '[]'::jsonb),
      'ordersByCity', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'city', city,
            'orders', orders
          )
          ORDER BY orders DESC, city
        )
        FROM orders_by_city
      ), '[]'::jsonb),
      'dailyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'date', date,
            'orders', orders
          )
          ORDER BY date
        )
        FROM daily_trend
      ), '[]'::jsonb),
      'monthlyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'monthYear', month_year,
            'totalOrders', total_orders,
            'activeRiders', active_riders,
            'avgOrdersPerRider', COALESCE(avg_orders_per_rider, 0)
          )
          ORDER BY month_year
        )
        FROM monthly_trend
      ), '[]'::jsonb),
      'rankings', jsonb_build_object(
        'topPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY rank_position
          )
          FROM (
            SELECT *
            FROM current_ranked
            ORDER BY rank_position
            LIMIT 10
          ) AS ranked_top
        ), '[]'::jsonb),
        'lowPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY total_orders ASC, employee_name
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE total_orders > 0
            ORDER BY total_orders ASC, employee_name
            LIMIT 10
          ) AS ranked_low
        ), '[]'::jsonb),
        'mostImproved', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct DESC, total_orders DESC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct > 0
            ORDER BY growth_pct DESC, total_orders DESC
            LIMIT 10
          ) AS ranked_improved
        ), '[]'::jsonb),
        'mostDeclined', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct ASC, total_orders ASC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct < 0
            ORDER BY growth_pct ASC, total_orders ASC
            LIMIT 10
          ) AS ranked_declined
        ), '[]'::jsonb)
      ),
      'alerts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'alertType', alert_type,
            'severity', severity,
            'totalOrders', total_orders,
            'activeDays', active_days,
            'growthPct', growth_pct,
            'lastActiveDate', last_active_date,
            'targetAchievementPct', target_achievement_pct,
            'consistencyRatio', consistency_ratio
          )
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
        )
        FROM (
          SELECT *
          FROM alerts_source
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
          LIMIT 12
        ) AS ranked_alerts
      ), '[]'::jsonb)
    )
  );
END;
$$;

-- Source: 20260410010000_performance_dashboard_rpcs.sql
CREATE OR REPLACE FUNCTION public._const_dashboard_one_month() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''1 month'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_one_day() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''1 day'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_six_days() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''6 day'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_text_color_default() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''#ffffff''::TEXT;'; /* NOSONAR */

CREATE OR REPLACE FUNCTION public._const_dashboard_trend_stable() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''stable''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_high() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''high''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_medium() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''medium''::TEXT;';

CREATE INDEX IF NOT EXISTS idx_daily_orders_perf_date_employee
  ON public.daily_orders(date, employee_id, app_id)
  WHERE orders_count > 0;

CREATE INDEX IF NOT EXISTS idx_salary_records_month_employee
  ON public.salary_records(month_year, employee_id);

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_effective_end DATE;
  v_prev_month TEXT;
  v_week_start DATE;
  v_prev_week_end DATE;
  v_prev_week_start DATE;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'hr')
      OR public.has_role(auth.uid(), 'finance')
      OR public.has_role(auth.uid(), 'operations')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  v_start := to_date(p_month_year || public._const_dashboard_month_start_suffix(), public._const_dashboard_date_format());
  v_end := (v_start + public._const_dashboard_one_month() - public._const_dashboard_one_day())::DATE;
  v_effective_end := LEAST(COALESCE(p_today, CURRENT_DATE), v_end);
  v_prev_month := to_char((v_start - public._const_dashboard_one_month())::DATE, public._const_dashboard_month_format());
  v_week_start := (v_effective_end - public._const_dashboard_six_days())::DATE;
  v_prev_week_end := (v_week_start - public._const_dashboard_one_day())::DATE;
  v_prev_week_start := (v_prev_week_end - public._const_dashboard_six_days())::DATE;

  RETURN (
    WITH current_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = p_month_year
    ),
    prev_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = v_prev_month
    ),
    current_ranked AS (
      SELECT
        cm.employee_id,
        cm.employee_name,
        cm.city,
        cm.month_year,
        cm.total_orders,
        cm.active_days,
        cm.avg_orders_per_day,
        cm.consistency_days,
        cm.consistency_ratio,
        cm.best_day_orders,
        cm.last_active_date,
        cm.monthly_target_orders,
        cm.daily_target_orders,
        cm.target_achievement_pct,
        ROW_NUMBER() OVER (
          ORDER BY cm.total_orders DESC, cm.avg_orders_per_day DESC, cm.employee_name
        ) AS rank_position,
        COALESCE(pm.total_orders, 0) AS prev_total_orders,
        COALESCE(pm.active_days, 0) AS prev_active_days,
        COALESCE(pm.avg_orders_per_day, 0) AS prev_avg_orders_per_day,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 THEN
            ROUND(((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) * 100, 2)
          WHEN cm.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) >= 0.05 THEN 'up'
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) <= -0.05 THEN 'down'
          ELSE public._const_dashboard_trend_stable()
        END AS trend_code
      FROM current_month AS cm
      LEFT JOIN prev_month AS pm
        ON pm.employee_id = cm.employee_id
    ),
    leaderboard_date AS MATERIALIZED (
      SELECT MAX(date) AS date
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
        AND total_orders > 0
    ),
    current_day_ranked AS (
      SELECT
        d.employee_id,
        d.employee_name,
        d.total_orders,
        ROW_NUMBER() OVER (ORDER BY d.total_orders DESC, d.employee_name) AS top_rank,
        ROW_NUMBER() OVER (ORDER BY d.total_orders ASC, d.employee_name) AS low_rank
      FROM public.v_rider_daily_performance AS d
      JOIN leaderboard_date AS ld
        ON ld.date = d.date
    ),
    app_meta AS (
      SELECT
        a.id,
        a.name,
        COALESCE(a.brand_color, '#2563eb') AS brand_color,
        COALESCE(a.text_color, public._const_dashboard_text_color_default()) AS text_color
      FROM public.apps AS a
      WHERE a.is_active IS TRUE
    ),
    orders_by_app AS (
      SELECT
        p.app_id,
        MAX(p.app_name) AS app_name,
        MAX(p.brand_color) AS brand_color,
        COALESCE(MAX(am.text_color), public._const_dashboard_text_color_default()) AS text_color,
        SUM(p.total_orders)::INTEGER AS total_orders,
        COUNT(DISTINCT p.employee_id)::INTEGER AS rider_count
      FROM public.v_rider_daily_platform_orders AS p
      LEFT JOIN app_meta AS am
        ON am.id = p.app_id
      WHERE p.date BETWEEN v_start AND v_effective_end
      GROUP BY p.app_id
    ),
    prev_orders_by_app AS (
      SELECT
        p.app_id,
        SUM(p.total_orders)::INTEGER AS total_orders
      FROM public.v_rider_daily_platform_orders AS p
      WHERE p.date BETWEEN (v_start - public._const_dashboard_one_month())::DATE AND (v_start - public._const_dashboard_one_day())::DATE
      GROUP BY p.app_id
    ),
    app_targets AS (
      SELECT app_id, COALESCE(target_orders, 0)::INTEGER AS target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    app_comparison AS (
      SELECT
        oba.app_id,
        oba.app_name,
        oba.brand_color,
        oba.text_color,
        oba.total_orders,
        oba.rider_count,
        COALESCE(at.target_orders, 0) AS target_orders,
        COALESCE(po.total_orders, 0) AS previous_orders,
        CASE
          WHEN COALESCE(po.total_orders, 0) > 0 THEN
            ROUND(((oba.total_orders - po.total_orders)::NUMERIC / po.total_orders::NUMERIC) * 100, 2)
          WHEN oba.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(at.target_orders, 0) > 0 THEN
            ROUND((oba.total_orders::NUMERIC / at.target_orders::NUMERIC) * 100, 2)
          ELSE 0
        END AS target_achievement_pct
      FROM orders_by_app AS oba
      LEFT JOIN prev_orders_by_app AS po
        ON po.app_id = oba.app_id
      LEFT JOIN app_targets AS at
        ON at.app_id = oba.app_id
    ),
    orders_by_city AS (
      SELECT
        COALESCE(city, 'unknown') AS city,
        SUM(total_orders)::INTEGER AS orders
      FROM current_month
      GROUP BY city
    ),
    team_avg AS (
      SELECT
        ROUND(AVG(total_orders)::NUMERIC, 2) AS avg_total_orders
      FROM current_month
    ),
    performance_distribution AS (
      SELECT
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS excellent,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 0.8
        )::INTEGER AS weak,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 0.8
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS average
      FROM current_ranked AS cr
      CROSS JOIN team_avg AS ta
    ),
    month_comparison AS (
      SELECT
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM current_month), 0) AS current_orders,
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM prev_month), 0) AS previous_orders,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM current_month), 0) AS current_active_days,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM prev_month), 0) AS previous_active_days
    ),
    week_comparison AS (
      SELECT
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_week_start AND v_effective_end
        ), 0) AS current_orders,
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_prev_week_start AND v_prev_week_end
        ), 0) AS previous_orders
    ),
    daily_trend AS (
      SELECT
        date::TEXT AS date,
        SUM(total_orders)::INTEGER AS orders
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
      GROUP BY date
      ORDER BY date
    ),
    monthly_trend AS (
      SELECT
        ms.month_year,
        COALESCE(SUM(mp.total_orders), 0)::INTEGER AS total_orders,
        COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0)::INTEGER AS active_riders,
        ROUND(
          COALESCE(SUM(mp.total_orders), 0)::NUMERIC
          / NULLIF(COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0), 0),
          2
        ) AS avg_orders_per_rider
      FROM (
        SELECT to_char((v_start - (gs * public._const_dashboard_one_month()))::DATE, public._const_dashboard_month_format()) AS month_year
        FROM generate_series(5, 0, -1) AS gs
      ) AS ms
      LEFT JOIN public.v_rider_monthly_performance AS mp
        ON mp.month_year = ms.month_year
      GROUP BY ms.month_year
      ORDER BY ms.month_year
    ),
    active_employees AS (
      SELECT COUNT(*)::INTEGER AS total
      FROM public.employees
      WHERE status = 'active'
    ),
    targets_summary AS (
      SELECT
        COALESCE(SUM(target_orders), 0)::INTEGER AS total_target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    alerts_source AS (
      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'declining'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.prev_total_orders >= 50
        AND cr.growth_pct <= -20

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'inactive_recently'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.total_orders > 0
        AND cr.last_active_date IS NOT NULL
        AND cr.last_active_date <= (v_effective_end - INTERVAL '3 day')::DATE

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'below_target'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.monthly_target_orders > 0
        AND cr.target_achievement_pct < 70

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'low_consistency'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.active_days >= 8
        AND cr.consistency_ratio < 0.5
    )
    SELECT jsonb_build_object(
      'monthYear', p_month_year,
      'effectiveEndDate', v_effective_end::TEXT,
      'leaderboardDate', COALESCE((SELECT date::TEXT FROM leaderboard_date), v_effective_end::TEXT),
      'summary', jsonb_build_object(
        'totalOrders', COALESCE((SELECT current_orders FROM month_comparison), 0),
        'activeRiders', COALESCE((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
        'activeEmployees', COALESCE((SELECT total FROM active_employees), 0),
        'avgOrdersPerRider', COALESCE((
          SELECT ROUND(
            COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
            / NULLIF((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
            2
          )
        ), 0),
        'topPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE top_rank = 1
        ),
        'lowPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE low_rank = 1
        ),
        'topPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders,
            'rank', rank_position
          )
          FROM current_ranked
          WHERE rank_position = 1
        ),
        'lowPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_ranked
          WHERE total_orders > 0
          ORDER BY total_orders ASC, employee_name
          LIMIT 1
        )
      ),
      'comparison', jsonb_build_object(
        'month', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END,
            'currentActiveDays', current_active_days,
            'previousActiveDays', previous_active_days,
            'activeDaysDelta', current_active_days - previous_active_days
          )
          FROM month_comparison
        ),
        'week', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END
          )
          FROM week_comparison
        )
      ),
      'targets', (
        SELECT jsonb_build_object(
          'totalTargetOrders', total_target_orders,
          'targetAchievementPct',
            CASE
              WHEN total_target_orders > 0 THEN
                ROUND((
                  COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
                  / total_target_orders::NUMERIC
                ) * 100, 2)
              ELSE 0
            END
        )
        FROM targets_summary
      ),
      'distribution', (
        SELECT jsonb_build_object(
          'excellent', excellent,
          'average', average,
          'weak', weak
        )
        FROM performance_distribution
      ),
      'ordersByApp', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'appId', app_id,
            'appName', app_name,
            'brandColor', brand_color,
            'textColor', text_color,
            'orders', total_orders,
            'riders', rider_count,
            'targetOrders', target_orders,
            'targetAchievementPct', target_achievement_pct,
            'previousOrders', previous_orders,
            'growthPct', growth_pct
          )
          ORDER BY total_orders DESC, app_name
        )
        FROM app_comparison
      ), '[]'::jsonb),
      'ordersByCity', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'city', city,
            'orders', orders
          )
          ORDER BY orders DESC, city
        )
        FROM orders_by_city
      ), '[]'::jsonb),
      'dailyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'date', date,
            'orders', orders
          )
          ORDER BY date
        )
        FROM daily_trend
      ), '[]'::jsonb),
      'monthlyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'monthYear', month_year,
            'totalOrders', total_orders,
            'activeRiders', active_riders,
            'avgOrdersPerRider', COALESCE(avg_orders_per_rider, 0)
          )
          ORDER BY month_year
        )
        FROM monthly_trend
      ), '[]'::jsonb),
      'rankings', jsonb_build_object(
        'topPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY rank_position
          )
          FROM (
            SELECT *
            FROM current_ranked
            ORDER BY rank_position
            LIMIT 10
          ) AS ranked_top
        ), '[]'::jsonb),
        'lowPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY total_orders ASC, employee_name
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE total_orders > 0
            ORDER BY total_orders ASC, employee_name
            LIMIT 10
          ) AS ranked_low
        ), '[]'::jsonb),
        'mostImproved', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct DESC, total_orders DESC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct > 0
            ORDER BY growth_pct DESC, total_orders DESC
            LIMIT 10
          ) AS ranked_improved
        ), '[]'::jsonb),
        'mostDeclined', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct ASC, total_orders ASC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct < 0
            ORDER BY growth_pct ASC, total_orders ASC
            LIMIT 10
          ) AS ranked_declined
        ), '[]'::jsonb)
      ),
      'alerts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'alertType', alert_type,
            'severity', severity,
            'totalOrders', total_orders,
            'activeDays', active_days,
            'growthPct', growth_pct,
            'lastActiveDate', last_active_date,
            'targetAchievementPct', target_achievement_pct,
            'consistencyRatio', consistency_ratio
          )
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
        )
        FROM (
          SELECT *
          FROM alerts_source
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
          LIMIT 12
        ) AS ranked_alerts
      ), '[]'::jsonb)
    )
  );
END;
$$;

-- Source: 20260410010000_performance_dashboard_rpcs.sql
CREATE OR REPLACE FUNCTION public._const_dashboard_six_days() RETURNS INTERVAL
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT INTERVAL ''6 day'';';

CREATE OR REPLACE FUNCTION public._const_dashboard_text_color_default() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''#ffffff''::TEXT;'; /* NOSONAR */

CREATE OR REPLACE FUNCTION public._const_dashboard_trend_stable() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''stable''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_high() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''high''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_medium() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''medium''::TEXT;';

CREATE INDEX IF NOT EXISTS idx_daily_orders_perf_date_employee
  ON public.daily_orders(date, employee_id, app_id)
  WHERE orders_count > 0;

CREATE INDEX IF NOT EXISTS idx_salary_records_month_employee
  ON public.salary_records(month_year, employee_id);

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_effective_end DATE;
  v_prev_month TEXT;
  v_week_start DATE;
  v_prev_week_end DATE;
  v_prev_week_start DATE;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'hr')
      OR public.has_role(auth.uid(), 'finance')
      OR public.has_role(auth.uid(), 'operations')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  v_start := to_date(p_month_year || public._const_dashboard_month_start_suffix(), public._const_dashboard_date_format());
  v_end := (v_start + public._const_dashboard_one_month() - public._const_dashboard_one_day())::DATE;
  v_effective_end := LEAST(COALESCE(p_today, CURRENT_DATE), v_end);
  v_prev_month := to_char((v_start - public._const_dashboard_one_month())::DATE, public._const_dashboard_month_format());
  v_week_start := (v_effective_end - public._const_dashboard_six_days())::DATE;
  v_prev_week_end := (v_week_start - public._const_dashboard_one_day())::DATE;
  v_prev_week_start := (v_prev_week_end - public._const_dashboard_six_days())::DATE;

  RETURN (
    WITH current_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = p_month_year
    ),
    prev_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = v_prev_month
    ),
    current_ranked AS (
      SELECT
        cm.employee_id,
        cm.employee_name,
        cm.city,
        cm.month_year,
        cm.total_orders,
        cm.active_days,
        cm.avg_orders_per_day,
        cm.consistency_days,
        cm.consistency_ratio,
        cm.best_day_orders,
        cm.last_active_date,
        cm.monthly_target_orders,
        cm.daily_target_orders,
        cm.target_achievement_pct,
        ROW_NUMBER() OVER (
          ORDER BY cm.total_orders DESC, cm.avg_orders_per_day DESC, cm.employee_name
        ) AS rank_position,
        COALESCE(pm.total_orders, 0) AS prev_total_orders,
        COALESCE(pm.active_days, 0) AS prev_active_days,
        COALESCE(pm.avg_orders_per_day, 0) AS prev_avg_orders_per_day,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 THEN
            ROUND(((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) * 100, 2)
          WHEN cm.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) >= 0.05 THEN 'up'
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) <= -0.05 THEN 'down'
          ELSE public._const_dashboard_trend_stable()
        END AS trend_code
      FROM current_month AS cm
      LEFT JOIN prev_month AS pm
        ON pm.employee_id = cm.employee_id
    ),
    leaderboard_date AS MATERIALIZED (
      SELECT MAX(date) AS date
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
        AND total_orders > 0
    ),
    current_day_ranked AS (
      SELECT
        d.employee_id,
        d.employee_name,
        d.total_orders,
        ROW_NUMBER() OVER (ORDER BY d.total_orders DESC, d.employee_name) AS top_rank,
        ROW_NUMBER() OVER (ORDER BY d.total_orders ASC, d.employee_name) AS low_rank
      FROM public.v_rider_daily_performance AS d
      JOIN leaderboard_date AS ld
        ON ld.date = d.date
    ),
    app_meta AS (
      SELECT
        a.id,
        a.name,
        COALESCE(a.brand_color, '#2563eb') AS brand_color,
        COALESCE(a.text_color, public._const_dashboard_text_color_default()) AS text_color
      FROM public.apps AS a
      WHERE a.is_active IS TRUE
    ),
    orders_by_app AS (
      SELECT
        p.app_id,
        MAX(p.app_name) AS app_name,
        MAX(p.brand_color) AS brand_color,
        COALESCE(MAX(am.text_color), public._const_dashboard_text_color_default()) AS text_color,
        SUM(p.total_orders)::INTEGER AS total_orders,
        COUNT(DISTINCT p.employee_id)::INTEGER AS rider_count
      FROM public.v_rider_daily_platform_orders AS p
      LEFT JOIN app_meta AS am
        ON am.id = p.app_id
      WHERE p.date BETWEEN v_start AND v_effective_end
      GROUP BY p.app_id
    ),
    prev_orders_by_app AS (
      SELECT
        p.app_id,
        SUM(p.total_orders)::INTEGER AS total_orders
      FROM public.v_rider_daily_platform_orders AS p
      WHERE p.date BETWEEN (v_start - public._const_dashboard_one_month())::DATE AND (v_start - public._const_dashboard_one_day())::DATE
      GROUP BY p.app_id
    ),
    app_targets AS (
      SELECT app_id, COALESCE(target_orders, 0)::INTEGER AS target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    app_comparison AS (
      SELECT
        oba.app_id,
        oba.app_name,
        oba.brand_color,
        oba.text_color,
        oba.total_orders,
        oba.rider_count,
        COALESCE(at.target_orders, 0) AS target_orders,
        COALESCE(po.total_orders, 0) AS previous_orders,
        CASE
          WHEN COALESCE(po.total_orders, 0) > 0 THEN
            ROUND(((oba.total_orders - po.total_orders)::NUMERIC / po.total_orders::NUMERIC) * 100, 2)
          WHEN oba.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(at.target_orders, 0) > 0 THEN
            ROUND((oba.total_orders::NUMERIC / at.target_orders::NUMERIC) * 100, 2)
          ELSE 0
        END AS target_achievement_pct
      FROM orders_by_app AS oba
      LEFT JOIN prev_orders_by_app AS po
        ON po.app_id = oba.app_id
      LEFT JOIN app_targets AS at
        ON at.app_id = oba.app_id
    ),
    orders_by_city AS (
      SELECT
        COALESCE(city, 'unknown') AS city,
        SUM(total_orders)::INTEGER AS orders
      FROM current_month
      GROUP BY city
    ),
    team_avg AS (
      SELECT
        ROUND(AVG(total_orders)::NUMERIC, 2) AS avg_total_orders
      FROM current_month
    ),
    performance_distribution AS (
      SELECT
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS excellent,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 0.8
        )::INTEGER AS weak,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 0.8
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS average
      FROM current_ranked AS cr
      CROSS JOIN team_avg AS ta
    ),
    month_comparison AS (
      SELECT
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM current_month), 0) AS current_orders,
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM prev_month), 0) AS previous_orders,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM current_month), 0) AS current_active_days,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM prev_month), 0) AS previous_active_days
    ),
    week_comparison AS (
      SELECT
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_week_start AND v_effective_end
        ), 0) AS current_orders,
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_prev_week_start AND v_prev_week_end
        ), 0) AS previous_orders
    ),
    daily_trend AS (
      SELECT
        date::TEXT AS date,
        SUM(total_orders)::INTEGER AS orders
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
      GROUP BY date
      ORDER BY date
    ),
    monthly_trend AS (
      SELECT
        ms.month_year,
        COALESCE(SUM(mp.total_orders), 0)::INTEGER AS total_orders,
        COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0)::INTEGER AS active_riders,
        ROUND(
          COALESCE(SUM(mp.total_orders), 0)::NUMERIC
          / NULLIF(COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0), 0),
          2
        ) AS avg_orders_per_rider
      FROM (
        SELECT to_char((v_start - (gs * public._const_dashboard_one_month()))::DATE, public._const_dashboard_month_format()) AS month_year
        FROM generate_series(5, 0, -1) AS gs
      ) AS ms
      LEFT JOIN public.v_rider_monthly_performance AS mp
        ON mp.month_year = ms.month_year
      GROUP BY ms.month_year
      ORDER BY ms.month_year
    ),
    active_employees AS (
      SELECT COUNT(*)::INTEGER AS total
      FROM public.employees
      WHERE status = 'active'
    ),
    targets_summary AS (
      SELECT
        COALESCE(SUM(target_orders), 0)::INTEGER AS total_target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    alerts_source AS (
      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'declining'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.prev_total_orders >= 50
        AND cr.growth_pct <= -20

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'inactive_recently'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.total_orders > 0
        AND cr.last_active_date IS NOT NULL
        AND cr.last_active_date <= (v_effective_end - INTERVAL '3 day')::DATE

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'below_target'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.monthly_target_orders > 0
        AND cr.target_achievement_pct < 70

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'low_consistency'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.active_days >= 8
        AND cr.consistency_ratio < 0.5
    )
    SELECT jsonb_build_object(
      'monthYear', p_month_year,
      'effectiveEndDate', v_effective_end::TEXT,
      'leaderboardDate', COALESCE((SELECT date::TEXT FROM leaderboard_date), v_effective_end::TEXT),
      'summary', jsonb_build_object(
        'totalOrders', COALESCE((SELECT current_orders FROM month_comparison), 0),
        'activeRiders', COALESCE((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
        'activeEmployees', COALESCE((SELECT total FROM active_employees), 0),
        'avgOrdersPerRider', COALESCE((
          SELECT ROUND(
            COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
            / NULLIF((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
            2
          )
        ), 0),
        'topPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE top_rank = 1
        ),
        'lowPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE low_rank = 1
        ),
        'topPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders,
            'rank', rank_position
          )
          FROM current_ranked
          WHERE rank_position = 1
        ),
        'lowPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_ranked
          WHERE total_orders > 0
          ORDER BY total_orders ASC, employee_name
          LIMIT 1
        )
      ),
      'comparison', jsonb_build_object(
        'month', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END,
            'currentActiveDays', current_active_days,
            'previousActiveDays', previous_active_days,
            'activeDaysDelta', current_active_days - previous_active_days
          )
          FROM month_comparison
        ),
        'week', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END
          )
          FROM week_comparison
        )
      ),
      'targets', (
        SELECT jsonb_build_object(
          'totalTargetOrders', total_target_orders,
          'targetAchievementPct',
            CASE
              WHEN total_target_orders > 0 THEN
                ROUND((
                  COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
                  / total_target_orders::NUMERIC
                ) * 100, 2)
              ELSE 0
            END
        )
        FROM targets_summary
      ),
      'distribution', (
        SELECT jsonb_build_object(
          'excellent', excellent,
          'average', average,
          'weak', weak
        )
        FROM performance_distribution
      ),
      'ordersByApp', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'appId', app_id,
            'appName', app_name,
            'brandColor', brand_color,
            'textColor', text_color,
            'orders', total_orders,
            'riders', rider_count,
            'targetOrders', target_orders,
            'targetAchievementPct', target_achievement_pct,
            'previousOrders', previous_orders,
            'growthPct', growth_pct
          )
          ORDER BY total_orders DESC, app_name
        )
        FROM app_comparison
      ), '[]'::jsonb),
      'ordersByCity', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'city', city,
            'orders', orders
          )
          ORDER BY orders DESC, city
        )
        FROM orders_by_city
      ), '[]'::jsonb),
      'dailyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'date', date,
            'orders', orders
          )
          ORDER BY date
        )
        FROM daily_trend
      ), '[]'::jsonb),
      'monthlyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'monthYear', month_year,
            'totalOrders', total_orders,
            'activeRiders', active_riders,
            'avgOrdersPerRider', COALESCE(avg_orders_per_rider, 0)
          )
          ORDER BY month_year
        )
        FROM monthly_trend
      ), '[]'::jsonb),
      'rankings', jsonb_build_object(
        'topPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY rank_position
          )
          FROM (
            SELECT *
            FROM current_ranked
            ORDER BY rank_position
            LIMIT 10
          ) AS ranked_top
        ), '[]'::jsonb),
        'lowPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY total_orders ASC, employee_name
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE total_orders > 0
            ORDER BY total_orders ASC, employee_name
            LIMIT 10
          ) AS ranked_low
        ), '[]'::jsonb),
        'mostImproved', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct DESC, total_orders DESC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct > 0
            ORDER BY growth_pct DESC, total_orders DESC
            LIMIT 10
          ) AS ranked_improved
        ), '[]'::jsonb),
        'mostDeclined', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct ASC, total_orders ASC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct < 0
            ORDER BY growth_pct ASC, total_orders ASC
            LIMIT 10
          ) AS ranked_declined
        ), '[]'::jsonb)
      ),
      'alerts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'alertType', alert_type,
            'severity', severity,
            'totalOrders', total_orders,
            'activeDays', active_days,
            'growthPct', growth_pct,
            'lastActiveDate', last_active_date,
            'targetAchievementPct', target_achievement_pct,
            'consistencyRatio', consistency_ratio
          )
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
        )
        FROM (
          SELECT *
          FROM alerts_source
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
          LIMIT 12
        ) AS ranked_alerts
      ), '[]'::jsonb)
    )
  );
END;
$$;

-- Source: 20260410010000_performance_dashboard_rpcs.sql
CREATE OR REPLACE FUNCTION public._const_dashboard_text_color_default() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''#ffffff''::TEXT;'; /* NOSONAR */

CREATE OR REPLACE FUNCTION public._const_dashboard_trend_stable() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''stable''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_high() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''high''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_medium() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''medium''::TEXT;';

CREATE INDEX IF NOT EXISTS idx_daily_orders_perf_date_employee
  ON public.daily_orders(date, employee_id, app_id)
  WHERE orders_count > 0;

CREATE INDEX IF NOT EXISTS idx_salary_records_month_employee
  ON public.salary_records(month_year, employee_id);

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_effective_end DATE;
  v_prev_month TEXT;
  v_week_start DATE;
  v_prev_week_end DATE;
  v_prev_week_start DATE;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'hr')
      OR public.has_role(auth.uid(), 'finance')
      OR public.has_role(auth.uid(), 'operations')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  v_start := to_date(p_month_year || public._const_dashboard_month_start_suffix(), public._const_dashboard_date_format());
  v_end := (v_start + public._const_dashboard_one_month() - public._const_dashboard_one_day())::DATE;
  v_effective_end := LEAST(COALESCE(p_today, CURRENT_DATE), v_end);
  v_prev_month := to_char((v_start - public._const_dashboard_one_month())::DATE, public._const_dashboard_month_format());
  v_week_start := (v_effective_end - public._const_dashboard_six_days())::DATE;
  v_prev_week_end := (v_week_start - public._const_dashboard_one_day())::DATE;
  v_prev_week_start := (v_prev_week_end - public._const_dashboard_six_days())::DATE;

  RETURN (
    WITH current_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = p_month_year
    ),
    prev_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = v_prev_month
    ),
    current_ranked AS (
      SELECT
        cm.employee_id,
        cm.employee_name,
        cm.city,
        cm.month_year,
        cm.total_orders,
        cm.active_days,
        cm.avg_orders_per_day,
        cm.consistency_days,
        cm.consistency_ratio,
        cm.best_day_orders,
        cm.last_active_date,
        cm.monthly_target_orders,
        cm.daily_target_orders,
        cm.target_achievement_pct,
        ROW_NUMBER() OVER (
          ORDER BY cm.total_orders DESC, cm.avg_orders_per_day DESC, cm.employee_name
        ) AS rank_position,
        COALESCE(pm.total_orders, 0) AS prev_total_orders,
        COALESCE(pm.active_days, 0) AS prev_active_days,
        COALESCE(pm.avg_orders_per_day, 0) AS prev_avg_orders_per_day,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 THEN
            ROUND(((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) * 100, 2)
          WHEN cm.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) >= 0.05 THEN 'up'
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) <= -0.05 THEN 'down'
          ELSE public._const_dashboard_trend_stable()
        END AS trend_code
      FROM current_month AS cm
      LEFT JOIN prev_month AS pm
        ON pm.employee_id = cm.employee_id
    ),
    leaderboard_date AS MATERIALIZED (
      SELECT MAX(date) AS date
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
        AND total_orders > 0
    ),
    current_day_ranked AS (
      SELECT
        d.employee_id,
        d.employee_name,
        d.total_orders,
        ROW_NUMBER() OVER (ORDER BY d.total_orders DESC, d.employee_name) AS top_rank,
        ROW_NUMBER() OVER (ORDER BY d.total_orders ASC, d.employee_name) AS low_rank
      FROM public.v_rider_daily_performance AS d
      JOIN leaderboard_date AS ld
        ON ld.date = d.date
    ),
    app_meta AS (
      SELECT
        a.id,
        a.name,
        COALESCE(a.brand_color, '#2563eb') AS brand_color,
        COALESCE(a.text_color, public._const_dashboard_text_color_default()) AS text_color
      FROM public.apps AS a
      WHERE a.is_active IS TRUE
    ),
    orders_by_app AS (
      SELECT
        p.app_id,
        MAX(p.app_name) AS app_name,
        MAX(p.brand_color) AS brand_color,
        COALESCE(MAX(am.text_color), public._const_dashboard_text_color_default()) AS text_color,
        SUM(p.total_orders)::INTEGER AS total_orders,
        COUNT(DISTINCT p.employee_id)::INTEGER AS rider_count
      FROM public.v_rider_daily_platform_orders AS p
      LEFT JOIN app_meta AS am
        ON am.id = p.app_id
      WHERE p.date BETWEEN v_start AND v_effective_end
      GROUP BY p.app_id
    ),
    prev_orders_by_app AS (
      SELECT
        p.app_id,
        SUM(p.total_orders)::INTEGER AS total_orders
      FROM public.v_rider_daily_platform_orders AS p
      WHERE p.date BETWEEN (v_start - public._const_dashboard_one_month())::DATE AND (v_start - public._const_dashboard_one_day())::DATE
      GROUP BY p.app_id
    ),
    app_targets AS (
      SELECT app_id, COALESCE(target_orders, 0)::INTEGER AS target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    app_comparison AS (
      SELECT
        oba.app_id,
        oba.app_name,
        oba.brand_color,
        oba.text_color,
        oba.total_orders,
        oba.rider_count,
        COALESCE(at.target_orders, 0) AS target_orders,
        COALESCE(po.total_orders, 0) AS previous_orders,
        CASE
          WHEN COALESCE(po.total_orders, 0) > 0 THEN
            ROUND(((oba.total_orders - po.total_orders)::NUMERIC / po.total_orders::NUMERIC) * 100, 2)
          WHEN oba.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(at.target_orders, 0) > 0 THEN
            ROUND((oba.total_orders::NUMERIC / at.target_orders::NUMERIC) * 100, 2)
          ELSE 0
        END AS target_achievement_pct
      FROM orders_by_app AS oba
      LEFT JOIN prev_orders_by_app AS po
        ON po.app_id = oba.app_id
      LEFT JOIN app_targets AS at
        ON at.app_id = oba.app_id
    ),
    orders_by_city AS (
      SELECT
        COALESCE(city, 'unknown') AS city,
        SUM(total_orders)::INTEGER AS orders
      FROM current_month
      GROUP BY city
    ),
    team_avg AS (
      SELECT
        ROUND(AVG(total_orders)::NUMERIC, 2) AS avg_total_orders
      FROM current_month
    ),
    performance_distribution AS (
      SELECT
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS excellent,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 0.8
        )::INTEGER AS weak,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 0.8
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS average
      FROM current_ranked AS cr
      CROSS JOIN team_avg AS ta
    ),
    month_comparison AS (
      SELECT
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM current_month), 0) AS current_orders,
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM prev_month), 0) AS previous_orders,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM current_month), 0) AS current_active_days,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM prev_month), 0) AS previous_active_days
    ),
    week_comparison AS (
      SELECT
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_week_start AND v_effective_end
        ), 0) AS current_orders,
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_prev_week_start AND v_prev_week_end
        ), 0) AS previous_orders
    ),
    daily_trend AS (
      SELECT
        date::TEXT AS date,
        SUM(total_orders)::INTEGER AS orders
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
      GROUP BY date
      ORDER BY date
    ),
    monthly_trend AS (
      SELECT
        ms.month_year,
        COALESCE(SUM(mp.total_orders), 0)::INTEGER AS total_orders,
        COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0)::INTEGER AS active_riders,
        ROUND(
          COALESCE(SUM(mp.total_orders), 0)::NUMERIC
          / NULLIF(COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0), 0),
          2
        ) AS avg_orders_per_rider
      FROM (
        SELECT to_char((v_start - (gs * public._const_dashboard_one_month()))::DATE, public._const_dashboard_month_format()) AS month_year
        FROM generate_series(5, 0, -1) AS gs
      ) AS ms
      LEFT JOIN public.v_rider_monthly_performance AS mp
        ON mp.month_year = ms.month_year
      GROUP BY ms.month_year
      ORDER BY ms.month_year
    ),
    active_employees AS (
      SELECT COUNT(*)::INTEGER AS total
      FROM public.employees
      WHERE status = 'active'
    ),
    targets_summary AS (
      SELECT
        COALESCE(SUM(target_orders), 0)::INTEGER AS total_target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    alerts_source AS (
      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'declining'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.prev_total_orders >= 50
        AND cr.growth_pct <= -20

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'inactive_recently'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.total_orders > 0
        AND cr.last_active_date IS NOT NULL
        AND cr.last_active_date <= (v_effective_end - INTERVAL '3 day')::DATE

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'below_target'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.monthly_target_orders > 0
        AND cr.target_achievement_pct < 70

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'low_consistency'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.active_days >= 8
        AND cr.consistency_ratio < 0.5
    )
    SELECT jsonb_build_object(
      'monthYear', p_month_year,
      'effectiveEndDate', v_effective_end::TEXT,
      'leaderboardDate', COALESCE((SELECT date::TEXT FROM leaderboard_date), v_effective_end::TEXT),
      'summary', jsonb_build_object(
        'totalOrders', COALESCE((SELECT current_orders FROM month_comparison), 0),
        'activeRiders', COALESCE((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
        'activeEmployees', COALESCE((SELECT total FROM active_employees), 0),
        'avgOrdersPerRider', COALESCE((
          SELECT ROUND(
            COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
            / NULLIF((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
            2
          )
        ), 0),
        'topPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE top_rank = 1
        ),
        'lowPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE low_rank = 1
        ),
        'topPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders,
            'rank', rank_position
          )
          FROM current_ranked
          WHERE rank_position = 1
        ),
        'lowPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_ranked
          WHERE total_orders > 0
          ORDER BY total_orders ASC, employee_name
          LIMIT 1
        )
      ),
      'comparison', jsonb_build_object(
        'month', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END,
            'currentActiveDays', current_active_days,
            'previousActiveDays', previous_active_days,
            'activeDaysDelta', current_active_days - previous_active_days
          )
          FROM month_comparison
        ),
        'week', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END
          )
          FROM week_comparison
        )
      ),
      'targets', (
        SELECT jsonb_build_object(
          'totalTargetOrders', total_target_orders,
          'targetAchievementPct',
            CASE
              WHEN total_target_orders > 0 THEN
                ROUND((
                  COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
                  / total_target_orders::NUMERIC
                ) * 100, 2)
              ELSE 0
            END
        )
        FROM targets_summary
      ),
      'distribution', (
        SELECT jsonb_build_object(
          'excellent', excellent,
          'average', average,
          'weak', weak
        )
        FROM performance_distribution
      ),
      'ordersByApp', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'appId', app_id,
            'appName', app_name,
            'brandColor', brand_color,
            'textColor', text_color,
            'orders', total_orders,
            'riders', rider_count,
            'targetOrders', target_orders,
            'targetAchievementPct', target_achievement_pct,
            'previousOrders', previous_orders,
            'growthPct', growth_pct
          )
          ORDER BY total_orders DESC, app_name
        )
        FROM app_comparison
      ), '[]'::jsonb),
      'ordersByCity', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'city', city,
            'orders', orders
          )
          ORDER BY orders DESC, city
        )
        FROM orders_by_city
      ), '[]'::jsonb),
      'dailyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'date', date,
            'orders', orders
          )
          ORDER BY date
        )
        FROM daily_trend
      ), '[]'::jsonb),
      'monthlyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'monthYear', month_year,
            'totalOrders', total_orders,
            'activeRiders', active_riders,
            'avgOrdersPerRider', COALESCE(avg_orders_per_rider, 0)
          )
          ORDER BY month_year
        )
        FROM monthly_trend
      ), '[]'::jsonb),
      'rankings', jsonb_build_object(
        'topPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY rank_position
          )
          FROM (
            SELECT *
            FROM current_ranked
            ORDER BY rank_position
            LIMIT 10
          ) AS ranked_top
        ), '[]'::jsonb),
        'lowPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY total_orders ASC, employee_name
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE total_orders > 0
            ORDER BY total_orders ASC, employee_name
            LIMIT 10
          ) AS ranked_low
        ), '[]'::jsonb),
        'mostImproved', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct DESC, total_orders DESC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct > 0
            ORDER BY growth_pct DESC, total_orders DESC
            LIMIT 10
          ) AS ranked_improved
        ), '[]'::jsonb),
        'mostDeclined', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct ASC, total_orders ASC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct < 0
            ORDER BY growth_pct ASC, total_orders ASC
            LIMIT 10
          ) AS ranked_declined
        ), '[]'::jsonb)
      ),
      'alerts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'alertType', alert_type,
            'severity', severity,
            'totalOrders', total_orders,
            'activeDays', active_days,
            'growthPct', growth_pct,
            'lastActiveDate', last_active_date,
            'targetAchievementPct', target_achievement_pct,
            'consistencyRatio', consistency_ratio
          )
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
        )
        FROM (
          SELECT *
          FROM alerts_source
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
          LIMIT 12
        ) AS ranked_alerts
      ), '[]'::jsonb)
    )
  );
END;
$$;

-- Source: 20260410010000_performance_dashboard_rpcs.sql
CREATE OR REPLACE FUNCTION public._const_dashboard_trend_stable() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''stable''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_high() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''high''::TEXT;';

CREATE OR REPLACE FUNCTION public._const_dashboard_alert_medium() RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO public AS
'SELECT ''medium''::TEXT;';

CREATE INDEX IF NOT EXISTS idx_daily_orders_perf_date_employee
  ON public.daily_orders(date, employee_id, app_id)
  WHERE orders_count > 0;

CREATE INDEX IF NOT EXISTS idx_salary_records_month_employee
  ON public.salary_records(month_year, employee_id);

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_effective_end DATE;
  v_prev_month TEXT;
  v_week_start DATE;
  v_prev_week_end DATE;
  v_prev_week_start DATE;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'hr')
      OR public.has_role(auth.uid(), 'finance')
      OR public.has_role(auth.uid(), 'operations')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  v_start := to_date(p_month_year || public._const_dashboard_month_start_suffix(), public._const_dashboard_date_format());
  v_end := (v_start + public._const_dashboard_one_month() - public._const_dashboard_one_day())::DATE;
  v_effective_end := LEAST(COALESCE(p_today, CURRENT_DATE), v_end);
  v_prev_month := to_char((v_start - public._const_dashboard_one_month())::DATE, public._const_dashboard_month_format());
  v_week_start := (v_effective_end - public._const_dashboard_six_days())::DATE;
  v_prev_week_end := (v_week_start - public._const_dashboard_one_day())::DATE;
  v_prev_week_start := (v_prev_week_end - public._const_dashboard_six_days())::DATE;

  RETURN (
    WITH current_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = p_month_year
    ),
    prev_month AS MATERIALIZED (
      SELECT *
      FROM public.v_rider_monthly_performance
      WHERE month_year = v_prev_month
    ),
    current_ranked AS (
      SELECT
        cm.employee_id,
        cm.employee_name,
        cm.city,
        cm.month_year,
        cm.total_orders,
        cm.active_days,
        cm.avg_orders_per_day,
        cm.consistency_days,
        cm.consistency_ratio,
        cm.best_day_orders,
        cm.last_active_date,
        cm.monthly_target_orders,
        cm.daily_target_orders,
        cm.target_achievement_pct,
        ROW_NUMBER() OVER (
          ORDER BY cm.total_orders DESC, cm.avg_orders_per_day DESC, cm.employee_name
        ) AS rank_position,
        COALESCE(pm.total_orders, 0) AS prev_total_orders,
        COALESCE(pm.active_days, 0) AS prev_active_days,
        COALESCE(pm.avg_orders_per_day, 0) AS prev_avg_orders_per_day,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 THEN
            ROUND(((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) * 100, 2)
          WHEN cm.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) >= 0.05 THEN 'up'
          WHEN COALESCE(pm.total_orders, 0) > 0 AND ((cm.total_orders - pm.total_orders)::NUMERIC / pm.total_orders::NUMERIC) <= -0.05 THEN 'down'
          ELSE public._const_dashboard_trend_stable()
        END AS trend_code
      FROM current_month AS cm
      LEFT JOIN prev_month AS pm
        ON pm.employee_id = cm.employee_id
    ),
    leaderboard_date AS MATERIALIZED (
      SELECT MAX(date) AS date
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
        AND total_orders > 0
    ),
    current_day_ranked AS (
      SELECT
        d.employee_id,
        d.employee_name,
        d.total_orders,
        ROW_NUMBER() OVER (ORDER BY d.total_orders DESC, d.employee_name) AS top_rank,
        ROW_NUMBER() OVER (ORDER BY d.total_orders ASC, d.employee_name) AS low_rank
      FROM public.v_rider_daily_performance AS d
      JOIN leaderboard_date AS ld
        ON ld.date = d.date
    ),
    app_meta AS (
      SELECT
        a.id,
        a.name,
        COALESCE(a.brand_color, '#2563eb') AS brand_color,
        COALESCE(a.text_color, public._const_dashboard_text_color_default()) AS text_color
      FROM public.apps AS a
      WHERE a.is_active IS TRUE
    ),
    orders_by_app AS (
      SELECT
        p.app_id,
        MAX(p.app_name) AS app_name,
        MAX(p.brand_color) AS brand_color,
        COALESCE(MAX(am.text_color), public._const_dashboard_text_color_default()) AS text_color,
        SUM(p.total_orders)::INTEGER AS total_orders,
        COUNT(DISTINCT p.employee_id)::INTEGER AS rider_count
      FROM public.v_rider_daily_platform_orders AS p
      LEFT JOIN app_meta AS am
        ON am.id = p.app_id
      WHERE p.date BETWEEN v_start AND v_effective_end
      GROUP BY p.app_id
    ),
    prev_orders_by_app AS (
      SELECT
        p.app_id,
        SUM(p.total_orders)::INTEGER AS total_orders
      FROM public.v_rider_daily_platform_orders AS p
      WHERE p.date BETWEEN (v_start - public._const_dashboard_one_month())::DATE AND (v_start - public._const_dashboard_one_day())::DATE
      GROUP BY p.app_id
    ),
    app_targets AS (
      SELECT app_id, COALESCE(target_orders, 0)::INTEGER AS target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    app_comparison AS (
      SELECT
        oba.app_id,
        oba.app_name,
        oba.brand_color,
        oba.text_color,
        oba.total_orders,
        oba.rider_count,
        COALESCE(at.target_orders, 0) AS target_orders,
        COALESCE(po.total_orders, 0) AS previous_orders,
        CASE
          WHEN COALESCE(po.total_orders, 0) > 0 THEN
            ROUND(((oba.total_orders - po.total_orders)::NUMERIC / po.total_orders::NUMERIC) * 100, 2)
          WHEN oba.total_orders > 0 THEN 100
          ELSE 0
        END AS growth_pct,
        CASE
          WHEN COALESCE(at.target_orders, 0) > 0 THEN
            ROUND((oba.total_orders::NUMERIC / at.target_orders::NUMERIC) * 100, 2)
          ELSE 0
        END AS target_achievement_pct
      FROM orders_by_app AS oba
      LEFT JOIN prev_orders_by_app AS po
        ON po.app_id = oba.app_id
      LEFT JOIN app_targets AS at
        ON at.app_id = oba.app_id
    ),
    orders_by_city AS (
      SELECT
        COALESCE(city, 'unknown') AS city,
        SUM(total_orders)::INTEGER AS orders
      FROM current_month
      GROUP BY city
    ),
    team_avg AS (
      SELECT
        ROUND(AVG(total_orders)::NUMERIC, 2) AS avg_total_orders
      FROM current_month
    ),
    performance_distribution AS (
      SELECT
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS excellent,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 0.8
        )::INTEGER AS weak,
        COUNT(*) FILTER (
          WHERE cr.total_orders > 0
            AND cr.total_orders >= COALESCE(ta.avg_total_orders, 0) * 0.8
            AND cr.total_orders < COALESCE(ta.avg_total_orders, 0) * 1.2
        )::INTEGER AS average
      FROM current_ranked AS cr
      CROSS JOIN team_avg AS ta
    ),
    month_comparison AS (
      SELECT
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM current_month), 0) AS current_orders,
        COALESCE((SELECT SUM(total_orders)::INTEGER FROM prev_month), 0) AS previous_orders,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM current_month), 0) AS current_active_days,
        COALESCE((SELECT SUM(active_days)::INTEGER FROM prev_month), 0) AS previous_active_days
    ),
    week_comparison AS (
      SELECT
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_week_start AND v_effective_end
        ), 0) AS current_orders,
        COALESCE((
          SELECT SUM(total_orders)::INTEGER
          FROM public.v_rider_daily_performance
          WHERE date BETWEEN v_prev_week_start AND v_prev_week_end
        ), 0) AS previous_orders
    ),
    daily_trend AS (
      SELECT
        date::TEXT AS date,
        SUM(total_orders)::INTEGER AS orders
      FROM public.v_rider_daily_performance
      WHERE date BETWEEN v_start AND v_effective_end
      GROUP BY date
      ORDER BY date
    ),
    monthly_trend AS (
      SELECT
        ms.month_year,
        COALESCE(SUM(mp.total_orders), 0)::INTEGER AS total_orders,
        COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0)::INTEGER AS active_riders,
        ROUND(
          COALESCE(SUM(mp.total_orders), 0)::NUMERIC
          / NULLIF(COUNT(*) FILTER (WHERE COALESCE(mp.total_orders, 0) > 0), 0),
          2
        ) AS avg_orders_per_rider
      FROM (
        SELECT to_char((v_start - (gs * public._const_dashboard_one_month()))::DATE, public._const_dashboard_month_format()) AS month_year
        FROM generate_series(5, 0, -1) AS gs
      ) AS ms
      LEFT JOIN public.v_rider_monthly_performance AS mp
        ON mp.month_year = ms.month_year
      GROUP BY ms.month_year
      ORDER BY ms.month_year
    ),
    active_employees AS (
      SELECT COUNT(*)::INTEGER AS total
      FROM public.employees
      WHERE status = 'active'
    ),
    targets_summary AS (
      SELECT
        COALESCE(SUM(target_orders), 0)::INTEGER AS total_target_orders
      FROM public.app_targets
      WHERE month_year = p_month_year
    ),
    alerts_source AS (
      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'declining'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.prev_total_orders >= 50
        AND cr.growth_pct <= -20

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'inactive_recently'::TEXT AS alert_type,
        public._const_dashboard_alert_high() AS severity,
        1 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.total_orders > 0
        AND cr.last_active_date IS NOT NULL
        AND cr.last_active_date <= (v_effective_end - INTERVAL '3 day')::DATE

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'below_target'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.monthly_target_orders > 0
        AND cr.target_achievement_pct < 70

      UNION ALL

      SELECT
        cr.employee_id,
        cr.employee_name,
        cr.total_orders,
        cr.active_days,
        cr.growth_pct,
        cr.last_active_date,
        cr.target_achievement_pct,
        cr.consistency_ratio,
        'low_consistency'::TEXT AS alert_type,
        public._const_dashboard_alert_medium() AS severity,
        2 AS severity_rank
      FROM current_ranked AS cr
      WHERE cr.active_days >= 8
        AND cr.consistency_ratio < 0.5
    )
    SELECT jsonb_build_object(
      'monthYear', p_month_year,
      'effectiveEndDate', v_effective_end::TEXT,
      'leaderboardDate', COALESCE((SELECT date::TEXT FROM leaderboard_date), v_effective_end::TEXT),
      'summary', jsonb_build_object(
        'totalOrders', COALESCE((SELECT current_orders FROM month_comparison), 0),
        'activeRiders', COALESCE((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
        'activeEmployees', COALESCE((SELECT total FROM active_employees), 0),
        'avgOrdersPerRider', COALESCE((
          SELECT ROUND(
            COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
            / NULLIF((SELECT COUNT(*)::INTEGER FROM current_month WHERE total_orders > 0), 0),
            2
          )
        ), 0),
        'topPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE top_rank = 1
        ),
        'lowPerformerToday', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_day_ranked
          WHERE low_rank = 1
        ),
        'topPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders,
            'rank', rank_position
          )
          FROM current_ranked
          WHERE rank_position = 1
        ),
        'lowPerformerMonth', (
          SELECT jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'totalOrders', total_orders
          )
          FROM current_ranked
          WHERE total_orders > 0
          ORDER BY total_orders ASC, employee_name
          LIMIT 1
        )
      ),
      'comparison', jsonb_build_object(
        'month', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END,
            'currentActiveDays', current_active_days,
            'previousActiveDays', previous_active_days,
            'activeDaysDelta', current_active_days - previous_active_days
          )
          FROM month_comparison
        ),
        'week', (
          SELECT jsonb_build_object(
            'currentOrders', current_orders,
            'previousOrders', previous_orders,
            'growthPct',
              CASE
                WHEN previous_orders > 0 THEN ROUND(((current_orders - previous_orders)::NUMERIC / previous_orders::NUMERIC) * 100, 2)
                WHEN current_orders > 0 THEN 100
                ELSE 0
              END
          )
          FROM week_comparison
        )
      ),
      'targets', (
        SELECT jsonb_build_object(
          'totalTargetOrders', total_target_orders,
          'targetAchievementPct',
            CASE
              WHEN total_target_orders > 0 THEN
                ROUND((
                  COALESCE((SELECT current_orders FROM month_comparison), 0)::NUMERIC
                  / total_target_orders::NUMERIC
                ) * 100, 2)
              ELSE 0
            END
        )
        FROM targets_summary
      ),
      'distribution', (
        SELECT jsonb_build_object(
          'excellent', excellent,
          'average', average,
          'weak', weak
        )
        FROM performance_distribution
      ),
      'ordersByApp', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'appId', app_id,
            'appName', app_name,
            'brandColor', brand_color,
            'textColor', text_color,
            'orders', total_orders,
            'riders', rider_count,
            'targetOrders', target_orders,
            'targetAchievementPct', target_achievement_pct,
            'previousOrders', previous_orders,
            'growthPct', growth_pct
          )
          ORDER BY total_orders DESC, app_name
        )
        FROM app_comparison
      ), '[]'::jsonb),
      'ordersByCity', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'city', city,
            'orders', orders
          )
          ORDER BY orders DESC, city
        )
        FROM orders_by_city
      ), '[]'::jsonb),
      'dailyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'date', date,
            'orders', orders
          )
          ORDER BY date
        )
        FROM daily_trend
      ), '[]'::jsonb),
      'monthlyTrend', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'monthYear', month_year,
            'totalOrders', total_orders,
            'activeRiders', active_riders,
            'avgOrdersPerRider', COALESCE(avg_orders_per_rider, 0)
          )
          ORDER BY month_year
        )
        FROM monthly_trend
      ), '[]'::jsonb),
      'rankings', jsonb_build_object(
        'topPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY rank_position
          )
          FROM (
            SELECT *
            FROM current_ranked
            ORDER BY rank_position
            LIMIT 10
          ) AS ranked_top
        ), '[]'::jsonb),
        'lowPerformers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY total_orders ASC, employee_name
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE total_orders > 0
            ORDER BY total_orders ASC, employee_name
            LIMIT 10
          ) AS ranked_low
        ), '[]'::jsonb),
        'mostImproved', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct DESC, total_orders DESC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct > 0
            ORDER BY growth_pct DESC, total_orders DESC
            LIMIT 10
          ) AS ranked_improved
        ), '[]'::jsonb),
        'mostDeclined', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'employeeId', employee_id,
              'employeeName', employee_name,
              'city', city,
              'totalOrders', total_orders,
              'activeDays', active_days,
              'avgOrdersPerDay', avg_orders_per_day,
              'consistencyRatio', consistency_ratio,
              'growthPct', growth_pct,
              'targetAchievementPct', target_achievement_pct,
              'rank', rank_position,
              'trendCode', trend_code
            )
            ORDER BY growth_pct ASC, total_orders ASC
          )
          FROM (
            SELECT *
            FROM current_ranked
            WHERE growth_pct < 0
            ORDER BY growth_pct ASC, total_orders ASC
            LIMIT 10
          ) AS ranked_declined
        ), '[]'::jsonb)
      ),
      'alerts', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'employeeId', employee_id,
            'employeeName', employee_name,
            'alertType', alert_type,
            'severity', severity,
            'totalOrders', total_orders,
            'activeDays', active_days,
            'growthPct', growth_pct,
            'lastActiveDate', last_active_date,
            'targetAchievementPct', target_achievement_pct,
            'consistencyRatio', consistency_ratio
          )
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
        )
        FROM (
          SELECT *
          FROM alerts_source
          ORDER BY severity_rank ASC, total_orders DESC, employee_name
          LIMIT 12
        ) AS ranked_alerts
      ), '[]'::jsonb)
    )
  );
END;
$$;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_days_per_month() RETURNS NUMERIC AS $$
  SELECT 30.0::NUMERIC;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260628130100_define_missing_constants.sql
CREATE OR REPLACE FUNCTION _const_employee_active() RETURNS TEXT
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'active'::TEXT; $$;

-- Source: 20260628130100_define_missing_constants.sql
CREATE OR REPLACE FUNCTION _const_installment_deferred() RETURNS TEXT
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'deferred'::TEXT; $$;

-- Source: 20260628130100_define_missing_constants.sql
CREATE OR REPLACE FUNCTION _const_installment_pending() RETURNS TEXT
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'pending'::TEXT; $$;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_order_cancelled() RETURNS TEXT AS $$
  SELECT 'cancelled'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_payment_bank() RETURNS TEXT AS $$
  SELECT 'bank'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_payment_cash() RETURNS TEXT AS $$
  SELECT 'cash'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260628000006_fix_recursive_role_const_functions.sql
CREATE OR REPLACE FUNCTION public._const_role_admin()
  RETURNS public.app_role
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'admin'::public.app_role; $$;

-- Source: 20260628000006_fix_recursive_role_const_functions.sql
CREATE OR REPLACE FUNCTION public._const_role_finance()
  RETURNS public.app_role
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'finance'::public.app_role; $$;

-- Source: 20260628000006_fix_recursive_role_const_functions.sql
CREATE OR REPLACE FUNCTION public._const_role_hr()
  RETURNS public.app_role
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'hr'::public.app_role; $$;

-- Source: 20260628000006_fix_recursive_role_const_functions.sql
CREATE OR REPLACE FUNCTION public._const_role_operations()
  RETURNS public.app_role
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'operations'::public.app_role; $$;

-- Source: 20260628000006_fix_recursive_role_const_functions.sql
CREATE OR REPLACE FUNCTION public._const_role_viewer()
  RETURNS public.app_role
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'viewer'::public.app_role; $$;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_tier_fixed() RETURNS TEXT AS $$
  SELECT 'fixed_amount'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_tier_incremental() RETURNS TEXT AS $$
  SELECT 'base_plus_incremental'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260415000001_constants.sql
CREATE OR REPLACE FUNCTION _const_work_hybrid() RETURNS TEXT AS $$
  SELECT 'hybrid'::TEXT;
$$ LANGUAGE SQL IMMUTABLE SET search_path = public;

-- Source: 20260628130100_define_missing_constants.sql
CREATE OR REPLACE FUNCTION _const_work_orders() RETURNS TEXT
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'orders'::TEXT; $$;

-- Source: 20260628130100_define_missing_constants.sql
CREATE OR REPLACE FUNCTION _const_work_shift() RETURNS TEXT
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path TO public
AS $$ SELECT 'shift'::TEXT; $$;

-- Source: 20260712000000_user_permissions_source_of_truth.sql
CREATE OR REPLACE FUNCTION public._permission_resource_key(p_resource text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public
AS $$
  SELECT CASE p_resource
    WHEN 'work_orders' THEN 'orders'
    WHEN 'daily_orders' THEN 'orders'
    WHEN 'salary' THEN 'salaries'
    WHEN 'financials' THEN 'finance'
    WHEN 'roles' THEN 'settings'
    WHEN 'audit' THEN 'settings'
    WHEN 'employee_apps' THEN 'apps'
    ELSE p_resource
  END;
$$;

-- Source: 20260810120000_leave_management_system.sql
CREATE OR REPLACE FUNCTION public.accrue_monthly_leave(p_as_of date DEFAULT CURRENT_DATE)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month_start date := date_trunc('month', p_as_of)::date;
  v_policy      public.leave_policies%ROWTYPE;
  v_inserted    integer := 0;
BEGIN
  SELECT * INTO v_policy FROM public.leave_policies WHERE is_active LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'لا توجد سياسة إجازات نشطة — لا يمكن حساب الاستحقاق';
  END IF;

  WITH inserted AS (
    INSERT INTO public.leave_ledger (employee_id, entry_date, days, source, note)
    SELECT
      e.id,
      v_month_start,
      round(
        CASE
          WHEN EXTRACT(YEAR FROM age(v_month_start, e.join_date))
               >= v_policy.seniority_threshold_years
          THEN v_policy.days_after_threshold
          ELSE v_policy.days_before_threshold
        END / 12.0
      , 2),
      'accrual',
      'استحقاق شهري تلقائي'
    FROM public.employees e
    WHERE e.status = 'active'
      AND e.join_date IS NOT NULL
      AND e.join_date <= v_month_start
    ON CONFLICT (employee_id, entry_date) WHERE source = 'accrual' DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO v_inserted FROM inserted;

  RETURN v_inserted;
END;
$$;

-- Source: 20260810140000_leave_attendance_and_settlement.sql
CREATE OR REPLACE FUNCTION public.apply_leave_to_attendance(p_request_id uuid)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_req       public.leave_requests%ROWTYPE;
  v_inserted  integer := 0;
  v_corrected integer := 0;
BEGIN
  SELECT * INTO v_req FROM public.leave_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- (1) الأيام التي لا صف لها: تُنشأ. DO NOTHING يضمن ألا يُمس أي صف قائم هنا.
  WITH days AS (
    SELECT generate_series(v_req.start_date, v_req.end_date, interval '1 day')::date AS d
  ),
  created AS (
    INSERT INTO public.attendance (employee_id, date, status, note)
    SELECT v_req.employee_id, days.d, 'leave'::public.attendance_status,
           format('إجازة معتمدة (%s)', p_request_id)
    FROM days
    ON CONFLICT (employee_id, date) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO v_inserted FROM created;

  -- (2) الأيام المسجَّلة غياباً: تُصحَّح إلى إجازة. 'present' و'sick' و'late'
  --     لا تُمس — تعارضها مع إجازة معتمدة يحتاج قراراً بشرياً لا استبدالاً صامتاً.
  WITH corrected AS (
    UPDATE public.attendance
    SET status = 'leave'::public.attendance_status,
        note   = format('إجازة معتمدة (%s) [كان غياباً]', p_request_id)
    WHERE employee_id = v_req.employee_id
      AND date BETWEEN v_req.start_date AND v_req.end_date
      AND status = 'absent'::public.attendance_status
    RETURNING 1
  )
  SELECT count(*) INTO v_corrected FROM corrected;

  RETURN v_inserted + v_corrected;
END;
$$;

-- Source: 20260810140000_leave_attendance_and_settlement.sql
CREATE OR REPLACE FUNCTION public.approve_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_req     public.leave_requests%ROWTYPE;
  v_affects boolean;
BEGIN
  IF NOT public.has_permission('leaves', 'approve') THEN
    RAISE EXCEPTION 'لا تملك صلاحية اعتماد الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_req FROM public.leave_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'الطلب حالته «%» ولا يمكن اعتماده', v_req.status;
  END IF;

  SELECT affects_balance INTO v_affects
  FROM public.leave_types WHERE id = v_req.leave_type_id;

  UPDATE public.leave_requests
  SET status      = 'approved',
      reviewer_id = auth.uid(),
      review_note = p_note,
      reviewed_at = now(),
      updated_at  = now()
  WHERE id = p_request_id;

  IF COALESCE(v_affects, false) AND v_req.deducted_days > 0 THEN
    INSERT INTO public.leave_ledger
      (employee_id, entry_date, days, source, ref_id, note, created_by)
    VALUES (
      v_req.employee_id,
      v_req.start_date,
      -v_req.deducted_days,
      'request',
      p_request_id,
      format('إجازة معتمدة من %s إلى %s', v_req.start_date, v_req.end_date),
      auth.uid()
    );
  END IF;

  PERFORM public.apply_leave_to_attendance(p_request_id);
END;
$$;

-- Source: 20260726000000_salary_approval_endpoint.sql
CREATE OR REPLACE FUNCTION public.approve_salary_records(p_records jsonb)
RETURNS TABLE (
  employee_id uuid,
  id uuid,
  version integer
)
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT *
  FROM private.approve_salary_records(p_records);
$$;

-- Source: 20260628000002_fix_calc_tier_salary_target_bonus.sql
CREATE OR REPLACE FUNCTION public.calc_tier_salary(
  p_orders INTEGER,
  p_scheme_id UUID DEFAULT NULL
)
RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_tier RECORD;
  v_salary NUMERIC := 0;
  v_target_orders INT;
  v_target_bonus NUMERIC;
BEGIN
  IF p_orders <= 0 OR p_scheme_id IS NULL THEN RETURN 0; END IF;

  FOR v_tier IN
    SELECT * FROM public.salary_scheme_tiers
    WHERE scheme_id = p_scheme_id
      AND from_orders <= p_orders
    ORDER BY from_orders DESC
    LIMIT 1
  LOOP
    IF v_tier.tier_type = _const_tier_fixed() THEN
      v_salary := v_tier.price_per_order;
    ELSIF v_tier.tier_type = _const_tier_incremental() THEN
      v_salary := v_tier.price_per_order
        + GREATEST(p_orders - COALESCE(v_tier.incremental_threshold, v_tier.from_orders), 0)
        * COALESCE(v_tier.incremental_price, 0);
    ELSE
      v_salary := p_orders * v_tier.price_per_order;
    END IF;
  END LOOP;

  -- Add target bonus if applicable
  SELECT target_orders, target_bonus INTO v_target_orders, v_target_bonus
  FROM public.salary_schemes
  WHERE id = p_scheme_id;

  IF v_target_orders IS NOT NULL AND v_target_bonus IS NOT NULL AND p_orders >= v_target_orders THEN
    v_salary := v_salary + v_target_bonus;
  END IF;

  RETURN v_salary;
END;
$$;

-- Source: 20260801200100_fix_hybrid_fallback_orders_monthly_tiering.sql
CREATE OR REPLACE FUNCTION public.calculate_employee_platform_pay(
  p_employee_id UUID,
  p_month_year TEXT
)
RETURNS TABLE (
  total_orders INTEGER,
  total_shift_days INTEGER,
  base_salary NUMERIC,
  platform_breakdown JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public /* NOSONAR */
AS $$
DECLARE
  v_start DATE := to_date(p_month_year || '-01', 'YYYY-MM-DD');
  v_end DATE := (v_start + INTERVAL '1 month - 1 day')::DATE;
  v_app RECORD;
  v_hybrid_rule RECORD;
  v_day RECORD;
  v_day_orders INTEGER;
  v_app_orders INTEGER;
  v_app_shift_days INTEGER;
  v_app_earnings NUMERIC;
  v_hours_worked NUMERIC;
  v_monthly_amount NUMERIC;
  v_calculation_method TEXT;
  v_is_groupable_order_activity BOOLEAN;
  v_scheme_total_orders INTEGER;
  v_fixed_scheme_ids UUID[] := ARRAY[]::UUID[];
  v_paid_order_scheme_ids UUID[] := ARRAY[]::UUID[];
  v_total_orders INTEGER := 0;
  v_total_shift_days INTEGER := 0;
  v_base_salary NUMERIC := 0;
  v_platform_breakdown JSONB := '[]'::JSONB;
  c_cancelled TEXT := _const_order_cancelled();
  c_orders TEXT := _const_work_orders();
  c_shift TEXT := _const_work_shift();
  c_hybrid TEXT := _const_work_hybrid();
  c_days_per_month NUMERIC := _const_days_per_month();
BEGIN
  FOR v_app IN
    SELECT
      a.id AS app_id,
      a.name AS app_name,
      a.work_type,
      s.id AS scheme_id,
      s.scheme_type,
      s.monthly_amount
    FROM public.apps a
    LEFT JOIN public.salary_schemes s ON s.id = a.scheme_id
    WHERE a.is_active IS TRUE
    ORDER BY a.id
  LOOP
    v_app_orders := 0;
    v_app_shift_days := 0;
    v_app_earnings := 0;
    v_scheme_total_orders := NULL;
    v_calculation_method := c_orders;
    v_is_groupable_order_activity := false;

    IF v_app.work_type = c_orders OR v_app.work_type IS NULL THEN
      SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER
      INTO v_app_orders
      FROM public.daily_orders d
      WHERE d.employee_id = p_employee_id
        AND d.app_id = v_app.app_id
        AND d.date BETWEEN v_start AND v_end
        AND (d.status IS NULL OR d.status <> c_cancelled);

      v_is_groupable_order_activity := true;

    ELSIF v_app.work_type = c_shift THEN
      v_calculation_method := _const_calc_method_shift_fixed();
      IF EXISTS (
        SELECT 1
        FROM public.employee_apps ea
        WHERE ea.employee_id = p_employee_id
          AND ea.app_id = v_app.app_id
      ) THEN
        SELECT COUNT(*)::INTEGER
        INTO v_app_shift_days
        FROM public.daily_shifts ds
        WHERE ds.employee_id = p_employee_id
          AND ds.app_id = v_app.app_id
          AND ds.date BETWEEN v_start AND v_end
          AND ds.hours_worked > 0;

        v_monthly_amount := COALESCE(v_app.monthly_amount, 0);
        IF v_monthly_amount > 0 AND v_app_shift_days > 0 THEN
          v_app_earnings := ROUND((v_monthly_amount / c_days_per_month) * v_app_shift_days);
        END IF;
      END IF;

    ELSIF v_app.work_type = c_hybrid THEN
      v_calculation_method := _const_calc_method_mixed();
      SELECT *
      INTO v_hybrid_rule
      FROM public.app_hybrid_rules
      WHERE app_id = v_app.app_id;

      IF v_hybrid_rule IS NULL THEN
        v_calculation_method := _const_calc_method_orders_fallback();
        SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER
        INTO v_app_orders
        FROM public.daily_orders d
        WHERE d.employee_id = p_employee_id
          AND d.app_id = v_app.app_id
          AND d.date BETWEEN v_start AND v_end
          AND (d.status IS NULL OR d.status <> c_cancelled);

        v_is_groupable_order_activity := true;
      ELSE
        FOR v_day IN
          SELECT generate_series(v_start, v_end, '1 day'::INTERVAL)::DATE AS day_date
        LOOP
          SELECT ds.hours_worked
          INTO v_hours_worked
          FROM public.daily_shifts ds
          WHERE ds.employee_id = p_employee_id
            AND ds.app_id = v_app.app_id
            AND ds.date = v_day.day_date;

          IF v_hours_worked IS NOT NULL AND v_hours_worked > 0 THEN
            v_app_earnings := v_app_earnings + v_hybrid_rule.shift_rate;
            v_app_shift_days := v_app_shift_days + 1;
          ELSIF v_hybrid_rule.fallback_to_orders THEN
            SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER
            INTO v_day_orders
            FROM public.daily_orders d
            WHERE d.employee_id = p_employee_id
              AND d.app_id = v_app.app_id
              AND d.date = v_day.day_date
              AND (d.status IS NULL OR d.status <> c_cancelled);

            v_app_orders := v_app_orders + v_day_orders;
            v_total_orders := v_total_orders + v_day_orders;
          END IF;
        END LOOP;

        -- Price the whole month's fallback orders in one call so tier
        -- thresholds see the cumulative count, not one day at a time.
        IF v_app_orders > 0 THEN
          v_app_earnings := v_app_earnings + (
            SELECT earnings
            FROM public.calculate_order_salary_for_app(
              v_app.app_id,
              v_app_orders,
              0,
              v_fixed_scheme_ids,
              false
            )
          );
        END IF;
      END IF;
    END IF;

    IF v_is_groupable_order_activity THEN
      v_total_orders := v_total_orders + v_app_orders;

      IF v_app.scheme_id IS NOT NULL
        AND COALESCE(v_app.scheme_type, 'order_based') = 'order_based'
        AND EXISTS (
          SELECT 1
          FROM public.salary_scheme_tiers tier
          WHERE tier.scheme_id = v_app.scheme_id
        )
        AND NOT EXISTS (
          SELECT 1
          FROM public.apps grouped_hybrid
          JOIN public.app_hybrid_rules hybrid_rule ON hybrid_rule.app_id = grouped_hybrid.id
          WHERE grouped_hybrid.scheme_id = v_app.scheme_id
            AND grouped_hybrid.is_active IS TRUE
        ) THEN
        SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER
        INTO v_scheme_total_orders
        FROM public.daily_orders d
        JOIN public.apps grouped_app ON grouped_app.id = d.app_id
        WHERE d.employee_id = p_employee_id
          AND grouped_app.scheme_id = v_app.scheme_id
          AND grouped_app.is_active IS TRUE
          AND (
            grouped_app.work_type = c_orders
            OR grouped_app.work_type IS NULL
            OR (
              grouped_app.work_type = c_hybrid
              AND NOT EXISTS (
                SELECT 1
                FROM public.app_hybrid_rules grouped_rule
                WHERE grouped_rule.app_id = grouped_app.id
              )
            )
          )
          AND d.date BETWEEN v_start AND v_end
          AND (d.status IS NULL OR d.status <> c_cancelled);

        IF v_scheme_total_orders > 0
          AND NOT (v_app.scheme_id = ANY(v_paid_order_scheme_ids)) THEN
          SELECT earnings, calculation_method, fixed_scheme_ids
          INTO v_app_earnings, v_calculation_method, v_fixed_scheme_ids
          FROM public.calculate_order_salary_for_app(
            v_app.app_id,
            v_scheme_total_orders,
            0,
            v_fixed_scheme_ids,
            true
          );
          v_paid_order_scheme_ids := array_append(v_paid_order_scheme_ids, v_app.scheme_id);
        ELSE
          v_app_earnings := 0;
        END IF;
      ELSE
        SELECT earnings, calculation_method, fixed_scheme_ids
        INTO v_app_earnings, v_calculation_method, v_fixed_scheme_ids
        FROM public.calculate_order_salary_for_app(
          v_app.app_id,
          v_app_orders,
          0,
          v_fixed_scheme_ids,
          true
        );
      END IF;
    END IF;

    v_total_shift_days := v_total_shift_days + v_app_shift_days;
    v_base_salary := v_base_salary + v_app_earnings;

    IF v_app_orders > 0 OR v_app_shift_days > 0 OR v_app_earnings > 0 THEN
      v_platform_breakdown := v_platform_breakdown || jsonb_build_object(
        'app_id', v_app.app_id,
        'app_name', v_app.app_name,
        'scheme_id', v_app.scheme_id,
        'scheme_total_orders', v_scheme_total_orders,
        'work_type', COALESCE(v_app.work_type, c_orders),
        'calculation_method', v_calculation_method,
        'orders_count', v_app_orders,
        'shift_days', v_app_shift_days,
        'earnings', v_app_earnings
      );
    END IF;
  END LOOP;

  total_orders := v_total_orders;
  total_shift_days := v_total_shift_days;
  base_salary := v_base_salary;
  platform_breakdown := v_platform_breakdown;
  RETURN NEXT;
END;
$$;

-- Source: 20260606000002_fix_external_deductions_columns.sql
CREATE OR REPLACE FUNCTION public.calculate_employee_salary(
  p_employee_id UUID,
  p_month_year TEXT,
  p_payment_method TEXT DEFAULT NULL,
  p_manual_deduction NUMERIC DEFAULT 0,
  p_manual_deduction_note TEXT DEFAULT NULL
)
RETURNS TABLE (
  employee_id UUID,
  employee_name TEXT,
  base_salary NUMERIC,
  total_orders INTEGER,
  total_shift_days INTEGER,
  total_earnings NUMERIC,
  advance_deduction NUMERIC,
  external_deduction NUMERIC,
  manual_deduction NUMERIC,
  manual_deduction_note TEXT,
  attendance_deduction NUMERIC,
  net_salary NUMERIC,
  platform_breakdown JSONB,
  payment_method TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
DECLARE
  v_employee RECORD;
  v_start DATE;
  v_end DATE;
  v_total_orders INTEGER := 0;
  v_total_shift_days INTEGER := 0;
  v_total_earnings NUMERIC := 0;
  v_advance_deduction NUMERIC := 0;
  v_external_deduction NUMERIC := 0;
  v_attendance_deduction NUMERIC := 0;
  v_app RECORD;
  v_app_orders INTEGER := 0;
  v_app_shifts INTEGER := 0;
  v_app_earnings NUMERIC := 0;
  v_pricing_rule RECORD;
  v_hybrid_rule RECORD;
  v_hours_worked NUMERIC;
  v_day RECORD;
  v_platform_breakdown JSONB := '[]'::JSONB;
  v_platform_item JSONB;
  v_payment_method TEXT;
BEGIN
  v_start := (p_month_year || '-01')::DATE;
  v_end := (v_start + INTERVAL '1 month' - INTERVAL '1 day')::DATE;

  SELECT * INTO v_employee FROM public.employees WHERE id = p_employee_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee not found: %', p_employee_id;
  END IF;

  FOR v_app IN
    SELECT a.id, a.name, COALESCE(a.work_type, _const_work_orders()) AS work_type
    FROM public.apps a
    JOIN public.employee_apps ea ON ea.app_id = a.id
    WHERE ea.employee_id = p_employee_id
      AND ea.status = _const_employee_active()
      AND a.is_active IS TRUE
    ORDER BY a.name
  LOOP
    v_app_orders := 0;
    v_app_shifts := 0;
    v_app_earnings := 0;

    IF v_app.work_type = _const_work_orders() THEN
      SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER INTO v_app_orders
      FROM public.daily_orders AS d
      WHERE d.employee_id = p_employee_id
        AND d.app_id = v_app.id
        AND d.date BETWEEN v_start AND v_end
        AND (d.status IS NULL OR d.status <> _const_order_cancelled());
      v_total_orders := v_total_orders + v_app_orders;
      v_app_earnings := public.calc_tier_salary(v_app_orders);

    ELSIF v_app.work_type = _const_work_shift() THEN
      SELECT COUNT(*)::INTEGER INTO v_app_shifts
      FROM public.daily_shifts AS s
      WHERE s.employee_id = p_employee_id
        AND s.app_id = v_app.id
        AND s.date BETWEEN v_start AND v_end
        AND s.hours_worked > 0;
      v_total_shift_days := v_total_shift_days + v_app_shifts;

      SELECT * INTO v_pricing_rule
      FROM public.pricing_rules
      WHERE app_id = v_app.id AND is_active IS TRUE
      ORDER BY priority DESC LIMIT 1;

      IF v_pricing_rule.fixed_salary IS NOT NULL THEN
        v_app_earnings := v_app_shifts * v_pricing_rule.fixed_salary;
      ELSE
        v_app_earnings := v_app_shifts * 150;
      END IF;

    ELSIF v_app.work_type = _const_work_hybrid() THEN
      SELECT * INTO v_hybrid_rule FROM public.app_hybrid_rules WHERE app_id = v_app.id;

      IF v_hybrid_rule IS NULL THEN
        SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER INTO v_app_orders
        FROM public.daily_orders AS d
        WHERE d.employee_id = p_employee_id
          AND d.app_id = v_app.id
          AND d.date BETWEEN v_start AND v_end
          AND (d.status IS NULL OR d.status <> _const_order_cancelled());
        v_total_orders := v_total_orders + v_app_orders;
        v_app_earnings := public.calc_tier_salary(v_app_orders);
      ELSE
        FOR v_day IN
          SELECT generate_series(v_start, v_end, '1 day'::interval)::date AS day_date
        LOOP
          SELECT ds.hours_worked INTO v_hours_worked
          FROM public.daily_shifts AS ds
          WHERE ds.employee_id = p_employee_id
            AND ds.app_id = v_app.id
            AND ds.date = v_day.day_date;

          IF v_hours_worked IS NOT NULL AND v_hours_worked > 0 THEN
            v_app_earnings := v_app_earnings + v_hybrid_rule.shift_rate;
            v_total_shift_days := v_total_shift_days + 1;
          ELSE
            IF v_hybrid_rule.fallback_to_orders THEN
              SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER INTO v_app_orders
              FROM public.daily_orders AS d
              WHERE d.employee_id = p_employee_id
                AND d.app_id = v_app.id
                AND d.date = v_day.day_date
                AND (d.status IS NULL OR d.status <> _const_order_cancelled());
              v_total_orders := v_total_orders + v_app_orders;
              IF v_app_orders > 0 THEN
                v_app_earnings := v_app_earnings + public.calc_tier_salary(v_app_orders);
              END IF;
            END IF;
          END IF;
        END LOOP;
      END IF;
    END IF;

    v_total_earnings := v_total_earnings + v_app_earnings;
    v_platform_item := jsonb_build_object(
      'app_id', v_app.id,
      'app_name', v_app.name,
      'work_type', v_app.work_type,
      _const_work_orders(), v_app_orders,
      'shift_days', v_app_shifts,
      'earnings', v_app_earnings
    );
    v_platform_breakdown := v_platform_breakdown || jsonb_build_array(v_platform_item);
  END LOOP;

  -- Advance deductions (month_year is correct for advance_installments)
  SELECT COALESCE(SUM(ai.amount), 0) INTO v_advance_deduction
  FROM public.advance_installments ai
  JOIN public.advances a ON a.id = ai.advance_id
  WHERE a.employee_id = p_employee_id
    AND ai.month_year = p_month_year
    AND ai.status = _const_installment_pending();

  -- FIX: external_deductions uses apply_month (not month_year)
  --      and approval_status (not status)
  SELECT COALESCE(SUM(ed.amount), 0) INTO v_external_deduction
  FROM public.external_deductions ed
  WHERE ed.employee_id = p_employee_id
    AND ed.apply_month = p_month_year
    AND ed.approval_status = _const_approval_approved();

  v_payment_method := COALESCE(
    p_payment_method,
    CASE WHEN v_employee.iban IS NOT NULL
         THEN _const_payment_bank()
         ELSE _const_payment_cash()
    END
  );

  RETURN QUERY SELECT
    p_employee_id,
    v_employee.name::TEXT,
    v_total_earnings,
    v_total_orders,
    v_total_shift_days,
    v_total_earnings,
    v_advance_deduction,
    v_external_deduction,
    p_manual_deduction,
    p_manual_deduction_note,
    v_attendance_deduction,
    v_total_earnings - v_advance_deduction - v_external_deduction
      - p_manual_deduction - v_attendance_deduction,
    v_platform_breakdown,
    v_payment_method;
END;
$$;

-- Source: 20260628000004_prioritize_app_scheme_over_pricing_rules.sql
CREATE OR REPLACE FUNCTION public.calculate_order_salary_for_app(
  p_app_id UUID,
  p_orders INTEGER,
  p_attendance_days INTEGER DEFAULT 0,
  p_fixed_scheme_ids UUID[] DEFAULT ARRAY[]::UUID[],
  p_allow_target_bonus BOOLEAN DEFAULT true
)
RETURNS TABLE (
  earnings NUMERIC,
  calculation_method TEXT,
  fixed_scheme_ids UUID[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_orders INTEGER := GREATEST(COALESCE(p_orders, 0), 0);
  v_attendance_days INTEGER := GREATEST(COALESCE(p_attendance_days, 0), 0);
  v_rule RECORD;
  v_scheme RECORD;
  v_tier RECORD;
  v_total NUMERIC := 0;
  v_tier_orders INTEGER;
  v_fixed_ids UUID[] := COALESCE(p_fixed_scheme_ids, ARRAY[]::UUID[]);
  v_threshold INTEGER;
  v_incremental_price NUMERIC;
BEGIN
  earnings := 0;
  calculation_method := _const_work_orders();
  fixed_scheme_ids := v_fixed_ids;

  -- 1. Check for attached salary scheme FIRST
  SELECT
    ss.id,
    ss.scheme_type,
    ss.monthly_amount,
    ss.target_orders,
    ss.target_bonus
  INTO v_scheme
  FROM public.apps a
  LEFT JOIN public.salary_schemes ss ON ss.id = a.scheme_id
  WHERE a.id = p_app_id;

  IF FOUND AND v_scheme.id IS NOT NULL THEN
    IF COALESCE(v_scheme.scheme_type, 'order_based') = 'fixed_monthly' THEN
      calculation_method := _const_work_shift();
      IF v_scheme.id = ANY(v_fixed_ids) THEN
        earnings := 0;
      ELSE
        earnings := ROUND((COALESCE(v_scheme.monthly_amount, 0) / _const_days_per_month()) * v_attendance_days);
        fixed_scheme_ids := array_append(v_fixed_ids, v_scheme.id);
      END IF;
      RETURN NEXT;
      RETURN;
    END IF;

    IF v_orders <= 0 THEN
      RETURN NEXT;
      RETURN;
    END IF;

    SELECT t.*
    INTO v_tier
    FROM public.salary_scheme_tiers t
    WHERE t.scheme_id = v_scheme.id
      AND v_orders >= t.from_orders
      AND (t.to_orders IS NULL OR v_orders <= t.to_orders)
    ORDER BY t.tier_order
    LIMIT 1;

    IF NOT FOUND THEN
      SELECT t.*
      INTO v_tier
      FROM public.salary_scheme_tiers t
      WHERE t.scheme_id = v_scheme.id
      ORDER BY t.tier_order DESC
      LIMIT 1;
    END IF;

    IF FOUND THEN
      IF COALESCE(v_tier.tier_type, 'total_multiplier') = _const_tier_fixed() THEN
        v_total := COALESCE(v_tier.price_per_order, 0);
      ELSIF COALESCE(v_tier.tier_type, 'total_multiplier') = _const_tier_incremental() THEN
        v_threshold := COALESCE(v_tier.incremental_threshold, v_tier.from_orders);
        v_incremental_price := COALESCE(v_tier.incremental_price, 0);
        v_total :=
          COALESCE(v_tier.price_per_order, 0)
          + (GREATEST(v_orders - v_threshold, 0) * v_incremental_price);
      ELSIF COALESCE(v_tier.tier_type, 'total_multiplier') = 'per_order_band' THEN
        v_total := v_orders * COALESCE(v_tier.price_per_order, 0);
      ELSE
        v_total := 0;
        FOR v_tier IN
          SELECT *
          FROM public.salary_scheme_tiers
          WHERE scheme_id = v_scheme.id
          ORDER BY tier_order
        LOOP
          EXIT WHEN v_orders < v_tier.from_orders;
          v_tier_orders :=
            LEAST(v_orders, COALESCE(v_tier.to_orders, v_orders)) - v_tier.from_orders + 1;
          IF v_tier_orders > 0 THEN
            v_total := v_total + (v_tier_orders * COALESCE(v_tier.price_per_order, 0));
          END IF;
        END LOOP;
      END IF;

      IF p_allow_target_bonus
        AND COALESCE(v_scheme.target_orders, 0) > 0
        AND COALESCE(v_scheme.target_bonus, 0) > 0
        AND v_orders >= v_scheme.target_orders THEN
        v_total := v_total + v_scheme.target_bonus;
      END IF;

      earnings := ROUND(v_total);
      RETURN NEXT;
      RETURN;
    END IF;
  END IF;

  -- 2. Fallback to legacy pricing_rules if no scheme is linked (or if it unexpectedly had no tiers)
  SELECT pr.*
  INTO v_rule
  FROM public.pricing_rules pr
  WHERE pr.app_id = p_app_id
    AND pr.is_active IS TRUE
    AND v_orders >= COALESCE(pr.min_orders, 0)
    AND (pr.max_orders IS NULL OR v_orders <= pr.max_orders)
  ORDER BY pr.priority DESC, pr.min_orders ASC
  LIMIT 1;

  IF FOUND THEN
    IF v_rule.rule_type = 'fixed' THEN
      earnings := ROUND(COALESCE(v_rule.fixed_salary, 0));
    ELSIF v_rule.rule_type = _const_work_hybrid() THEN
      earnings := ROUND(
        COALESCE(v_rule.fixed_salary, 0) + (v_orders * COALESCE(v_rule.rate_per_order, 0))
      );
    ELSE
      earnings := ROUND(v_orders * COALESCE(v_rule.rate_per_order, 0));
    END IF;
    RETURN NEXT;
    RETURN;
  END IF;

  RETURN NEXT;
END;
$$;

-- Source: 20260327113000_fix_salary_employee_id_ambiguity.sql
CREATE OR REPLACE FUNCTION public.calculate_salary(
  p_employee_id uuid,
  p_month_year text,
  p_payment_method text DEFAULT 'cash',
  p_manual_deduction numeric DEFAULT 0,
  p_manual_deduction_note text DEFAULT NULL
)
RETURNS TABLE (
  employee_id uuid,
  month_year text,
  total_orders integer,
  attendance_days integer,
  base_salary numeric,
  attendance_deduction numeric,
  external_deduction numeric,
  advance_deduction numeric,
  manual_deduction numeric,
  net_salary numeric,
  calc_status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
BEGIN
  IF NOT public.is_internal_user() OR NOT public.has_permission('salary', 'approve') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  RETURN QUERY
  SELECT *
  FROM public.calculate_salary_for_employee_month(
    p_employee_id,
    p_month_year,
    p_payment_method,
    p_manual_deduction,
    p_manual_deduction_note
  );
END;
$$;

-- Source: 20260106000000_update_salary_engine_for_shifts.sql
CREATE OR REPLACE FUNCTION public.calculate_salary_for_employee_month(
  p_employee_id UUID,
  p_month_year TEXT
)
RETURNS TABLE (
  base_salary NUMERIC,
  orders_bonus NUMERIC,
  shifts_bonus NUMERIC,
  total_earnings NUMERIC,
  deductions NUMERIC,
  net_salary NUMERIC,
  breakdown JSONB
) 
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_start_date DATE;
  v_end_date DATE;
  v_tier_id UUID;
  v_base_salary NUMERIC := 0;
  v_orders_earnings NUMERIC := 0;
  v_shifts_earnings NUMERIC := 0;
  v_total_deductions NUMERIC := 0;
  v_breakdown JSONB := '[]'::jsonb;
  v_app RECORD;
  v_app_orders INT;
  v_app_shifts RECORD;
  v_hybrid_rule RECORD;
  v_pricing RECORD;
  v_app_earnings NUMERIC;
BEGIN
  -- Parse month_year (YYYY-MM)
  v_start_date := (p_month_year || '-01')::DATE;
  v_end_date := (DATE_TRUNC('month', v_start_date) + INTERVAL '1 month - 1 day')::DATE;

  -- Get employee tier
  SELECT tier_id INTO v_tier_id
  FROM employees
  WHERE id = p_employee_id;

  -- Get base salary from tier
  IF v_tier_id IS NOT NULL THEN
    SELECT base_salary INTO v_base_salary
    FROM tiers
    WHERE id = v_tier_id;
  END IF;

  v_base_salary := COALESCE(v_base_salary, 0);

  -- Loop through all active apps for this employee
  FOR v_app IN
    SELECT DISTINCT 
      a.id as app_id,
      a.name as app_name,
      a.work_type
    FROM employee_apps ea
    JOIN apps a ON a.id = ea.app_id
    WHERE ea.employee_id = p_employee_id
      AND ea.status = 'active'
      AND a.is_active IS TRUE
  LOOP
    v_app_earnings := 0;

    -- Handle based on work_type
    IF v_app.work_type = 'orders' OR v_app.work_type IS NULL THEN
      -- â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
      -- ORDERS-BASED PLATFORM
      -- â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
      
      -- Get total orders for this app
      SELECT COALESCE(SUM(orders_count), 0) INTO v_app_orders
      FROM daily_orders
      WHERE employee_id = p_employee_id
        AND app_id = v_app.app_id
        AND date >= v_start_date
        AND date <= v_end_date;

      -- Find applicable pricing rule
      SELECT * INTO v_pricing
      FROM pricing_rules
      WHERE app_id = v_app.app_id
        AND is_active IS TRUE
        AND (min_orders IS NULL OR v_app_orders >= min_orders)
        AND (max_orders IS NULL OR v_app_orders <= max_orders)
      ORDER BY priority ASC, min_orders DESC NULLS LAST
      LIMIT 1;

      -- Calculate earnings
      IF v_pricing.rule_type = 'per_order' THEN
        v_app_earnings := v_app_orders * COALESCE(v_pricing.rate_per_order, 0);
      ELSIF v_pricing.rule_type = 'fixed' THEN
        v_app_earnings := COALESCE(v_pricing.fixed_salary, 0);
      ELSIF v_pricing.rule_type = 'tiered' THEN
        v_app_earnings := v_app_orders * COALESCE(v_pricing.rate_per_order, 0);
      END IF;

      v_orders_earnings := v_orders_earnings + v_app_earnings;

      -- Add to breakdown
      v_breakdown := v_breakdown || jsonb_build_object(
        'app_id', v_app.app_id, -- NOSONAR
        'app_name', v_app.app_name, -- NOSONAR
        'work_type', 'orders', -- NOSONAR
        'orders_count', v_app_orders,
        'rate_per_order', COALESCE(v_pricing.rate_per_order, 0),
        'earnings', v_app_earnings -- NOSONAR
      );

    ELSIF v_app.work_type = 'shift' THEN
      -- â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
      -- SHIFT-BASED PLATFORM
      -- â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
      
      -- Get total hours and shifts
      SELECT 
        COALESCE(SUM(hours_worked), 0) as total_hours,
        COUNT(*) as total_shifts
      INTO v_app_shifts
      FROM daily_shifts
      WHERE employee_id = p_employee_id
        AND app_id = v_app.app_id
        AND date >= v_start_date
        AND date <= v_end_date;

      -- Find shift pricing rule
      SELECT * INTO v_pricing
      FROM pricing_rules
      WHERE app_id = v_app.app_id
        AND is_active IS TRUE
        AND rule_type = 'shift'
      ORDER BY priority ASC
      LIMIT 1;

      -- Calculate shift earnings
      IF v_pricing.id IS NOT NULL THEN
        v_app_earnings := v_app_shifts.total_hours * COALESCE(v_pricing.rate_per_order, 0);
      END IF;

      v_shifts_earnings := v_shifts_earnings + v_app_earnings;

      -- Add to breakdown
      v_breakdown := v_breakdown || jsonb_build_object(
        'app_id', v_app.app_id,
        'app_name', v_app.app_name,
        'work_type', 'shift',
        'total_hours', v_app_shifts.total_hours, -- NOSONAR
        'total_shifts', v_app_shifts.total_shifts,
        'rate_per_hour', COALESCE(v_pricing.rate_per_order, 0),
        'earnings', v_app_earnings
      );

    ELSIF v_app.work_type = 'hybrid' THEN
      -- â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
      -- HYBRID PLATFORM (Ninja-style)
      -- â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
      
      -- Get hybrid rules
      SELECT * INTO v_hybrid_rule
      FROM app_hybrid_rules
      WHERE app_id = v_app.app_id
      LIMIT 1;

      -- Get shift data
      SELECT 
        COALESCE(SUM(hours_worked), 0) as total_hours,
        COUNT(*) as total_shifts
      INTO v_app_shifts
      FROM daily_shifts
      WHERE employee_id = p_employee_id
        AND app_id = v_app.app_id
        AND date >= v_start_date
        AND date <= v_end_date;

      -- Check if minimum hours met
      IF v_app_shifts.total_hours >= COALESCE(v_hybrid_rule.min_hours_for_shift, 0) THEN
        -- Pay shift rate
        v_app_earnings := COALESCE(v_hybrid_rule.shift_rate, 0);
        
        v_breakdown := v_breakdown || jsonb_build_object(
          'app_id', v_app.app_id,
          'app_name', v_app.app_name,
          'work_type', 'hybrid',
          'calculation_method', 'shift', -- NOSONAR
          'total_hours', v_app_shifts.total_hours,
          'min_hours_required', v_hybrid_rule.min_hours_for_shift, -- NOSONAR
          'shift_rate', v_hybrid_rule.shift_rate,
          'earnings', v_app_earnings
        );
        
        v_shifts_earnings := v_shifts_earnings + v_app_earnings;
      ELSE
        -- Fallback to orders if allowed
        IF COALESCE(v_hybrid_rule.fallback_to_orders, false) THEN
          -- Get orders
          SELECT COALESCE(SUM(orders_count), 0) INTO v_app_orders
          FROM daily_orders
          WHERE employee_id = p_employee_id
            AND app_id = v_app.app_id
            AND date >= v_start_date
            AND date <= v_end_date;

          -- Find pricing rule
          SELECT * INTO v_pricing
          FROM pricing_rules
          WHERE app_id = v_app.app_id
            AND is_active IS TRUE
            AND (min_orders IS NULL OR v_app_orders >= min_orders)
            AND (max_orders IS NULL OR v_app_orders <= max_orders)
          ORDER BY priority ASC, min_orders DESC NULLS LAST
          LIMIT 1;

          -- Calculate from orders
          IF v_pricing.rule_type = 'per_order' THEN
            v_app_earnings := v_app_orders * COALESCE(v_pricing.rate_per_order, 0);
          ELSIF v_pricing.rule_type = 'fixed' THEN
            v_app_earnings := COALESCE(v_pricing.fixed_salary, 0);
          END IF;

          v_breakdown := v_breakdown || jsonb_build_object(
            'app_id', v_app.app_id,
            'app_name', v_app.app_name,
            'work_type', 'hybrid',
            'calculation_method', 'orders_fallback',
            'total_hours', v_app_shifts.total_hours,
            'min_hours_required', v_hybrid_rule.min_hours_for_shift,
            'orders_count', v_app_orders,
            'rate_per_order', COALESCE(v_pricing.rate_per_order, 0),
            'earnings', v_app_earnings
          );

          v_orders_earnings := v_orders_earnings + v_app_earnings;
        ELSE
          -- No payment
          v_breakdown := v_breakdown || jsonb_build_object(
            'app_id', v_app.app_id,
            'app_name', v_app.app_name,
            'work_type', 'hybrid',
            'calculation_method', 'none',
            'total_hours', v_app_shifts.total_hours,
            'min_hours_required', v_hybrid_rule.min_hours_for_shift,
            'earnings', 0
          );
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- Calculate deductions (advances installments)
  SELECT COALESCE(SUM(installment_amount), 0) INTO v_total_deductions
  FROM advance_installments
  WHERE advance_id IN (
    SELECT id FROM advances 
    WHERE employee_id = p_employee_id 
      AND status = 'active'
  )
  AND month_year = p_month_year
  AND status = 'pending';

  -- Return results
  RETURN QUERY SELECT
    v_base_salary,
    v_orders_earnings,
    v_shifts_earnings,
    v_base_salary + v_orders_earnings + v_shifts_earnings as total_earnings,
    v_total_deductions,
    v_base_salary + v_orders_earnings + v_shifts_earnings - v_total_deductions as net_salary,
    v_breakdown;
END;
$$;

-- Source: 20260716010000_group_platform_orders_by_salary_scheme.sql
CREATE OR REPLACE FUNCTION public.calculate_salary_for_employee_month(
  p_employee_id UUID,
  p_month_year TEXT,
  p_payment_method TEXT DEFAULT _const_payment_cash(),
  p_manual_deduction NUMERIC DEFAULT 0,
  p_manual_deduction_note TEXT DEFAULT NULL
)
RETURNS TABLE (
  employee_id UUID,
  month_year TEXT,
  total_orders INTEGER,
  total_shift_days INTEGER,
  base_salary NUMERIC,
  attendance_deduction NUMERIC,
  external_deduction NUMERIC,
  advance_deduction NUMERIC,
  manual_deduction NUMERIC,
  net_salary NUMERIC,
  calc_status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public /* NOSONAR */
AS $$
DECLARE
  v_platform_pay RECORD;
  v_attendance_deduction NUMERIC := 0;
  v_external_deduction NUMERIC := 0;
  v_advance_deduction NUMERIC := 0;
  v_net NUMERIC;
  c_approved TEXT := _const_approval_approved();
  c_pending TEXT := _const_installment_pending();
  c_deferred TEXT := _const_installment_deferred();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.employees e WHERE e.id = p_employee_id) THEN
    RAISE EXCEPTION 'Employee not found';
  END IF;

  SELECT *
  INTO v_platform_pay
  FROM public.calculate_employee_platform_pay(p_employee_id, p_month_year);

  SELECT COALESCE(SUM(ed.amount), 0)
  INTO v_external_deduction
  FROM public.external_deductions ed
  WHERE ed.employee_id = p_employee_id
    AND ed.apply_month = p_month_year
    AND ed.approval_status = c_approved;

  SELECT COALESCE(SUM(ai.amount), 0)
  INTO v_advance_deduction
  FROM public.advances advance_record
  JOIN public.advance_installments ai ON ai.advance_id = advance_record.id
  WHERE advance_record.employee_id = p_employee_id
    AND ai.month_year = p_month_year
    AND ai.status IN (c_pending, c_deferred);

  v_net := GREATEST(
    COALESCE(v_platform_pay.base_salary, 0)
      - v_attendance_deduction
      - v_external_deduction
      - v_advance_deduction
      - COALESCE(p_manual_deduction, 0),
    0
  );

  INSERT INTO public.salary_records (
    employee_id,
    month_year,
    base_salary,
    attendance_deduction,
    external_deduction,
    advance_deduction,
    manual_deduction,
    manual_deduction_note,
    net_salary,
    payment_method,
    calc_status,
    calc_source,
    is_approved,
    sheet_snapshot
  )
  VALUES (
    p_employee_id,
    p_month_year,
    COALESCE(v_platform_pay.base_salary, 0),
    v_attendance_deduction,
    v_external_deduction,
    v_advance_deduction,
    COALESCE(p_manual_deduction, 0),
    p_manual_deduction_note,
    v_net,
    COALESCE(NULLIF(TRIM(p_payment_method), ''), _const_payment_cash()),
    _const_calc_calculated(),
    'engine_v7_grouped_scheme_orders',
    false,
    NULL
  )
  ON CONFLICT ON CONSTRAINT salary_records_employee_id_month_year_key
  DO UPDATE SET
    base_salary = EXCLUDED.base_salary,
    attendance_deduction = EXCLUDED.attendance_deduction,
    external_deduction = EXCLUDED.external_deduction,
    advance_deduction = EXCLUDED.advance_deduction,
    manual_deduction = EXCLUDED.manual_deduction,
    manual_deduction_note = EXCLUDED.manual_deduction_note,
    net_salary = EXCLUDED.net_salary,
    payment_method = EXCLUDED.payment_method,
    calc_status = EXCLUDED.calc_status,
    calc_source = EXCLUDED.calc_source,
    updated_at = now()
  RETURNING
    public.salary_records.employee_id,
    public.salary_records.month_year,
    COALESCE(v_platform_pay.total_orders, 0),
    COALESCE(v_platform_pay.total_shift_days, 0),
    public.salary_records.base_salary,
    public.salary_records.attendance_deduction,
    public.salary_records.external_deduction,
    public.salary_records.advance_deduction,
    public.salary_records.manual_deduction,
    public.salary_records.net_salary,
    public.salary_records.calc_status
  INTO
    employee_id,
    month_year,
    total_orders,
    total_shift_days,
    base_salary,
    attendance_deduction,
    external_deduction,
    advance_deduction,
    manual_deduction,
    net_salary,
    calc_status;

  RETURN NEXT;
END;
$$;

-- Source: 20260725231000_protect_approved_salary_records.sql
CREATE OR REPLACE FUNCTION public.calculate_salary_for_month(
  p_month_year text,
  p_payment_method text DEFAULT 'cash'
)
RETURNS TABLE (
  employee_id uuid,
  month_year text,
  total_orders integer,
  total_shift_days integer,
  base_salary numeric,
  attendance_deduction numeric,
  external_deduction numeric,
  advance_deduction numeric,
  manual_deduction numeric,
  net_salary numeric,
  calc_status text
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  visible_employee record;
BEGIN
  FOR visible_employee IN
    SELECT employee.id
    FROM public.employees AS employee
    WHERE public.is_salary_month_visible_employee(
      employee.id,
      p_month_year,
      COALESCE(employee.status::text, ''),
      COALESCE(employee.sponsorship_status::text, ''),
      employee.job_title
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.salary_records AS approved_salary
      WHERE approved_salary.employee_id = employee.id
        AND approved_salary.month_year = p_month_year
        AND approved_salary.is_approved
    )
    ORDER BY employee.name
  LOOP
    RETURN QUERY
    SELECT *
    FROM public.calculate_salary_for_employee_month(
      visible_employee.id,
      p_month_year,
      p_payment_method,
      0,
      NULL
    );
  END LOOP;
END;
$$;

-- Source: 20260810140000_leave_attendance_and_settlement.sql
CREATE OR REPLACE FUNCTION public.cancel_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_req      public.leave_requests%ROWTYPE;
  v_deducted numeric(6,2);
BEGIN
  IF NOT public.has_permission('leaves', 'write') THEN
    RAISE EXCEPTION 'لا تملك صلاحية تعديل الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_req FROM public.leave_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود';
  END IF;
  IF v_req.status NOT IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'الطلب حالته «%» ولا يمكن إلغاؤه', v_req.status;
  END IF;

  UPDATE public.leave_requests
  SET status     = 'cancelled',
      updated_at = now()
  WHERE id = p_request_id;

  SELECT -days INTO v_deducted
  FROM public.leave_ledger
  WHERE ref_id = p_request_id AND source = 'request';

  IF v_deducted IS NOT NULL AND v_deducted <> 0 THEN
    INSERT INTO public.leave_ledger
      (employee_id, entry_date, days, source, ref_id, note, created_by)
    VALUES (
      v_req.employee_id,
      CURRENT_DATE,
      v_deducted,
      'adjustment',
      p_request_id,
      COALESCE(p_note, format('إعادة رصيد بعد إلغاء إجازة %s → %s', v_req.start_date, v_req.end_date)),
      auth.uid()
    );
  END IF;

  PERFORM public.revoke_leave_from_attendance(p_request_id);
END;
$$;

-- Source: 20260410000000_performance_engine_foundation.sql
CREATE OR REPLACE FUNCTION public.capture_salary_month_snapshot(
  p_month_year TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_snapshot JSONB;
  v_summary JSONB;
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'finance')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'employee_id', sr.employee_id,
        'month_year', sr.month_year,
        'base_salary', COALESCE(sr.base_salary, 0),
        'allowances', COALESCE(sr.allowances, 0),
        'attendance_deduction', COALESCE(sr.attendance_deduction, 0),
        'advance_deduction', COALESCE(sr.advance_deduction, 0),
        'external_deduction', COALESCE(sr.external_deduction, 0),
        'manual_deduction', COALESCE(sr.manual_deduction, 0),
        'net_salary', COALESCE(sr.net_salary, 0),
        'is_approved', COALESCE(sr.is_approved, false),
        'payment_method', sr.payment_method,
        'sheet_snapshot', sr.sheet_snapshot
      )
      ORDER BY sr.employee_id
    ),
    '[]'::jsonb
  )
  INTO v_snapshot
  FROM public.salary_records AS sr
  WHERE sr.month_year = p_month_year;

  SELECT jsonb_build_object(
    'month_year', p_month_year,
    'records_count', COUNT(*)::INTEGER,
    'approved_count', COUNT(*) FILTER (WHERE COALESCE(sr.is_approved, false))::INTEGER,
    'total_base_salary', COALESCE(SUM(sr.base_salary), 0),
    'total_net_salary', COALESCE(SUM(sr.net_salary), 0),
    'captured_at', now()
  )
  INTO v_summary
  FROM public.salary_records AS sr
  WHERE sr.month_year = p_month_year;

  INSERT INTO public.salary_month_snapshots (
    month_year,
    snapshot,
    summary,
    captured_by,
    captured_at
  )
  VALUES (
    p_month_year,
    COALESCE(v_snapshot, '[]'::jsonb),
    COALESCE(v_summary, '{}'::jsonb),
    auth.uid(),
    now()
  )
  ON CONFLICT (month_year)
  DO UPDATE SET
    snapshot = EXCLUDED.snapshot,
    summary = EXCLUDED.summary,
    captured_by = EXCLUDED.captured_by,
    captured_at = EXCLUDED.captured_at,
    updated_at = now();

  RETURN COALESCE(v_summary, '{}'::jsonb);
END;
$$;

-- Source: 20260425000000_check_employee_operational_records.sql
CREATE OR REPLACE FUNCTION public.check_employee_operational_records(p_employee_id UUID)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.daily_orders        WHERE employee_id = p_employee_id
    UNION ALL
    SELECT 1 FROM public.advances            WHERE employee_id = p_employee_id
    UNION ALL
    SELECT 1 FROM public.attendance          WHERE employee_id = p_employee_id
    UNION ALL
    SELECT 1 FROM public.vehicle_assignments WHERE employee_id = p_employee_id
    UNION ALL
    SELECT 1 FROM public.platform_accounts   WHERE employee_id = p_employee_id
    UNION ALL
    SELECT 1 FROM public.salary_records      WHERE employee_id = p_employee_id
  );
$$;

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
CREATE OR REPLACE FUNCTION public.check_in(
  p_employee_id uuid,
  p_checkin_at timestamptz DEFAULT now()
)
RETURNS public.attendance
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
DECLARE
  v_row public.attendance;
  v_date date := (p_checkin_at AT TIME ZONE 'UTC')::date;
  v_time time := (p_checkin_at AT TIME ZONE 'UTC')::time;
  v_start time := time '09:00:00';
BEGIN
  IF NOT public.is_internal_user() OR NOT public.has_permission('attendance' /* NOSONAR */, 'write' /* NOSONAR */) THEN
    RAISE EXCEPTION 'forbidden'; /* NOSONAR */
  END IF;

  IF p_employee_id IS NULL THEN
    RAISE EXCEPTION 'employee_id is required'; /* NOSONAR */
  END IF;

  INSERT INTO public.attendance (employee_id, date, status, check_in, late)
  VALUES (p_employee_id, v_date, 'present'::public.attendance_status, v_time, v_time > v_start) /* NOSONAR */
  ON CONFLICT (employee_id, date)
  DO UPDATE SET
    check_in = EXCLUDED.check_in,
    status = 'present'::public.attendance_status, /* NOSONAR */
    late = EXCLUDED.late
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- Source: 20260405000000_add_shifts_and_hybrid_work_types.sql
CREATE OR REPLACE FUNCTION check_no_overlap_orders_shifts()
RETURNS TRIGGER AS $$
BEGIN
  -- If inserting/updating daily_shifts, check for existing orders
  IF TG_TABLE_NAME = 'daily_shifts' THEN
    IF EXISTS (
      SELECT 1 FROM daily_orders 
      WHERE employee_id = NEW.employee_id 
        AND app_id = NEW.app_id 
        AND date = NEW.date
    ) THEN
      RAISE EXCEPTION 'Ù„Ø§ ÙŠÙ…ÙƒÙ† ØªØ³Ø¬ÙŠÙ„ Ø¯ÙˆØ§Ù… ÙÙŠ ÙŠÙˆÙ… ÙŠØØªÙˆÙŠ Ø¹Ù„Ù‰ Ø·Ù„Ø¨Ø§Øª Ù„Ù†ÙØ³ Ø§Ù„Ù…ÙˆØ¸Ù ÙˆØ§Ù„Ù…Ù†ØµØ©';
    END IF;
  END IF;
  
  -- If inserting/updating daily_orders, check for existing shifts
  IF TG_TABLE_NAME = 'daily_orders' THEN
    IF EXISTS (
      SELECT 1 FROM daily_shifts 
      WHERE employee_id = NEW.employee_id 
        AND app_id = NEW.app_id 
        AND date = NEW.date
    ) THEN
      RAISE EXCEPTION 'Ù„Ø§ ÙŠÙ…ÙƒÙ† ØªØ³Ø¬ÙŠÙ„ Ø·Ù„Ø¨Ø§Øª ÙÙŠ ÙŠÙˆÙ… ÙŠØØªÙˆÙŠ Ø¹Ù„Ù‰ Ø¯ÙˆØ§Ù… Ù„Ù†ÙØ³ Ø§Ù„Ù…ÙˆØ¸Ù ÙˆØ§Ù„Ù…Ù†ØµØ©';
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
CREATE OR REPLACE FUNCTION public.check_out(
  p_employee_id uuid,
  p_checkout_at timestamptz DEFAULT now()
)
RETURNS public.attendance
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
DECLARE
  v_row public.attendance;
  v_date date := (p_checkout_at AT TIME ZONE 'UTC')::date;
  v_time time := (p_checkout_at AT TIME ZONE 'UTC')::time;
  v_end time := time '18:00:00';
  v_hours numeric(6,2);
BEGIN
  IF NOT public.is_internal_user() OR NOT public.has_permission('attendance' /* NOSONAR */, 'write' /* NOSONAR */) THEN
    RAISE EXCEPTION 'forbidden'; /* NOSONAR */
  END IF;

  IF p_employee_id IS NULL THEN
    RAISE EXCEPTION 'employee_id is required'; /* NOSONAR */
  END IF;

  SELECT * INTO v_row
  FROM public.attendance a
  WHERE a.employee_id = p_employee_id
    AND a.date = v_date
  LIMIT 1;

  IF v_row.id IS NULL OR v_row.check_in IS NULL THEN
    RAISE EXCEPTION 'No check-in found for this employee/date';
  END IF;

  v_hours := ROUND(GREATEST(EXTRACT(EPOCH FROM (v_time - v_row.check_in)), 0) / 3600.0, 2);

  UPDATE public.attendance
  SET
    check_out = v_time,
    total_hours = v_hours,
    early_leave = (v_time < v_end)
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- Source: 20260812001000_maintenance_invoices_required.sql
CREATE OR REPLACE FUNCTION public.create_maintenance_invoice_with_items(
  p_invoice_number TEXT,
  p_invoice_date DATE,
  p_supplier TEXT,
  p_attachment_url TEXT,
  p_items JSONB
)
RETURNS TABLE (
  id UUID,
  invoice_number TEXT,
  invoice_date DATE,
  supplier TEXT,
  attachment_url TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_invoice_id UUID;
  v_item JSONB;
  v_name TEXT;
  v_quantity NUMERIC;
  v_unit_cost NUMERIC;
BEGIN
  IF length(btrim(coalesce(p_invoice_number, ''))) = 0
     OR p_invoice_date IS NULL
     OR length(btrim(coalesce(p_supplier, ''))) = 0
     OR length(btrim(coalesce(p_attachment_url, ''))) = 0 THEN
    RAISE EXCEPTION 'رقم الفاتورة وتاريخها والمورد وملفها حقول إلزامية';
  END IF;

  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'يجب إضافة بند واحد على الأقل إلى الفاتورة';
  END IF;

  INSERT INTO public.maintenance_invoices (invoice_number, invoice_date, supplier, attachment_url)
  VALUES (btrim(p_invoice_number), p_invoice_date, btrim(p_supplier), btrim(p_attachment_url))
  RETURNING maintenance_invoices.id INTO v_invoice_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_name := btrim(coalesce(v_item ->> 'name_ar', ''));
    v_quantity := (v_item ->> 'quantity')::NUMERIC;
    v_unit_cost := (v_item ->> 'unit_cost')::NUMERIC;

    IF length(v_name) = 0 OR v_quantity IS NULL OR v_quantity <= 0 OR v_unit_cost IS NULL OR v_unit_cost < 0 THEN
      RAISE EXCEPTION 'كل بند يحتاج اسماً وكمية موجبة وسعر شراء صحيحاً';
    END IF;

    INSERT INTO public.spare_parts (
      name_ar, stock_quantity, min_stock_alert, unit, unit_cost, supplier,
      invoice_id, invoice_number, invoice_date, invoice_attachment_url
    ) VALUES (
      v_name, v_quantity, 5, 'قطعة', v_unit_cost, btrim(p_supplier),
      v_invoice_id, btrim(p_invoice_number), p_invoice_date, btrim(p_attachment_url)
    );
  END LOOP;

  RETURN QUERY
  SELECT invoice.id, invoice.invoice_number, invoice.invoice_date, invoice.supplier, invoice.attachment_url, invoice.created_at
  FROM public.maintenance_invoices AS invoice
  WHERE invoice.id = v_invoice_id;
END;
$$;

-- Source: 20260327101500_fix_dashboard_overview_city_enum_unknown.sql
CREATE OR REPLACE FUNCTION public.dashboard_overview_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
DECLARE
  v_start DATE := to_date(p_month_year || '-01', 'YYYY-MM-DD');
  v_end DATE := (v_start + INTERVAL '1 month - 1 day')::date;
  v_prev_start DATE := (v_start - INTERVAL '1 month')::date;
  v_prev_end DATE := (v_start - INTERVAL '1 day')::date;
  v_week_start DATE := (p_today - INTERVAL '6 day')::date;
BEGIN
  IF NOT (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin')
      OR has_role(auth.uid(), 'hr')
      OR has_role(auth.uid(), 'finance')
      OR has_role(auth.uid(), 'operations')
    )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  RETURN (
    WITH
      apps_active AS (
        SELECT a.id, a.name, COALESCE(a.brand_color, '#6366f1') AS brand_color, COALESCE(a.text_color, '#ffffff') AS text_color /* NOSONAR */
        FROM public.apps a
        WHERE a.is_active IS TRUE
      ),
      emp_details AS (
        SELECT e.id, e.city, e.license_status, e.sponsorship_status
        FROM public.employees e
        WHERE e.status = 'active'
      ),
      att_today AS (
        SELECT
          COUNT(*) FILTER (WHERE a.status = 'present')::INT AS present,
          COUNT(*) FILTER (WHERE a.status = 'absent')::INT  AS absent,
          COUNT(*) FILTER (WHERE a.status = 'late')::INT    AS late,
          COUNT(*) FILTER (WHERE a.status = 'leave')::INT   AS leave,
          COUNT(*) FILTER (WHERE a.status = 'sick')::INT    AS sick
        FROM public.attendance a
        WHERE a.date = p_today
      ),
      att_week AS (
        SELECT
          a.date::TEXT AS date,
          COUNT(*) FILTER (WHERE a.status = 'present')::INT AS present,
          COUNT(*) FILTER (WHERE a.status = 'absent')::INT  AS absent,
          COUNT(*) FILTER (WHERE a.status = 'late')::INT    AS late,
          COUNT(*) FILTER (WHERE a.status = 'leave')::INT   AS leave,
          COUNT(*) FILTER (WHERE a.status = 'sick')::INT    AS sick
        FROM public.attendance a
        WHERE a.date BETWEEN v_week_start AND p_today
        GROUP BY a.date
        ORDER BY a.date
      ),
      prev_month_orders AS (
        SELECT COALESCE(SUM(d.orders_count), 0)::INT AS total
        FROM public.daily_orders d
        WHERE d.date BETWEEN v_prev_start AND v_prev_end
      ),
      best_rate AS (
        SELECT DISTINCT ON (pr.app_id)
          pr.app_id,
          COALESCE(pr.rate_per_order, 0)::NUMERIC AS rate
        FROM public.pricing_rules pr
        WHERE pr.is_active IS TRUE
          AND pr.rule_type = 'per_order'
          AND pr.min_orders = 0
          AND pr.max_orders IS NULL
          AND pr.rate_per_order IS NOT NULL
        ORDER BY pr.app_id, COALESCE(pr.priority, 0) DESC
      ),
      targets AS (
        SELECT t.app_id, COALESCE(t.target_orders, 0)::INT AS target_orders
        FROM public.app_targets t
        WHERE t.month_year = p_month_year
      ),
      orders_by_app AS (
        SELECT
          d.app_id,
          COALESCE(a.name, '—') AS app,
          COALESCE(a.brand_color, '#6366f1') AS brand_color, /* NOSONAR */
          COALESCE(a.text_color, '#ffffff') AS text_color, /* NOSONAR */
          COALESCE(SUM(d.orders_count), 0)::INT AS orders,
          COUNT(DISTINCT d.employee_id)::INT AS riders,
          COALESCE(t.target_orders, 0)::INT AS target,
          COALESCE(br.rate, 0)::NUMERIC AS rate_per_order,
          (COALESCE(SUM(d.orders_count), 0) * COALESCE(br.rate, 0))::NUMERIC AS est_revenue
        FROM public.daily_orders d
        LEFT JOIN apps_active a ON a.id = d.app_id
        LEFT JOIN targets t ON t.app_id = d.app_id
        LEFT JOIN best_rate br ON br.app_id = d.app_id
        WHERE d.date BETWEEN v_start AND LEAST(v_end, p_today)
        GROUP BY d.app_id, a.name, a.brand_color, a.text_color, t.target_orders, br.rate
        ORDER BY orders DESC
      ),
      orders_by_city AS (
        SELECT
          COALESCE(e.city::TEXT, 'unknown') AS city, -- NOSONAR
          COALESCE(SUM(d.orders_count), 0)::INT AS orders
        FROM public.daily_orders d
        JOIN public.employees e ON e.id = d.employee_id
        WHERE d.date BETWEEN v_start AND LEAST(v_end, p_today)
          AND e.city::TEXT IN ('makkah', 'jeddah')
        GROUP BY e.city
        ORDER BY orders DESC
      ),
      rider_app AS (
        SELECT
          d.employee_id,
          d.app_id,
          COALESCE(SUM(d.orders_count), 0)::INT AS orders,
          ROW_NUMBER() OVER (PARTITION BY d.employee_id ORDER BY COALESCE(SUM(d.orders_count), 0) DESC) AS rn
        FROM public.daily_orders d
        WHERE d.date BETWEEN v_start AND LEAST(v_end, p_today)
        GROUP BY d.employee_id, d.app_id
      ),
      riders AS (
        SELECT
          r.employee_id,
          COALESCE(e.name, '') AS name,
          r.orders,
          r.app_id,
          COALESCE(a.name, '—') AS app,
          COALESCE(a.brand_color, '#6366f1') AS app_color /* NOSONAR */
        FROM rider_app r
        LEFT JOIN public.employees e ON e.id = r.employee_id
        LEFT JOIN apps_active a ON a.id = r.app_id
        WHERE r.rn = 1
        ORDER BY r.orders DESC
      ),
      recent_activity AS (
        SELECT al.action, al.table_name, al.created_at, al.user_id
        FROM public.audit_log al
        ORDER BY al.created_at DESC
        LIMIT 6
      ),
      counts AS (
        SELECT
          (SELECT COUNT(*)::INT FROM public.vehicles v WHERE v.status = 'active') AS active_vehicles,
          (SELECT COUNT(*)::INT FROM public.alerts al WHERE al.is_resolved IS FALSE) AS active_alerts,
          (SELECT COUNT(*)::INT FROM apps_active) AS active_apps
      ),
      totals AS (
        SELECT
          COALESCE((SELECT SUM(o.orders)::INT FROM orders_by_app o), 0) AS total_orders,
          COALESCE((SELECT SUM(o.est_revenue)::NUMERIC FROM orders_by_app o), 0) AS est_revenue_total
      )
    SELECT jsonb_build_object( -- NOSONAR
      'monthYear', p_month_year,
      'today', p_today::TEXT,
      'apps', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.name) FROM apps_active a), '[]'::jsonb),
      'empDetails', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM emp_details e), '[]'::jsonb),
      'attendanceToday', (SELECT to_jsonb(t) FROM att_today t),
      'attendanceWeek', COALESCE((SELECT jsonb_agg(to_jsonb(w) ORDER BY w.date) FROM att_week w), '[]'::jsonb),
      'ordersByApp', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object( -- NOSONAR
            'appId', o.app_id,
            'app', o.app,
            'orders', o.orders,
            'riders', o.riders,
            'brandColor', o.brand_color,
            'textColor', o.text_color,
            'target', o.target,
            'estRevenue', ROUND(o.est_revenue)
          )
          ORDER BY o.orders DESC
        )
        FROM orders_by_app o
      ), '[]'::jsonb),
      'ordersByCity', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.orders DESC) FROM orders_by_city c), '[]'::jsonb),
      'riders', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object( -- NOSONAR
            'employee_id', r.employee_id,
            'name', r.name,
            'orders', r.orders,
            'appId', r.app_id,
            'app', r.app,
            'appColor', r.app_color
          )
          ORDER BY r.orders DESC
        )
        FROM riders r
      ), '[]'::jsonb),
      'recentActivity', COALESCE((SELECT jsonb_agg(to_jsonb(ra) ORDER BY ra.created_at DESC) FROM recent_activity ra), '[]'::jsonb),
      'kpis', jsonb_build_object( -- NOSONAR
        'prevMonthOrders', (SELECT total FROM prev_month_orders),
        'activeVehicles', (SELECT active_vehicles FROM counts),
        'activeAlerts', (SELECT active_alerts FROM counts),
        'activeApps', (SELECT active_apps FROM counts),
        'totalOrders', (SELECT total_orders FROM totals),
        'estRevenueTotal', (SELECT est_revenue_total FROM totals)
      )
    )
  );
END;
$$;

-- Source: 20260714000000_system_integration_performance.sql
CREATE OR REPLACE FUNCTION public.dashboard_overview_rpc(
  p_month integer,
  p_year integer,
  p_today date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
DECLARE
  v_month_year text;
BEGIN
  IF p_month IS NULL OR p_year IS NULL THEN
    RAISE EXCEPTION 'p_month and p_year are required';
  END IF;

  v_month_year := to_char(make_date(p_year, p_month, 1), 'YYYY-MM');
  RETURN public.dashboard_overview_rpc(v_month_year, COALESCE(p_today, CURRENT_DATE));
END;
$$;

-- Source: 20260714000000_system_integration_performance.sql
CREATE OR REPLACE FUNCTION public.dashboard_overview_rpc(
  p_cip text,
  p_month integer,
  p_year integer,
  p_today date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
BEGIN
  PERFORM p_cip;
  RETURN public.dashboard_overview_rpc(p_month, p_year, COALESCE(p_today, CURRENT_DATE));
END;
$$;

-- Source: 20260714000000_system_integration_performance.sql
CREATE OR REPLACE FUNCTION public.dashboard_overview_rpc(
  p_cip text,
  p_monthly_year text,
  p_today date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
BEGIN
  PERFORM p_cip;
  RETURN public.dashboard_overview_rpc(p_monthly_year, COALESCE(p_today, CURRENT_DATE));
END;
$$;

-- Source: 20260714000000_system_integration_performance.sql
CREATE OR REPLACE FUNCTION public.dashboard_overview(
  p_month integer,
  p_year integer,
  p_today date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
  SELECT public.dashboard_overview_rpc(p_month, p_year, COALESCE(p_today, CURRENT_DATE));
$$;

CREATE OR REPLACE FUNCTION public.dashboard_overview(
  p_cip text,
  p_month integer,
  p_year integer,
  p_today date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
  SELECT public.dashboard_overview_rpc(p_cip, p_month, p_year, COALESCE(p_today, CURRENT_DATE));
$$;

CREATE OR REPLACE FUNCTION public.dashboard_overview(
  p_cip text,
  p_monthly_year text,
  p_today date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
  SELECT public.dashboard_overview_rpc(p_monthly_year, COALESCE(p_today, CURRENT_DATE));
$$;

-- Source: 20260328223000_fix_function_search_path.sql
CREATE OR REPLACE FUNCTION public.deduct_spare_part_stock()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public /* NOSONAR */
AS $$
BEGIN
  UPDATE public.spare_parts sp
  SET stock_quantity = sp.stock_quantity - NEW.quantity_used,
      updated_at = now()
  WHERE sp.id = NEW.part_id;

  IF (SELECT sp2.stock_quantity FROM public.spare_parts sp2 WHERE sp2.id = NEW.part_id) < 0 THEN
    RAISE EXCEPTION 'Ø§Ù„Ù…Ø®Ø²ÙˆÙ† ØºÙŠØ± ÙƒØ§ÙÙ Ù„Ù„Ù‚Ø·Ø¹Ø© Ø§Ù„Ù…Ø·Ù„ÙˆØ¨Ø©';
  END IF;

  RETURN NEW;
END;
$$;

-- Source: 20260726001000_fix_supabase_linter_findings.sql
CREATE OR REPLACE FUNCTION public.employee_in_my_company(_employee_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.employee_in_my_company(_employee_id);
$$;

-- Source: 20260327054600_fix_enforce_rate_limit_returning_alias.sql
CREATE OR REPLACE FUNCTION public.enforce_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS TABLE (
  allowed boolean,
  remaining integer,
  reset_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
DECLARE
  v_now timestamptz := now();
  v_window_start timestamptz;
  v_count integer;
BEGIN
  IF p_key IS NULL OR length(btrim(p_key)) = 0 THEN
    RAISE EXCEPTION 'p_key is required';
  END IF;
  IF p_limit <= 0 THEN
    RAISE EXCEPTION 'p_limit must be > 0';
  END IF;
  IF p_window_seconds <= 0 THEN
    RAISE EXCEPTION 'p_window_seconds must be > 0';
  END IF;

  v_window_start := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );

  INSERT INTO public.edge_rate_limits AS rl (key, window_start, request_count, updated_at)
  VALUES (p_key, v_window_start, 1, v_now)
  ON CONFLICT (key) DO UPDATE SET
    window_start = CASE
      WHEN rl.window_start = EXCLUDED.window_start THEN rl.window_start
      ELSE EXCLUDED.window_start
    END,
    request_count = CASE
      WHEN rl.window_start = EXCLUDED.window_start THEN rl.request_count + 1
      ELSE 1
    END,
    updated_at = v_now
  RETURNING rl.request_count INTO v_count;

  RETURN QUERY
  SELECT
    (v_count <= p_limit) AS allowed,
    GREATEST(p_limit - v_count, 0) AS remaining,
    v_window_start + (p_window_seconds || ' seconds')::interval AS reset_at;
END;
$$;

-- Source: 20260606000004_fix_emp_status_search_path.sql
CREATE OR REPLACE FUNCTION public.eq_emp_status_text(a public.employee_status, b text)
  RETURNS boolean LANGUAGE sql IMMUTABLE STRICT
  SET search_path = public /* NOSONAR */
AS $$ SELECT a::text = b; $$;

-- Source: 20260606000004_fix_emp_status_search_path.sql
CREATE OR REPLACE FUNCTION public.eq_text_emp_status(a text, b public.employee_status)
  RETURNS boolean LANGUAGE sql IMMUTABLE STRICT
  SET search_path = public /* NOSONAR */
AS $$ SELECT a = b::text; $$;

-- Source: 20260328223000_fix_function_search_path.sql
CREATE OR REPLACE FUNCTION public.fill_maintenance_employee()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public /* NOSONAR */
AS $$
BEGIN
  IF NEW.employee_id IS NULL THEN
    SELECT va.employee_id INTO NEW.employee_id
    FROM public.vehicle_assignments va
    WHERE va.vehicle_id = NEW.vehicle_id
      AND va.returned_at IS NULL
    ORDER BY va.created_at DESC NULLS LAST
    LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

-- Source: 20260811172451_add_vehicle_rental_assignments.sql
CREATE OR REPLACE FUNCTION public.find_rental_vehicle_for_violation(p_plate text, p_incident_date date)
RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT rental.vehicle_id
  FROM public.vehicle_rental_assignments rental
  JOIN public.vehicles vehicle ON vehicle.id = rental.vehicle_id
  WHERE rental.start_date <= p_incident_date
    AND (rental.end_date IS NULL OR rental.end_date >= p_incident_date)
    AND (
      regexp_replace(upper(coalesce(vehicle.plate_number, '')), '\s+', '', 'g') = regexp_replace(upper(coalesce(p_plate, '')), '\s+', '', 'g')
      OR regexp_replace(upper(coalesce(vehicle.plate_number_en, '')), '\s+', '', 'g') = regexp_replace(upper(coalesce(p_plate, '')), '\s+', '', 'g')
    )
  ORDER BY rental.start_date DESC
  LIMIT 1;
$$;

-- Source: 20260712051000_fix_alert_trigger_registration_number.sql
CREATE OR REPLACE FUNCTION public.fn_handle_employee_sponsorship_alerts()
RETURNS TRIGGER AS $$
DECLARE
  status TEXT;
  account_list TEXT;
  vehicle_plate_list TEXT;
  vehicle_count INT;
  trade_name TEXT;
  trade_cr TEXT;
  msg TEXT;
  accounts_json JSONB;
  vehicles_json JSONB;
  trade_json JSONB;
BEGIN
  status := NEW.sponsorship_status::TEXT;

  IF (NEW.sponsorship_status IS DISTINCT FROM OLD.sponsorship_status)
     AND (status IN ('absconded', 'terminated')) THEN

    IF status = 'terminated' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.platform_accounts WHERE employee_id = NEW.id
      ) THEN
        RETURN NEW;
      END IF;
    END IF;

    SELECT
      STRING_AGG(format('%s: %s', a.name, pa.account_username), ', ' ORDER BY a.name),
      COALESCE(JSONB_AGG(
        JSONB_BUILD_OBJECT(
          'app', a.name,
          'username', pa.account_username,
          'account_id_on_platform', pa.account_id_on_platform,
          'iqama_number', pa.iqama_number
        )
      ), '[]'::jsonb)
    INTO account_list, accounts_json
    FROM public.platform_accounts pa
    JOIN public.apps a ON a.id = pa.app_id
    WHERE pa.employee_id = NEW.id;

    SELECT
      COUNT(*)::int,
      STRING_AGG(v.plate_number, ', ' ORDER BY v.plate_number),
      COALESCE(JSONB_AGG(
        JSONB_BUILD_OBJECT('vehicle_id', v.id, 'plate_number', v.plate_number)
      ), '[]'::jsonb)
    INTO vehicle_count, vehicle_plate_list, vehicles_json
    FROM public.vehicle_assignments va
    JOIN public.vehicles v ON v.id = va.vehicle_id
    WHERE va.employee_id = NEW.id
      AND va.end_date IS NULL
      AND va.returned_at IS NULL;

    -- Use commercial_record name instead of the dropped company_id column
    trade_name := NEW.commercial_record;
    trade_cr := NULL;
    trade_json := '{}'::jsonb;

    IF NEW.commercial_record IS NOT NULL AND NEW.commercial_record <> '' THEN
      SELECT
        cr.name,
        cr.registration_number,
        JSONB_BUILD_OBJECT(
          'name', cr.name,
          'cr_number', cr.registration_number
        )
      INTO trade_name, trade_cr, trade_json
      FROM public.commercial_records cr
      WHERE cr.name = NEW.commercial_record
      LIMIT 1;
    END IF;

    msg :=
      format(
        'الموظف: %s (الهوية: %s) | منصات: %s | مركبات: %s | سجل تجاري: %s',
        COALESCE(NEW.name, '—'),
        COALESCE(NEW.national_id, '—'),
        COALESCE(account_list, '—'),
        COALESCE(vehicle_plate_list, CASE WHEN vehicle_count IS NULL THEN '—' ELSE vehicle_count::TEXT || ' مركبة' END),
        COALESCE(trade_name, '—')
      );

    INSERT INTO public.alerts (
      type,
      entity_id,
      entity_type,
      due_date,
      message,
      details
    )
    VALUES (
      CASE WHEN status = 'absconded' THEN 'employee_absconded' ELSE 'employee_terminated' END,
      NEW.id,
      'employee',
      CURRENT_DATE,
      msg,
      JSONB_BUILD_OBJECT(
        'employee_id', NEW.id,
        'employee_name', NEW.name,
        'national_id', NEW.national_id,
        'sponsorship_status', status,
        'platform_accounts', accounts_json,
        'vehicle_count', COALESCE(vehicle_count, 0),
        'vehicle_plates', COALESCE(vehicle_plate_list, ''),
        'vehicles', vehicles_json,
        'trade_register', trade_json,
        'trade_cr_number', trade_cr
      )
    );
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public';

-- Source: 20260324123500_signup_pii_rls_fix.sql
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, name, is_active)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.email),
    false
  );
  RETURN NEW;
END;
$$;

-- Source: 20260325120001_security_scan_signup_employees_rls.sql
CREATE OR REPLACE FUNCTION public.handle_new_user_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
BEGIN
  RETURN NEW;
END;
$$;

-- Source: 20260407000000_concurrent_editing_protection.sql
CREATE OR REPLACE FUNCTION public.increment_salary_record_version()
RETURNS TRIGGER AS $$
BEGIN
  NEW.version = OLD.version + 1;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Source: 20260503000002_fix_security_warnings_v2.sql
CREATE OR REPLACE FUNCTION public.is_salary_admin_job_title(p_job_title TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT
    COALESCE(p_job_title, '') <> ''
    AND NOT (
      COALESCE(p_job_title, '') ~* '(Ù…Ù†Ø¯ÙˆØ¨|Ø³Ø§Ø¦Ù‚|ØªÙˆØµÙŠÙ„|Ù…ÙˆØµÙ„|Ù…Ø±Ø³Ø§Ù„|rider|driver|delivery|courier|dispatch|messenger)'
    );
$$;

-- Source: 20260408000000_align_salary_engine_with_sheet_and_admin_titles.sql
CREATE OR REPLACE FUNCTION public.is_salary_month_visible_employee(
  p_employee_id UUID,
  p_month_year TEXT,
  p_status TEXT,
  p_sponsorship_status TEXT,
  p_job_title TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_start DATE := to_date(p_month_year || '-01', 'YYYY-MM-DD');
  v_end DATE := (v_start + INTERVAL '1 month - 1 day')::date;
  v_has_orders BOOLEAN;
  v_has_attendance BOOLEAN;
  v_has_shifts BOOLEAN;
  v_has_saved_salary BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.daily_orders d
    WHERE d.employee_id = p_employee_id
      AND d.date BETWEEN v_start AND v_end
      AND (d.status IS NULL OR d.status <> 'cancelled')
  )
  INTO v_has_orders;

  SELECT EXISTS (
    SELECT 1
    FROM public.attendance a
    WHERE a.employee_id = p_employee_id
      AND a.date BETWEEN v_start AND v_end
  )
  INTO v_has_attendance;

  SELECT EXISTS (
    SELECT 1
    FROM public.daily_shifts s
    WHERE s.employee_id = p_employee_id
      AND s.date BETWEEN v_start AND v_end
  )
  INTO v_has_shifts;

  SELECT EXISTS (
    SELECT 1
    FROM public.salary_records sr
    WHERE sr.employee_id = p_employee_id
      AND sr.month_year = p_month_year
  )
  INTO v_has_saved_salary;

  IF v_has_orders OR v_has_attendance OR v_has_shifts OR v_has_saved_salary THEN
    RETURN TRUE;
  END IF;

  IF COALESCE(p_status, '') <> 'active' THEN
    RETURN FALSE;
  END IF;

  IF COALESCE(p_sponsorship_status, '') IN ('absconded', 'terminated') THEN
    RETURN FALSE;
  END IF;

  RETURN public.is_salary_admin_job_title(p_job_title);
END;
$$;

-- Source: 20260327092000_compat_add_jwt_company_id_stub.sql
CREATE OR REPLACE FUNCTION public.jwt_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = public /* NOSONAR */
AS $$
  SELECT NULL::uuid;
$$;

-- Source: 20260810120000_leave_management_system.sql
CREATE OR REPLACE FUNCTION public.leave_ledger_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION
    'leave_ledger دفتر غير قابل للتعديل — استخدم حركة adjustment معاكسة بدل التعديل أو الحذف';
END;
$$;

-- Source: 20260810120000_leave_management_system.sql
CREATE OR REPLACE FUNCTION public.leave_requests_reject_overlap()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status NOT IN ('pending', 'approved') THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.leave_requests r
    WHERE r.employee_id = NEW.employee_id
      AND r.id <> NEW.id
      AND r.status IN ('pending', 'approved')
      AND r.start_date <= NEW.end_date
      AND r.end_date   >= NEW.start_date
  ) THEN
    RAISE EXCEPTION 'يوجد طلب إجازة آخر متداخل مع هذه الفترة لنفس الموظف'
      USING ERRCODE = 'unique_violation';
  END IF;

  RETURN NEW;
END;
$$;

-- Source: 20260712231000_skip_high_volume_audit_updates.sql
CREATE OR REPLACE FUNCTION public.log_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
DECLARE
  v_row jsonb;
  v_id_text text;
  v_record_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME IN ('driver_locations', 'app_logs') THEN
    RETURN NEW;
  END IF;

  v_row := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  v_id_text := v_row ->> 'id';

  IF v_id_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_record_id := v_id_text::uuid;
  END IF;

  INSERT INTO public.audit_log (user_id, table_name, action, record_id, old_value, new_value)
  VALUES (
    auth.uid(),
    TG_TABLE_NAME,
    TG_OP,
    v_record_id,
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) ELSE NULL END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) ELSE NULL END
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

-- Source: 20260606000004_fix_emp_status_search_path.sql
CREATE OR REPLACE FUNCTION public.neq_emp_status_text(a public.employee_status, b text)
  RETURNS boolean LANGUAGE sql IMMUTABLE STRICT
  SET search_path = public /* NOSONAR */
AS $$ SELECT a::text <> b; $$;

-- Source: 20260606000004_fix_emp_status_search_path.sql
CREATE OR REPLACE FUNCTION public.neq_text_emp_status(a text, b public.employee_status)
  RETURNS boolean LANGUAGE sql IMMUTABLE STRICT
  SET search_path = public /* NOSONAR */
AS $$ SELECT a <> b::text; $$;

-- Source: 20260726001000_fix_supabase_linter_findings.sql
ALTER FUNCTION public.performance_dashboard_rpc(text, date) RENAME TO performance_dashboard_rpc_linter_impl;
ALTER FUNCTION public.performance_dashboard_rpc_linter_impl(text, date) SET SCHEMA private;

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year text,
  p_today date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.performance_dashboard_rpc_linter_impl(
    p_month_year,
    p_today
  );
$$;

-- Source: 20260811172451_add_vehicle_rental_assignments.sql
CREATE OR REPLACE FUNCTION public.prevent_overlapping_vehicle_custody()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  overlap_exists boolean;
BEGIN
  IF TG_TABLE_NAME = 'vehicle_assignments' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.vehicle_assignments a
      WHERE a.vehicle_id = NEW.vehicle_id AND a.id <> NEW.id
        AND a.start_date <= coalesce(NEW.end_date, 'infinity'::date)
        AND coalesce(a.end_date, 'infinity'::date) >= NEW.start_date
      UNION ALL
      SELECT 1 FROM public.vehicle_rental_assignments r
      WHERE r.vehicle_id = NEW.vehicle_id
        AND r.start_date <= coalesce(NEW.end_date, 'infinity'::date)
        AND coalesce(r.end_date, 'infinity'::date) >= NEW.start_date
    ) INTO overlap_exists;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.vehicle_rental_assignments r
      WHERE r.vehicle_id = NEW.vehicle_id AND r.id <> NEW.id
        AND r.start_date <= coalesce(NEW.end_date, 'infinity'::date)
        AND coalesce(r.end_date, 'infinity'::date) >= NEW.start_date
      UNION ALL
      SELECT 1 FROM public.vehicle_assignments a
      WHERE a.vehicle_id = NEW.vehicle_id
        AND a.start_date <= coalesce(NEW.end_date, 'infinity'::date)
        AND coalesce(a.end_date, 'infinity'::date) >= NEW.start_date
    ) INTO overlap_exists;
  END IF;
  IF overlap_exists THEN RAISE EXCEPTION 'Vehicle already has a custodian during this period' USING ERRCODE = '23P01'; END IF;
  RETURN NEW;
END;
$$;

-- Source: 20260716010000_group_platform_orders_by_salary_scheme.sql
CREATE OR REPLACE FUNCTION public.preview_salary_for_month(p_month_year TEXT)
RETURNS TABLE (
  employee_id UUID,
  total_orders INTEGER,
  total_shift_days INTEGER,
  base_salary NUMERIC,
  external_deduction NUMERIC,
  advance_deduction NUMERIC,
  net_salary NUMERIC,
  platform_breakdown JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public /* NOSONAR */
AS $$
DECLARE
  v_employee RECORD;
  v_platform_pay RECORD;
  v_external_deduction NUMERIC;
  v_advance_deduction NUMERIC;
  c_active TEXT := _const_employee_active();
  c_approved TEXT := _const_approval_approved();
  c_pending TEXT := _const_installment_pending();
  c_deferred TEXT := _const_installment_deferred();
BEGIN
  FOR v_employee IN
    SELECT e.id
    FROM public.employees e
    WHERE e.status = c_active
  LOOP
    SELECT *
    INTO v_platform_pay
    FROM public.calculate_employee_platform_pay(v_employee.id, p_month_year);

    SELECT COALESCE(SUM(ed.amount), 0)
    INTO v_external_deduction
    FROM public.external_deductions ed
    WHERE ed.employee_id = v_employee.id
      AND ed.apply_month = p_month_year
      AND ed.approval_status = c_approved;

    SELECT COALESCE(SUM(ai.amount), 0)
    INTO v_advance_deduction
    FROM public.advances advance_record
    JOIN public.advance_installments ai ON ai.advance_id = advance_record.id
    WHERE advance_record.employee_id = v_employee.id
      AND ai.month_year = p_month_year
      AND ai.status IN (c_pending, c_deferred);

    employee_id := v_employee.id;
    total_orders := COALESCE(v_platform_pay.total_orders, 0);
    total_shift_days := COALESCE(v_platform_pay.total_shift_days, 0);
    base_salary := COALESCE(v_platform_pay.base_salary, 0);
    external_deduction := v_external_deduction;
    advance_deduction := v_advance_deduction;
    net_salary := GREATEST(base_salary - external_deduction - advance_deduction, 0);
    platform_breakdown := COALESCE(v_platform_pay.platform_breakdown, '[]'::JSONB);
    RETURN NEXT;
  END LOOP;
END;
$$;

-- Source: 20260705000001_fix_preview_salary_authz.sql
CREATE OR REPLACE FUNCTION public.preview_salary_for_month_v2(p_month_year TEXT)
RETURNS TABLE (
  employee_id UUID,
  total_orders INTEGER,
  base_salary NUMERIC,
  net_salary NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
DECLARE
  v_start DATE;
  v_end DATE;
  v_emp RECORD;
  v_app RECORD;
  v_orders INTEGER;
  v_earnings NUMERIC;
  v_total_orders INTEGER;
  v_base_salary NUMERIC;
  v_deduction NUMERIC;
  v_net NUMERIC;
  c_cancelled TEXT := _const_order_cancelled();
  c_active TEXT := _const_employee_active();
  c_approved TEXT := _const_approval_approved();
  c_pending TEXT := _const_installment_pending();
  c_deferred TEXT := _const_installment_deferred();
BEGIN
  -- Authorization check: only admin/HR may preview salary data for others.
  IF NOT public.is_admin_or_hr(auth.uid()) THEN
    RAISE EXCEPTION 'Access denied: admin or HR role required'
      USING ERRCODE = '42501';
  END IF;

  v_start := to_date(p_month_year || '-01', 'YYYY-MM-DD');
  v_end := (v_start + INTERVAL '1 month - 1 day')::date;

  FOR v_emp IN
    SELECT e.id FROM employees e
    WHERE e.status = c_active
  LOOP
    v_total_orders := 0;
    v_base_salary := 0;

    FOR v_app IN
      SELECT a.id, a.scheme_id
      FROM apps a
      WHERE a.is_active IS TRUE AND a.scheme_id IS NOT NULL
    LOOP
      SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER INTO v_orders
      FROM daily_orders d
      WHERE d.employee_id = v_emp.id
        AND d.app_id = v_app.id
        AND d.date BETWEEN v_start AND v_end
        AND (d.status IS NULL OR d.status <> c_cancelled);

      v_total_orders := v_total_orders + v_orders;
      v_earnings := calc_tier_salary(v_orders, v_app.scheme_id);
      v_base_salary := v_base_salary + v_earnings;
    END LOOP;

    SELECT COALESCE(SUM(ed.amount), 0) INTO v_deduction
    FROM external_deductions ed
    WHERE ed.employee_id = v_emp.id
      AND ed.apply_month = p_month_year
      AND ed.approval_status = c_approved;

    SELECT COALESCE(SUM(ai.amount), 0) INTO v_deduction
    FROM advances ad
    JOIN advance_installments ai ON ai.advance_id = ad.id
    WHERE ad.employee_id = v_emp.id
      AND ai.month_year = p_month_year
      AND ai.status IN (c_pending, c_deferred);

    v_net := GREATEST(v_base_salary - v_deduction, 0);

    employee_id := v_emp.id;
    total_orders := v_total_orders;
    base_salary := v_base_salary;
    net_salary := v_net;
    RETURN NEXT;
  END LOOP;
END;
$$;

-- Source: 20260726000000_salary_approval_endpoint.sql
CREATE OR REPLACE FUNCTION public.protect_approved_salary_record()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_approval_actor text := current_setting('wasla.salary_approval_actor', true);
  v_unapproval_actor text := current_setting('wasla.salary_unapproval_actor', true);
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_approved THEN
      RAISE EXCEPTION 'Approved salary records cannot be deleted; unapprove the record first'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.is_approved
      AND (v_actor IS NULL OR v_approval_actor IS DISTINCT FROM v_actor::text)
    THEN
      RAISE EXCEPTION 'Salary approval transitions must use the approval endpoint'
        USING ERRCODE = '42501';
    END IF;

    IF NOT NEW.is_approved
      AND (NEW.approved_by IS NOT NULL OR NEW.approved_at IS NOT NULL)
    THEN
      RAISE EXCEPTION 'Pending salary records cannot contain approval metadata'
        USING ERRCODE = '55000';
    END IF;

    RETURN NEW;
  END IF;

  IF OLD.is_approved THEN
    IF NEW.is_approved THEN
      RAISE EXCEPTION 'Approved salary records cannot be modified; unapprove the record first'
        USING ERRCODE = '55000';
    END IF;

    IF v_actor IS NULL OR v_unapproval_actor IS DISTINCT FROM v_actor::text THEN
      RAISE EXCEPTION 'Salary unapproval transitions must use the approval endpoint'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.sheet_snapshot IS NOT NULL THEN
      RAISE EXCEPTION 'Unapproval must clear the approved salary snapshot'
        USING ERRCODE = '55000';
    END IF;

    IF (
      to_jsonb(NEW) - ARRAY[
        'is_approved',
        'approved_by',
        'approved_at',
        'sheet_snapshot',
        'updated_at',
        'updated_by',
        'version'
      ]
    ) IS DISTINCT FROM (
      to_jsonb(OLD) - ARRAY[
        'is_approved',
        'approved_by',
        'approved_at',
        'sheet_snapshot',
        'updated_at',
        'updated_by',
        'version'
      ]
    ) THEN
      RAISE EXCEPTION 'Unapproval cannot change salary amounts or employee identity'
        USING ERRCODE = '55000';
    END IF;

    NEW.approved_by := NULL;
    NEW.approved_at := NULL;
    NEW.sheet_snapshot := NULL;
  ELSIF NEW.is_approved THEN
    IF v_actor IS NULL OR v_approval_actor IS DISTINCT FROM v_actor::text THEN
      RAISE EXCEPTION 'Salary approval transitions must use the approval endpoint'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.approved_by IS NOT NULL OR NEW.approved_at IS NOT NULL THEN
    RAISE EXCEPTION 'Pending salary records cannot contain approval metadata'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;

-- Source: 20260811181231_retain_activity_logs_two_months.sql
CREATE OR REPLACE FUNCTION public.prune_activity_logs_two_months()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  deleted_count integer;
BEGIN
  DELETE FROM public.audit_log
  WHERE created_at < now() - interval '2 months';
  GET DIAGNOSTICS deleted_count = ROW_COUNT;

  DELETE FROM public.admin_action_log
  WHERE created_at < now() - interval '2 months';

  RETURN deleted_count;
END;
$$;

-- Source: 20260714000000_system_integration_performance.sql
CREATE OR REPLACE FUNCTION public.prune_audit_logs(
  p_keep_days integer DEFAULT 90,
  p_batch_size integer DEFAULT 5000
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_audit_deleted integer := 0;
  v_admin_deleted integer := 0;
BEGIN
  IF p_keep_days NOT BETWEEN 1 AND 3650 THEN
    RAISE EXCEPTION 'p_keep_days must be between 1 and 3650';
  END IF;
  IF p_batch_size NOT BETWEEN 1 AND 10000 THEN
    RAISE EXCEPTION 'p_batch_size must be between 1 and 10000';
  END IF;

  DELETE FROM public.audit_log
  WHERE ctid IN (
    SELECT ctid
    FROM public.audit_log
    WHERE created_at < now() - make_interval(days => p_keep_days)
    ORDER BY created_at
    LIMIT p_batch_size
  );
  GET DIAGNOSTICS v_audit_deleted = ROW_COUNT;

  DELETE FROM public.admin_action_log
  WHERE ctid IN (
    SELECT ctid
    FROM public.admin_action_log
    WHERE created_at < now() - make_interval(days => p_keep_days)
    ORDER BY created_at
    LIMIT p_batch_size
  );
  GET DIAGNOSTICS v_admin_deleted = ROW_COUNT;

  RETURN jsonb_build_object(
    'audit_log_deleted', v_audit_deleted,
    'admin_action_log_deleted', v_admin_deleted
  );
END;
$$;

-- Source: 20260801193341_telegram_bot_usage_and_broadcast.sql
CREATE OR REPLACE FUNCTION public.record_telegram_bot_activity(
  p_employee_id uuid,
  p_update_id bigint,
  p_telegram_chat_id bigint,
  p_action text,
  p_telegram_username text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  activity_recorded boolean;
  normalized_action text := left(btrim(p_action), 64);
  normalized_username text := nullif(left(btrim(p_telegram_username), 64), '');
BEGIN
  IF normalized_action = '' THEN
    RAISE EXCEPTION 'Telegram activity action cannot be empty'
      USING ERRCODE = '22023';
  END IF;

  WITH inserted AS (
    INSERT INTO public.telegram_bot_activity (
      update_id,
      employee_id,
      telegram_chat_id,
      action
    )
    VALUES (
      p_update_id,
      p_employee_id,
      p_telegram_chat_id,
      normalized_action
    )
    ON CONFLICT (update_id) DO NOTHING
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM inserted) INTO activity_recorded;

  IF NOT activity_recorded THEN
    RETURN false;
  END IF;

  UPDATE public.employees
  SET
    telegram_first_used_at = COALESCE(telegram_first_used_at, now()),
    telegram_last_used_at = now(),
    telegram_usage_count = telegram_usage_count + 1,
    telegram_last_action = normalized_action,
    telegram_username = COALESCE(normalized_username, telegram_username)
  WHERE id = p_employee_id;

  RETURN true;
END;
$$;

-- Source: 20260810130000_leave_request_actions.sql
CREATE OR REPLACE FUNCTION public.reject_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  IF NOT public.has_permission('leaves', 'approve') THEN
    RAISE EXCEPTION 'لا تملك صلاحية اعتماد الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT status INTO v_status FROM public.leave_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود';
  END IF;
  IF v_status <> 'pending' THEN
    RAISE EXCEPTION 'الطلب حالته «%» ولا يمكن رفضه', v_status;
  END IF;

  -- الرفض لا يمس الدفتر إطلاقاً: الطلب المعلّق كان محجوزاً في الـ VIEW فقط،
  -- ولم يُقيَّد له خصم بعد. تحرير الحجز يحدث تلقائياً بخروجه من حالة pending.
  UPDATE public.leave_requests
  SET status      = 'rejected',
      reviewer_id = auth.uid(),
      review_note = p_note,
      reviewed_at = now(),
      updated_at  = now()
  WHERE id = p_request_id;
END;
$$;

-- Source: 20260812002000_allow_legacy_spare_parts_without_invoice.sql
CREATE OR REPLACE FUNCTION public.require_invoice_for_new_spare_part()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.invoice_id IS NULL AND (TG_OP = 'INSERT' OR OLD.invoice_id IS NOT NULL) THEN
    RAISE EXCEPTION 'لا يمكن تسجيل قطعة غيار جديدة بدون فاتورة';
  END IF;
  RETURN NEW;
END;
$$;

-- Source: 20260328223000_fix_function_search_path.sql
CREATE OR REPLACE FUNCTION public.restore_spare_part_stock()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public /* NOSONAR */
AS $$
BEGIN
  UPDATE public.spare_parts sp
  SET stock_quantity = sp.stock_quantity + OLD.quantity_used,
      updated_at = now()
  WHERE sp.id = OLD.part_id;
  RETURN OLD;
END;
$$;

-- Source: 20260810140000_leave_attendance_and_settlement.sql
CREATE OR REPLACE FUNCTION public.revoke_leave_from_attendance(p_request_id uuid)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_removed  integer := 0;
  v_restored integer := 0;
BEGIN
  WITH removed AS (
    DELETE FROM public.attendance
    WHERE note = format('إجازة معتمدة (%s)', p_request_id)
    RETURNING 1
  )
  SELECT count(*) INTO v_removed FROM removed;

  WITH restored AS (
    UPDATE public.attendance
    SET status = 'absent'::public.attendance_status,
        note   = NULL
    WHERE note = format('إجازة معتمدة (%s) [كان غياباً]', p_request_id)
    RETURNING 1
  )
  SELECT count(*) INTO v_restored FROM restored;

  RETURN v_removed + v_restored;
END;
$$;

-- Source: 20260727010000_rider_daily_rows_report_skip_reasons.sql
CREATE OR REPLACE FUNCTION public.rider_daily_notification_rows(
  p_month_year text,
  p_date date,
  p_employee_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  employee_id uuid,
  employee_name text,
  telegram_chat_id bigint,
  phone text,
  daily_orders integer,
  month_total integer,
  target_orders integer,
  -- NULL means "send it". Any other value is a machine-readable reason the caller
  -- turns into a message: not_linked, notifications_disabled, inactive,
  -- sponsorship_excluded, warehouse_role, no_target.
  skip_reason text
)
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public
AS $$
  WITH bounds AS (
    SELECT
      (p_month_year || '-01')::date AS month_start,
      ((p_month_year || '-01')::date + interval '1 month' - interval '1 day')::date AS month_end
  ),
  order_apps AS (
    SELECT app.id, app.name
    FROM public.apps AS app
    WHERE app.is_active
      AND app.work_type IS DISTINCT FROM 'shift'
  ),
  -- Every rider the caller asked about, with nothing filtered away yet. phone is
  requested AS (
    SELECT
      emp.id,
      emp.name,
      emp.telegram_chat_id,
      emp.phone,
      emp.telegram_notifications_enabled,
      emp.status::text AS status,
      COALESCE(emp.sponsorship_status::text, '') AS sponsorship_status,
      COALESCE(emp.job_title, '') AS job_title
    FROM public.employees AS emp
    WHERE p_employee_ids IS NULL OR emp.id = ANY (p_employee_ids)
  ),
  per_app AS (
    SELECT
      ord.employee_id,
      ord.app_id,
      SUM(ord.orders_count)::integer AS app_month_total,
      COALESCE((SUM(ord.orders_count) FILTER (WHERE ord.date = p_date)), 0)::integer AS app_day_total
    FROM public.daily_orders AS ord
    JOIN order_apps ON order_apps.id = ord.app_id
    JOIN requested ON requested.id = ord.employee_id
    CROSS JOIN bounds
    WHERE ord.date BETWEEN bounds.month_start AND bounds.month_end
    GROUP BY ord.employee_id, ord.app_id
  ),
  totals AS (
    SELECT
      per_app.employee_id,
      SUM(per_app.app_month_total)::integer AS month_total,
      SUM(per_app.app_day_total)::integer AS daily_orders
    FROM per_app
    GROUP BY per_app.employee_id
  ),
  -- Every order-capable app is a target candidate, including ones the rider has no
  -- orders on: a rider assigned to a platform keeps that platform's target even on
  -- a zero day. Mirrors resolveEmployeeTargetApp in the frontend report.
  candidates AS (
    SELECT
      requested.id AS employee_id,
      order_apps.id AS app_id,
      order_apps.name AS app_name,
      COALESCE(per_app.app_month_total, 0) AS app_month_total,
      (assignment.employee_id IS NOT NULL) AS assigned
    FROM requested
    CROSS JOIN order_apps
    LEFT JOIN public.employee_apps AS assignment
      ON assignment.employee_id = requested.id
     AND assignment.app_id = order_apps.id
    LEFT JOIN per_app
      ON per_app.employee_id = requested.id
     AND per_app.app_id = order_apps.id
  ),
  assignment_state AS (
    SELECT candidates.employee_id, bool_or(candidates.assigned) AS any_assigned
    FROM candidates
    GROUP BY candidates.employee_id
  ),
  dominant_app AS (
    SELECT DISTINCT ON (candidates.employee_id)
      candidates.employee_id,
      candidates.app_id
    FROM candidates
    JOIN assignment_state
      ON assignment_state.employee_id = candidates.employee_id
    WHERE NOT assignment_state.any_assigned OR candidates.assigned
    ORDER BY candidates.employee_id, candidates.app_month_total DESC, candidates.app_name
  )
  SELECT
    requested.id AS employee_id,
    requested.name AS employee_name,
    requested.telegram_chat_id,
    requested.phone,
    COALESCE(totals.daily_orders, 0) AS daily_orders,
    COALESCE(totals.month_total, 0) AS month_total,
    target.employee_target_orders AS target_orders,
    -- Ordered most fundamental first, so the reason shown is the one to act on.
    CASE
      WHEN requested.telegram_chat_id IS NULL THEN 'not_linked'
      WHEN requested.telegram_notifications_enabled IS FALSE THEN 'notifications_disabled'
      WHEN requested.status IN ('inactive', 'ended') THEN 'inactive'
      WHEN requested.sponsorship_status IN ('absconded', 'terminated') THEN 'sponsorship_excluded'
      -- Stricter than the orders grid, which cannot apply this rule because it
      -- never selects job_title: warehouse staff must not be sent a rider target.
      WHEN requested.job_title ~* '(مخزون|مستودع|inventory|warehouse)' THEN 'warehouse_role'
      WHEN COALESCE(target.employee_target_orders, 0) <= 0 THEN 'no_target'
      ELSE NULL
    END AS skip_reason
  FROM requested
  LEFT JOIN totals ON totals.employee_id = requested.id
  LEFT JOIN dominant_app ON dominant_app.employee_id = requested.id
  LEFT JOIN public.app_targets AS target
    ON target.app_id = dominant_app.app_id
   AND target.month_year = p_month_year
  ORDER BY requested.name;
$$;

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
CREATE OR REPLACE FUNCTION public.set_audit_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.created_by IS NULL THEN
      NEW.created_by := auth.uid();
    END IF;
    IF NEW.updated_by IS NULL THEN
      NEW.updated_by := auth.uid();
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.updated_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

-- Source: 20260810140000_leave_attendance_and_settlement.sql
CREATE OR REPLACE FUNCTION public.settle_leave_balance(
  p_employee_id uuid,
  p_daily_wage  numeric,
  p_note        text DEFAULT NULL
)
RETURNS numeric
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_balance numeric(6,2);
BEGIN
  IF NOT public.has_permission('leaves', 'approve') THEN
    RAISE EXCEPTION 'لا تملك صلاحية تصفية أرصدة الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_daily_wage IS NULL OR p_daily_wage < 0 THEN
    RAISE EXCEPTION 'الأجر اليومي غير صالح';
  END IF;

  SELECT COALESCE(SUM(days), 0) INTO v_balance
  FROM public.leave_ledger WHERE employee_id = p_employee_id;

  -- رصيد صفر يعني لا شيء لتصفيته. رفض النداء هنا هو ما يمنع تصفية مكررة:
  -- بعد أول تصفية يصير الرصيد صفراً، فالنداء الثاني يفشل بدل أن يقيّد مبلغاً
  -- ثانياً. ويظل إعادة التوظيف ممكنة لاحقاً لأن الاستحقاق الجديد يرفع الرصيد.
  IF v_balance = 0 THEN
    RAISE EXCEPTION 'الرصيد صفر — لا يوجد ما يُصفَّى';
  END IF;

  INSERT INTO public.leave_ledger
    (employee_id, entry_date, days, source, note, created_by)
  VALUES (
    p_employee_id,
    CURRENT_DATE,
    -v_balance,
    'encashment',
    COALESCE(
      p_note,
      format('تصفية المادة 111: %s يوم × %s ر.س', v_balance, p_daily_wage)
    ),
    auth.uid()
  );

  RETURN round(v_balance * p_daily_wage, 2);
END;
$$;

-- Source: 20260812003000_maintenance_invoice_item_history.sql
create or replace function public.snapshot_maintenance_invoice_item()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.invoice_id is not null then
    insert into public.maintenance_invoice_items (
      invoice_id, spare_part_id, item_name, quantity, unit_cost
    ) values (
      new.invoice_id, new.id, new.name_ar, new.stock_quantity, new.unit_cost
    )
    on conflict (spare_part_id) do nothing;
  end if;
  return new;
end;
$$;

-- Source: 20260811210259_sync_absconded_telegram_status.sql
create or replace function public.sync_employee_telegram_with_sponsorship_status()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.sponsorship_status::text = 'absconded' then
    new.telegram_notifications_enabled := false;
  elsif tg_op = 'UPDATE'
    and old.sponsorship_status::text = 'absconded'
    and new.sponsorship_status::text is distinct from 'absconded' then
    new.telegram_notifications_enabled := true;
  end if;

  return new;
end;
$$;

-- Source: 20260510000000_fix_employee_status_cast.sql
CREATE OR REPLACE FUNCTION public.text_to_employee_status(text)
  RETURNS public.employee_status
  LANGUAGE SQL IMMUTABLE STRICT
  SET search_path = public /* NOSONAR */
AS $$
  SELECT $1::public.employee_status;
$$;

-- Source: 20260811143000_rental_violation_charges.sql
CREATE OR REPLACE FUNCTION public.transfer_assigned_violation_reviews(p_review_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  review_row public.violation_review_queue%ROWTYPE;
  deduction_id uuid;
  charge_id uuid;
  transferred_count integer := 0;
BEGIN
  FOR review_row IN SELECT * FROM public.violation_review_queue
    WHERE id = ANY(p_review_ids) AND status = 'pending'
      AND (assigned_employee_id IS NOT NULL OR btrim(coalesce(charged_lessor_name, '')) <> '')
    FOR UPDATE
  LOOP
    IF review_row.assigned_employee_id IS NOT NULL THEN
      INSERT INTO public.external_deductions (
        employee_id, amount, type, apply_month, incident_date, approval_status, payment_status, note, payroll_note,
        violation_number, violation_time, violation_city, violation_description, violation_plate_number, violation_vehicle_brand
      ) VALUES (
        review_row.assigned_employee_id, review_row.amount, 'fine', to_char(review_row.incident_date, 'YYYY-MM'),
        review_row.incident_date, 'approved', 'unpaid', review_row.note, review_row.note, review_row.violation_number,
        review_row.violation_time, review_row.violation_city, review_row.violation_description,
        review_row.violation_plate_number, review_row.violation_vehicle_brand
      ) RETURNING id INTO deduction_id;

      UPDATE public.violation_review_queue
      SET status = 'transferred', transferred_deduction_id = deduction_id, updated_at = now()
      WHERE id = review_row.id;
    ELSE
      INSERT INTO public.rental_violation_charges (
        violation_number, incident_date, violation_time, violation_city, amount, violation_description,
        violation_plate_number, violation_vehicle_brand, note, lessor_name, vehicle_id, status, source_review_id
      ) VALUES (
        review_row.violation_number, review_row.incident_date, review_row.violation_time, review_row.violation_city,
        review_row.amount, review_row.violation_description, review_row.violation_plate_number,
        review_row.violation_vehicle_brand, review_row.note, btrim(review_row.charged_lessor_name),
        -- Resolved here rather than trusted from the client, and left NULL when the
        -- plate matches no single rented bike.
        (SELECT v.id FROM public.vehicles v
          WHERE v.status = 'rental'
            AND replace(upper(coalesce(v.plate_number, '')), ' ', '')
                = replace(upper(coalesce(review_row.violation_plate_number, '')), ' ', '')
          LIMIT 1),
        'due', review_row.id
      ) RETURNING id INTO charge_id;

      UPDATE public.violation_review_queue
      SET status = 'transferred', transferred_rental_charge_id = charge_id, updated_at = now()
      WHERE id = review_row.id;
    END IF;

    transferred_count := transferred_count + 1;
  END LOOP;
  RETURN transferred_count;
END; $$;

-- Source: 20260726000000_salary_approval_endpoint.sql
CREATE OR REPLACE FUNCTION public.unapprove_salary_record(
  p_employee_id uuid,
  p_month_year text,
  p_expected_version integer
)
RETURNS TABLE (
  employee_id uuid,
  id uuid,
  version integer
)
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT *
  FROM private.unapprove_salary_record(
    p_employee_id,
    p_month_year,
    p_expected_version
  );
$$;

-- Source: 20260405000000_add_shifts_and_hybrid_work_types.sql
CREATE OR REPLACE FUNCTION update_daily_shifts_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Source: 20260328223000_fix_function_search_path.sql
CREATE OR REPLACE FUNCTION public.update_maintenance_total_cost()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public /* NOSONAR */
AS $$
DECLARE
  log_id uuid;
BEGIN
  log_id := COALESCE(NEW.maintenance_log_id, OLD.maintenance_log_id);
  UPDATE public.maintenance_logs ml
  SET total_cost = (
      SELECT COALESCE(SUM(mp.quantity_used * mp.cost_at_time), 0)::numeric(10, 2)
      FROM public.maintenance_parts mp
      WHERE mp.maintenance_log_id = log_id
    ),
    updated_at = now()
  WHERE ml.id = log_id;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- Source: 20260407000000_concurrent_editing_protection.sql
CREATE OR REPLACE FUNCTION public.update_salary_drafts_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Source: 20260330120000_salary_slip_templates.sql
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Source: 20260801013156_telegram_rider_self_service.sql
CREATE OR REPLACE FUNCTION public.validate_telegram_violation_acknowledgement()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.external_deductions AS deduction
    WHERE deduction.id = NEW.violation_id
      AND deduction.employee_id = NEW.employee_id
      AND deduction.type::text = 'fine'
  ) THEN
    RAISE EXCEPTION 'Violation does not belong to the rider'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

-- ============================================================
-- TRIGGERS
-- ============================================================

-- Source: 20260226083236_a06ac86d-f40a-4105-8231-3099763861e3.sql
DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260226083236_a06ac86d-f40a-4105-8231-3099763861e3.sql
DROP TRIGGER IF EXISTS trg_employees_updated_at ON public.employees;
CREATE TRIGGER trg_employees_updated_at
  BEFORE UPDATE ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260226083236_a06ac86d-f40a-4105-8231-3099763861e3.sql
DROP TRIGGER IF EXISTS trg_vehicles_updated_at ON public.vehicles;
CREATE TRIGGER trg_vehicles_updated_at
  BEFORE UPDATE ON public.vehicles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260226083236_a06ac86d-f40a-4105-8231-3099763861e3.sql
DROP TRIGGER IF EXISTS trg_advances_updated_at ON public.advances;
CREATE TRIGGER trg_advances_updated_at
  BEFORE UPDATE ON public.advances
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260226083236_a06ac86d-f40a-4105-8231-3099763861e3.sql
DROP TRIGGER IF EXISTS trg_salary_records_updated_at ON public.salary_records;
CREATE TRIGGER trg_salary_records_updated_at
  BEFORE UPDATE ON public.salary_records
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260226083236_a06ac86d-f40a-4105-8231-3099763861e3.sql
DROP TRIGGER IF EXISTS trg_salary_schemes_updated_at ON public.salary_schemes;
CREATE TRIGGER trg_salary_schemes_updated_at
  BEFORE UPDATE ON public.salary_schemes
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260226083236_a06ac86d-f40a-4105-8231-3099763861e3.sql
DROP TRIGGER IF EXISTS trg_daily_orders_updated_at ON public.daily_orders;
CREATE TRIGGER trg_daily_orders_updated_at
  BEFORE UPDATE ON public.daily_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260308075948_985c6682-cdd2-4600-b9e6-5cd61215cebd.sql
DROP TRIGGER IF EXISTS update_system_settings_updated_at ON public.system_settings;
CREATE TRIGGER update_system_settings_updated_at
  BEFORE UPDATE ON public.system_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260309004512_08955870-3030-4d1b-841a-781651a23ca5.sql
DROP TRIGGER IF EXISTS update_departments_updated_at ON public.departments;
CREATE TRIGGER update_departments_updated_at
  BEFORE UPDATE ON public.departments
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260309004512_08955870-3030-4d1b-841a-781651a23ca5.sql
DROP TRIGGER IF EXISTS update_positions_updated_at ON public.positions;
CREATE TRIGGER update_positions_updated_at
  BEFORE UPDATE ON public.positions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260318010209_91b4f4a3-6035-43db-aa04-230b6ecf97b6.sql
DROP TRIGGER IF EXISTS update_employee_tiers_updated_at ON public.employee_tiers;
CREATE TRIGGER update_employee_tiers_updated_at
  BEFORE UPDATE ON public.employee_tiers
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260318014832_8f62f143-4301-4c86-9608-b1b955c9e8b3.sql
DROP TRIGGER IF EXISTS audit_employees ON public.employees;
CREATE TRIGGER audit_employees
  AFTER INSERT OR DELETE ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260318014832_8f62f143-4301-4c86-9608-b1b955c9e8b3.sql
DROP TRIGGER IF EXISTS audit_advances ON public.advances;
CREATE TRIGGER audit_advances
  AFTER INSERT OR DELETE ON public.advances
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260318014832_8f62f143-4301-4c86-9608-b1b955c9e8b3.sql
DROP TRIGGER IF EXISTS audit_salary_records ON public.salary_records;
CREATE TRIGGER audit_salary_records
  AFTER INSERT OR DELETE ON public.salary_records
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260318014832_8f62f143-4301-4c86-9608-b1b955c9e8b3.sql
DROP TRIGGER IF EXISTS audit_attendance ON public.attendance;
CREATE TRIGGER audit_attendance
  AFTER INSERT OR DELETE ON public.attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260318014832_8f62f143-4301-4c86-9608-b1b955c9e8b3.sql
DROP TRIGGER IF EXISTS audit_daily_orders ON public.daily_orders;
CREATE TRIGGER audit_daily_orders
  AFTER INSERT OR DELETE ON public.daily_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260318014832_8f62f143-4301-4c86-9608-b1b955c9e8b3.sql
DROP TRIGGER IF EXISTS audit_vehicles ON public.vehicles;
CREATE TRIGGER audit_vehicles
  AFTER INSERT OR DELETE ON public.vehicles
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260318014832_8f62f143-4301-4c86-9608-b1b955c9e8b3.sql
DROP TRIGGER IF EXISTS audit_vehicle_assignments ON public.vehicle_assignments;
CREATE TRIGGER audit_vehicle_assignments
  AFTER INSERT OR DELETE ON public.vehicle_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260318014832_8f62f143-4301-4c86-9608-b1b955c9e8b3.sql
DROP TRIGGER IF EXISTS audit_apps ON public.apps;
CREATE TRIGGER audit_apps
  AFTER INSERT OR DELETE ON public.apps
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260318014832_8f62f143-4301-4c86-9608-b1b955c9e8b3.sql
DROP TRIGGER IF EXISTS audit_user_roles ON public.user_roles;
CREATE TRIGGER audit_user_roles
  AFTER INSERT OR DELETE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260318014832_8f62f143-4301-4c86-9608-b1b955c9e8b3.sql
DROP TRIGGER IF EXISTS audit_system_settings ON public.system_settings;
CREATE TRIGGER audit_system_settings
  AFTER INSERT OR DELETE ON public.system_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260324002310_e120f636-1ae5-460a-8e63-d591737abd62.sql
DROP TRIGGER IF EXISTS update_vehicle_mileage_daily_updated_at ON public.vehicle_mileage_daily;
CREATE TRIGGER update_vehicle_mileage_daily_updated_at
  BEFORE UPDATE ON public.vehicle_mileage_daily
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260324002310_e120f636-1ae5-460a-8e63-d591737abd62.sql
DROP TRIGGER IF EXISTS update_platform_accounts_updated_at ON public.platform_accounts;
CREATE TRIGGER update_platform_accounts_updated_at
  BEFORE UPDATE ON public.platform_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260321000001_platform_accounts.sql
DROP TRIGGER IF EXISTS update_account_assignments_updated_at ON public.account_assignments;
CREATE TRIGGER update_account_assignments_updated_at
  BEFORE UPDATE ON public.account_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260324140000_pricing_rules.sql
DROP TRIGGER IF EXISTS update_pricing_rules_updated_at ON public.pricing_rules;
CREATE TRIGGER update_pricing_rules_updated_at
  BEFORE UPDATE ON public.pricing_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260324193000_erd_foundation_roles_salary_structure.sql
DROP TRIGGER IF EXISTS update_roles_updated_at ON public.roles;
CREATE TRIGGER update_roles_updated_at
  BEFORE UPDATE ON public.roles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260324193000_erd_foundation_roles_salary_structure.sql
DROP TRIGGER IF EXISTS update_salary_tiers_updated_at ON public.salary_tiers;
CREATE TRIGGER update_salary_tiers_updated_at
  BEFORE UPDATE ON public.salary_tiers
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_employees_set_audit_columns ON public.employees;
CREATE TRIGGER trg_employees_set_audit_columns
  BEFORE INSERT OR UPDATE ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_columns();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_daily_orders_set_audit_columns ON public.daily_orders;
CREATE TRIGGER trg_daily_orders_set_audit_columns
  BEFORE INSERT OR UPDATE ON public.daily_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_columns();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_attendance_set_audit_columns ON public.attendance;
CREATE TRIGGER trg_attendance_set_audit_columns
  BEFORE INSERT OR UPDATE ON public.attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_columns();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_advances_set_audit_columns ON public.advances;
CREATE TRIGGER trg_advances_set_audit_columns
  BEFORE INSERT OR UPDATE ON public.advances
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_columns();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_advance_installments_set_audit_columns ON public.advance_installments;
CREATE TRIGGER trg_advance_installments_set_audit_columns
  BEFORE INSERT OR UPDATE ON public.advance_installments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_columns();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_external_deductions_set_audit_columns ON public.external_deductions;
CREATE TRIGGER trg_external_deductions_set_audit_columns
  BEFORE INSERT OR UPDATE ON public.external_deductions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_columns();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_salary_records_set_audit_columns ON public.salary_records;
CREATE TRIGGER trg_salary_records_set_audit_columns
  BEFORE INSERT OR UPDATE ON public.salary_records
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_columns();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_pl_records_set_audit_columns ON public.pl_records;
CREATE TRIGGER trg_pl_records_set_audit_columns
  BEFORE INSERT OR UPDATE ON public.pl_records
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_columns();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_user_roles_set_audit_columns ON public.user_roles;
CREATE TRIGGER trg_user_roles_set_audit_columns
  BEFORE INSERT OR UPDATE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_audit_columns();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
CREATE OR REPLACE FUNCTION public.log_admin_action_cud()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public /* NOSONAR */
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_record_id text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_record_id := COALESCE(OLD.id::text, NULL);
    INSERT INTO public.admin_action_log (user_id, action, table_name, record_id, meta)
    VALUES (
      v_actor,
      lower(TG_OP),
      TG_TABLE_NAME,
      v_record_id,
      jsonb_build_object('old', to_jsonb(OLD))
    );
    RETURN OLD;
  ELSE
    v_record_id := COALESCE(NEW.id::text, NULL);
    INSERT INTO public.admin_action_log (user_id, action, table_name, record_id, meta)
    VALUES (
      v_actor,
      lower(TG_OP),
      TG_TABLE_NAME,
      v_record_id,
      CASE
        WHEN TG_OP = 'INSERT' THEN jsonb_build_object('new', to_jsonb(NEW))
        ELSE jsonb_build_object('old', to_jsonb(OLD), 'new', to_jsonb(NEW))
      END
    );
    RETURN NEW;
  END IF;
END;
$$;

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_employees_admin_log ON public.employees;
CREATE TRIGGER trg_employees_admin_log
  AFTER INSERT OR DELETE ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION public.log_admin_action_cud();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_daily_orders_admin_log ON public.daily_orders;
CREATE TRIGGER trg_daily_orders_admin_log
  AFTER INSERT OR DELETE ON public.daily_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.log_admin_action_cud();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_attendance_admin_log ON public.attendance;
CREATE TRIGGER trg_attendance_admin_log
  AFTER INSERT OR DELETE ON public.attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.log_admin_action_cud();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_advances_admin_log ON public.advances;
CREATE TRIGGER trg_advances_admin_log
  AFTER INSERT OR DELETE ON public.advances
  FOR EACH ROW
  EXECUTE FUNCTION public.log_admin_action_cud();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_advance_installments_admin_log ON public.advance_installments;
CREATE TRIGGER trg_advance_installments_admin_log
  AFTER INSERT OR DELETE ON public.advance_installments
  FOR EACH ROW
  EXECUTE FUNCTION public.log_admin_action_cud();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_external_deductions_admin_log ON public.external_deductions;
CREATE TRIGGER trg_external_deductions_admin_log
  AFTER INSERT OR DELETE ON public.external_deductions
  FOR EACH ROW
  EXECUTE FUNCTION public.log_admin_action_cud();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_salary_records_admin_log ON public.salary_records;
CREATE TRIGGER trg_salary_records_admin_log
  AFTER INSERT OR DELETE ON public.salary_records
  FOR EACH ROW
  EXECUTE FUNCTION public.log_admin_action_cud();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_pl_records_admin_log ON public.pl_records;
CREATE TRIGGER trg_pl_records_admin_log
  AFTER INSERT OR DELETE ON public.pl_records
  FOR EACH ROW
  EXECUTE FUNCTION public.log_admin_action_cud();

-- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
DROP TRIGGER IF EXISTS trg_user_roles_admin_log ON public.user_roles;
CREATE TRIGGER trg_user_roles_admin_log
  AFTER INSERT OR DELETE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.log_admin_action_cud();

-- Source: 20260329123000_ensure_spare_parts_exists.sql
DROP TRIGGER IF EXISTS update_spare_parts_updated_at ON public.spare_parts;
CREATE TRIGGER update_spare_parts_updated_at
  BEFORE UPDATE ON public.spare_parts
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260328222000_fleet_maintenance_triggers.sql
DROP TRIGGER IF EXISTS trg_deduct_stock ON public.maintenance_parts;
CREATE TRIGGER trg_deduct_stock
  AFTER INSERT ON public.maintenance_parts
  FOR EACH ROW
  EXECUTE FUNCTION public.deduct_spare_part_stock();

-- Source: 20260328222000_fleet_maintenance_triggers.sql
DROP TRIGGER IF EXISTS trg_restore_stock ON public.maintenance_parts;
CREATE TRIGGER trg_restore_stock
  AFTER DELETE ON public.maintenance_parts
  FOR EACH ROW
  EXECUTE FUNCTION public.restore_spare_part_stock();

-- Source: 20260328222000_fleet_maintenance_triggers.sql
DROP TRIGGER IF EXISTS trg_update_total_cost ON public.maintenance_parts;
CREATE TRIGGER trg_update_total_cost
  AFTER INSERT OR DELETE ON public.maintenance_parts
  FOR EACH ROW
  EXECUTE FUNCTION public.update_maintenance_total_cost();

-- Source: 20260329143000_supervisor_targets_and_assignments.sql
DROP TRIGGER IF EXISTS update_supervisor_employee_assignments_updated_at ON public.supervisor_employee_assignments;
CREATE TRIGGER update_supervisor_employee_assignments_updated_at
  BEFORE UPDATE ON public.supervisor_employee_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260330120000_salary_slip_templates.sql
DROP TRIGGER IF EXISTS update_salary_slip_templates_updated_at ON public.salary_slip_templates;
CREATE TRIGGER update_salary_slip_templates_updated_at
  BEFORE UPDATE ON public.salary_slip_templates
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Source: 20260405000000_add_shifts_and_hybrid_work_types.sql
DROP TRIGGER IF EXISTS prevent_orders_shifts_overlap_on_orders ON public.daily_orders;
CREATE TRIGGER prevent_orders_shifts_overlap_on_orders
  BEFORE INSERT OR UPDATE ON public.daily_orders
  FOR EACH ROW
  EXECUTE FUNCTION check_no_overlap_orders_shifts();

-- Source: 20260405000000_add_shifts_and_hybrid_work_types.sql
DROP TRIGGER IF EXISTS prevent_orders_shifts_overlap_on_shifts ON public.daily_shifts;
CREATE TRIGGER prevent_orders_shifts_overlap_on_shifts
  BEFORE INSERT OR UPDATE ON public.daily_shifts
  FOR EACH ROW
  EXECUTE FUNCTION check_no_overlap_orders_shifts();

-- Source: 20260405000000_add_shifts_and_hybrid_work_types.sql
DROP TRIGGER IF EXISTS daily_shifts_updated_at ON public.daily_shifts;
CREATE TRIGGER daily_shifts_updated_at
  BEFORE UPDATE ON public.daily_shifts
  FOR EACH ROW
  EXECUTE FUNCTION update_daily_shifts_updated_at();

-- Source: 20260405000000_add_shifts_and_hybrid_work_types.sql
DROP TRIGGER IF EXISTS app_hybrid_rules_updated_at ON public.app_hybrid_rules;
CREATE TRIGGER app_hybrid_rules_updated_at
  BEFORE UPDATE ON public.app_hybrid_rules
  FOR EACH ROW
  EXECUTE FUNCTION update_daily_shifts_updated_at();

-- Source: 20260407000000_concurrent_editing_protection.sql
DROP TRIGGER IF EXISTS salary_drafts_updated_at ON public.salary_drafts;
CREATE TRIGGER salary_drafts_updated_at
  BEFORE UPDATE ON public.salary_drafts
  FOR EACH ROW
  EXECUTE FUNCTION public.update_salary_drafts_updated_at();

-- Source: 20260407000000_concurrent_editing_protection.sql
DROP TRIGGER IF EXISTS salary_records_version_increment ON public.salary_records;
CREATE TRIGGER salary_records_version_increment
  BEFORE UPDATE ON public.salary_records
  FOR EACH ROW
  EXECUTE FUNCTION public.increment_salary_record_version();

-- Source: 20260407110000_employee_commercial_records_and_iqama_docs.sql
DROP TRIGGER IF EXISTS trg_commercial_records_updated_at ON public.commercial_records;
CREATE TRIGGER trg_commercial_records_updated_at
  BEFORE UPDATE ON public.commercial_records
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260410000000_performance_engine_foundation.sql
DROP TRIGGER IF EXISTS trg_employee_targets_updated_at ON public.employee_targets;
CREATE TRIGGER trg_employee_targets_updated_at
  BEFORE UPDATE ON public.employee_targets
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260410000000_performance_engine_foundation.sql
DROP TRIGGER IF EXISTS trg_order_import_batches_updated_at ON public.order_import_batches;
CREATE TRIGGER trg_order_import_batches_updated_at
  BEFORE UPDATE ON public.order_import_batches
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260410000000_performance_engine_foundation.sql
DROP TRIGGER IF EXISTS trg_salary_month_snapshots_updated_at ON public.salary_month_snapshots;
CREATE TRIGGER trg_salary_month_snapshots_updated_at
  BEFORE UPDATE ON public.salary_month_snapshots
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260411050000_finance_transactions.sql
DROP TRIGGER IF EXISTS finance_transactions_updated_at ON public.finance_transactions;
CREATE TRIGGER finance_transactions_updated_at
  BEFORE UPDATE ON public.finance_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260703000001_treasury.sql
DROP TRIGGER IF EXISTS treasury_accounts_updated_at ON public.treasury_accounts;
CREATE TRIGGER treasury_accounts_updated_at
  BEFORE UPDATE ON public.treasury_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260703000001_treasury.sql
DROP TRIGGER IF EXISTS treasury_categories_updated_at ON public.treasury_categories;
CREATE TRIGGER treasury_categories_updated_at
  BEFORE UPDATE ON public.treasury_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260703000001_treasury.sql
DROP TRIGGER IF EXISTS treasury_transactions_updated_at ON public.treasury_transactions;
CREATE TRIGGER treasury_transactions_updated_at
  BEFORE UPDATE ON public.treasury_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260707064833_audit_missing_tables.sql
DROP TRIGGER IF EXISTS audit_treasury_transactions ON public.treasury_transactions;
CREATE TRIGGER audit_treasury_transactions
  AFTER INSERT OR DELETE ON public.treasury_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260707064833_audit_missing_tables.sql
DROP TRIGGER IF EXISTS audit_treasury_accounts ON public.treasury_accounts;
CREATE TRIGGER audit_treasury_accounts
  AFTER INSERT OR DELETE ON public.treasury_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260707064833_audit_missing_tables.sql
DROP TRIGGER IF EXISTS audit_treasury_categories ON public.treasury_categories;
CREATE TRIGGER audit_treasury_categories
  AFTER INSERT OR DELETE ON public.treasury_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260707064833_audit_missing_tables.sql
DROP TRIGGER IF EXISTS audit_spare_parts ON public.spare_parts;
CREATE TRIGGER audit_spare_parts
  AFTER INSERT OR DELETE ON public.spare_parts
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260707064833_audit_missing_tables.sql
DROP TRIGGER IF EXISTS audit_external_deductions ON public.external_deductions;
CREATE TRIGGER audit_external_deductions
  AFTER INSERT OR DELETE ON public.external_deductions
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260707064833_audit_missing_tables.sql
DROP TRIGGER IF EXISTS audit_employee_wallet_transactions ON public.employee_wallet_transactions;
CREATE TRIGGER audit_employee_wallet_transactions
  AFTER INSERT OR DELETE ON public.employee_wallet_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260714020000_alert_workflow_center.sql
DROP TRIGGER IF EXISTS trg_alerts_updated_at ON public.alerts;
CREATE TRIGGER trg_alerts_updated_at
  BEFORE UPDATE ON public.alerts
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260726000000_salary_approval_endpoint.sql
DROP TRIGGER IF EXISTS protect_approved_salary_record ON public.salary_records;
CREATE TRIGGER protect_approved_salary_record
  BEFORE INSERT OR UPDATE OR DELETE ON public.salary_records
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_approved_salary_record();

-- Source: 20260801013156_telegram_rider_self_service.sql
DROP TRIGGER IF EXISTS telegram_rider_requests_updated_at ON public.telegram_rider_requests;
CREATE TRIGGER telegram_rider_requests_updated_at
  BEFORE UPDATE ON public.telegram_rider_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260801013156_telegram_rider_self_service.sql
DROP TRIGGER IF EXISTS validate_telegram_violation_acknowledgement ON public.telegram_violation_acknowledgements;
CREATE TRIGGER validate_telegram_violation_acknowledgement
  BEFORE INSERT OR UPDATE ON public.telegram_violation_acknowledgements
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_telegram_violation_acknowledgement();

-- Source: 20260801013156_telegram_rider_self_service.sql
DROP TRIGGER IF EXISTS audit_telegram_rider_requests ON public.telegram_rider_requests;
CREATE TRIGGER audit_telegram_rider_requests
  AFTER INSERT OR DELETE ON public.telegram_rider_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260801013156_telegram_rider_self_service.sql
DROP TRIGGER IF EXISTS audit_telegram_violation_acknowledgements ON public.telegram_violation_acknowledgements;
CREATE TRIGGER audit_telegram_violation_acknowledgements
  AFTER INSERT OR DELETE ON public.telegram_violation_acknowledgements
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260810120000_leave_management_system.sql
DROP TRIGGER IF EXISTS trg_leave_ledger_append_only ON public.leave_ledger;
CREATE TRIGGER trg_leave_ledger_append_only
  BEFORE UPDATE OR DELETE ON public.leave_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.leave_ledger_block_mutation();

-- Source: 20260811143000_rental_violation_charges.sql
DROP TRIGGER IF EXISTS audit_rental_violation_charges ON public.rental_violation_charges;
CREATE TRIGGER audit_rental_violation_charges
  AFTER INSERT OR DELETE ON public.rental_violation_charges
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

-- Source: 20260812001000_maintenance_invoices_required.sql
DROP TRIGGER IF EXISTS update_maintenance_invoices_updated_at ON public.maintenance_invoices;
CREATE TRIGGER update_maintenance_invoices_updated_at
  BEFORE UPDATE ON public.maintenance_invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source: 20260812003000_maintenance_invoice_item_history.sql
DROP TRIGGER IF EXISTS snapshot_maintenance_invoice_item ON public.spare_parts;
CREATE TRIGGER snapshot_maintenance_invoice_item
  after insert ON public.spare_parts
  FOR EACH row
  EXECUTE FUNCTION public.snapshot_maintenance_invoice_item();

-- ============================================================
-- GRANTS AND REVOKES
-- ============================================================

REVOKE ALL ON FUNCTION private.advance_in_my_company(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.alerts_summary_rpc(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.approve_salary_records(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.assign_platform_account(uuid, uuid, date, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.employee_in_my_company(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.get_company_branding() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.get_my_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_permission(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_settings_management_access() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_active_user(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_admin_or_hr(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_internal_user() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.performance_dashboard_rpc(text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.replace_daily_orders_month_rpc(text, jsonb, text, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.rider_profile_performance_rpc(uuid, text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.unapprove_salary_record(uuid, text, integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.advance_in_my_company(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.alerts_summary_rpc(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.approve_salary_records(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.assign_platform_account(uuid, uuid, date, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.employee_in_my_company(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.get_company_branding() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.get_my_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_permission(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_settings_management_access() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_active_user(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_admin_or_hr(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_internal_user() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.performance_dashboard_rpc(text, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.replace_daily_orders_month_rpc(text, jsonb, text, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.rider_profile_performance_rpc(uuid, text, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.unapprove_salary_record(uuid, text, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.approve_salary_records(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.employee_in_my_company(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.performance_dashboard_rpc(text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unapprove_salary_record(uuid, text, integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.approve_salary_records(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.employee_in_my_company(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.performance_dashboard_rpc(text, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.unapprove_salary_record(uuid, text, integer) TO authenticated, service_role;

-- ==================================================
-- TABLE / SEQUENCE / VIEW PRIVILEGES (PostgREST client access)
-- Supabase init grants authenticated DML on public tables; RLS enforces rows.
-- Per-migration explicit grants/revokes applied after the platform-default pass.
-- Sources: Supabase platform init + 20260722143039, 20260702000001,
-- 20260811074623, 20260811172451, 20260811143000, 20260726003000,
-- 20260804140000, 20260801013156, 20260801193341, 20260325211000
-- ==================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

DO $$
DECLARE
  tbl record;
BEGIN
  FOR tbl IN
    SELECT c.relname AS name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
  LOOP
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated, service_role',
      tbl.name
    );
  END LOOP;
END $$;

DO $$
DECLARE
  seq record;
BEGIN
  FOR seq IN
    SELECT c.relname AS name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'S'
  LOOP
    EXECUTE format(
      'GRANT USAGE, SELECT ON SEQUENCE public.%I TO authenticated, service_role',
      seq.name
    );
  END LOOP;
END $$;

GRANT SELECT ON public.v_rider_daily_platform_orders TO authenticated, service_role;
GRANT SELECT ON public.v_rider_daily_performance TO authenticated, service_role;
GRANT SELECT ON public.v_rider_monthly_performance TO authenticated, service_role;

DO $$
BEGIN
  IF to_regclass('public.mv_rider_daily_performance') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT ON public.mv_rider_daily_performance TO authenticated, service_role';
  END IF;
  IF to_regclass('public.employee_wallet_balances') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT ON public.employee_wallet_balances TO authenticated';
  END IF;
END $$;

-- Migration-proven authenticated revokes (service_role retains access)
REVOKE ALL ON TABLE public.telegram_settings FROM anon, authenticated;
REVOKE ALL ON TABLE public.telegram_pending_fuel_imports FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.telegram_bot_activity FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.telegram_rider_requests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.telegram_violation_acknowledgements FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.telegram_notification_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.edge_rate_limits FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.telegram_pending_fuel_imports TO service_role;
GRANT SELECT, INSERT ON TABLE public.telegram_bot_activity TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.telegram_rider_requests TO service_role;
GRANT SELECT, INSERT ON TABLE public.telegram_violation_acknowledgements TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.telegram_notification_logs TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.edge_rate_limits TO service_role;

-- Sources: 20260511000000_auto_enum_operators.sql and
-- 20260606000003_fix_enum_search_path_and_duplicate_indexes.sql.
-- Dynamic DDL was omitted by the original baseline extractor. Reconstruct the
-- final STRICT immutable functions and their enum/text operators explicitly at
-- replay time, including the security search_path hardening.
DO $enum_operators$
DECLARE
  enum_record record;
  equal_enum_text text;
  equal_text_enum text;
  unequal_enum_text text;
  unequal_text_enum text;
BEGIN
  FOR enum_record IN
    SELECT type_catalog.typname
    FROM pg_type AS type_catalog
    JOIN pg_namespace AS namespace_catalog
      ON namespace_catalog.oid = type_catalog.typnamespace
    WHERE type_catalog.typtype = 'e'
      AND namespace_catalog.nspname = 'public'
  LOOP
    equal_enum_text := 'eq_' || enum_record.typname || '_text';
    equal_text_enum := 'eq_text_' || enum_record.typname;
    unequal_enum_text := 'neq_' || enum_record.typname || '_text';
    unequal_text_enum := 'neq_text_' || enum_record.typname;

    EXECUTE format(
      'CREATE OR REPLACE FUNCTION public.%I(a public.%I, b text) '
      'RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path = public '
      'AS $f$ SELECT a::text = b; $f$;',
      equal_enum_text,
      enum_record.typname
    );
    EXECUTE format(
      'CREATE OR REPLACE FUNCTION public.%I(a text, b public.%I) '
      'RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path = public '
      'AS $f$ SELECT a = b::text; $f$;',
      equal_text_enum,
      enum_record.typname
    );
    EXECUTE format(
      'CREATE OR REPLACE FUNCTION public.%I(a public.%I, b text) '
      'RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path = public '
      'AS $f$ SELECT a::text <> b; $f$;',
      unequal_enum_text,
      enum_record.typname
    );
    EXECUTE format(
      'CREATE OR REPLACE FUNCTION public.%I(a text, b public.%I) '
      'RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path = public '
      'AS $f$ SELECT a <> b::text; $f$;',
      unequal_text_enum,
      enum_record.typname
    );

    EXECUTE format('DROP OPERATOR IF EXISTS public.= (public.%I, text)', enum_record.typname);
    EXECUTE format(
      'CREATE OPERATOR public.= (LEFTARG = public.%I, RIGHTARG = text, '
      'PROCEDURE = public.%I, COMMUTATOR = ''='')',
      enum_record.typname,
      equal_enum_text
    );
    EXECUTE format('DROP OPERATOR IF EXISTS public.= (text, public.%I)', enum_record.typname);
    EXECUTE format(
      'CREATE OPERATOR public.= (LEFTARG = text, RIGHTARG = public.%I, '
      'PROCEDURE = public.%I, COMMUTATOR = ''='')',
      enum_record.typname,
      equal_text_enum
    );
    EXECUTE format('DROP OPERATOR IF EXISTS public.<> (public.%I, text)', enum_record.typname);
    EXECUTE format(
      'CREATE OPERATOR public.<> (LEFTARG = public.%I, RIGHTARG = text, '
      'PROCEDURE = public.%I, COMMUTATOR = ''<>'')',
      enum_record.typname,
      unequal_enum_text
    );
    EXECUTE format('DROP OPERATOR IF EXISTS public.<> (text, public.%I)', enum_record.typname);
    EXECUTE format(
      'CREATE OPERATOR public.<> (LEFTARG = text, RIGHTARG = public.%I, '
      'PROCEDURE = public.%I, COMMUTATOR = ''<>'')',
      enum_record.typname,
      unequal_text_enum
    );
  END LOOP;
END;
$enum_operators$;
