-- P0 payroll authority, financial-input governance, and payment permission.
-- This migration is deliberately additive: it supersedes unsafe runtime
-- functions and policies without changing historical migrations or data.

BEGIN;

-- ---------------------------------------------------------------------------
-- Payment is a distinct authority from salary approval.
-- ---------------------------------------------------------------------------

ALTER TABLE public.user_permissions
  ADD COLUMN IF NOT EXISTS can_pay boolean NOT NULL DEFAULT false;

ALTER TABLE private.role_permission_templates
  ADD COLUMN IF NOT EXISTS can_pay boolean NOT NULL DEFAULT false;

UPDATE private.role_permission_templates
SET can_pay = true
WHERE permission_key = 'salaries'
  AND role IN ('admin'::public.app_role, 'finance'::public.app_role);

-- Preserve payment capability for existing Admin/Finance users that already
-- had an explicit salary-approval grant. Explicit denials stay denied.
UPDATE public.user_permissions AS permission
SET can_pay = true
FROM public.user_roles AS user_role
WHERE permission.user_id = user_role.user_id
  AND permission.permission_key = 'salaries'
  AND permission.can_approve IS TRUE
  AND user_role.role IN ('admin'::public.app_role, 'finance'::public.app_role);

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
  SELECT user_role.role
  INTO v_role
  FROM public.user_roles AS user_role
  WHERE user_role.user_id = p_user_id
  ORDER BY CASE user_role.role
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
      WHEN p_action = 'pay' THEN template.can_pay
      WHEN p_action = 'delete' THEN template.can_delete
      ELSE false
    END
  INTO v_allowed
  FROM private.role_permission_templates AS template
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

  RETURN private.role_default_permission(auth.uid(), v_permission_key, p_action);
END;
$$;

-- ---------------------------------------------------------------------------
-- Financial inputs must be governed by the financial capability that changes
-- the payroll calculation, not a generic application configuration grant.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_delete_policy" ON public.app_hybrid_rules;
CREATE POLICY "unified_delete_policy" ON public.app_hybrid_rules FOR DELETE TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.has_permission('salary_schemes', 'delete')
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.app_hybrid_rules;
CREATE POLICY "unified_insert_policy" ON public.app_hybrid_rules FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND public.has_permission('salary_schemes', 'edit')
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.app_hybrid_rules;
CREATE POLICY "unified_update_policy" ON public.app_hybrid_rules FOR UPDATE TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.has_permission('salary_schemes', 'edit')
  )
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND public.has_permission('salary_schemes', 'edit')
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.apps;
CREATE POLICY "unified_delete_policy" ON public.apps FOR DELETE TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.has_permission('apps', 'delete')
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.apps;
CREATE POLICY "unified_insert_policy" ON public.apps FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND public.has_permission('apps', 'edit')
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.apps;
CREATE POLICY "unified_update_policy" ON public.apps FOR UPDATE TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.has_permission('apps', 'edit')
  )
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND public.has_permission('apps', 'edit')
  );

CREATE OR REPLACE FUNCTION private.enforce_financial_app_configuration_authorization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_requires_financial_authority boolean := false;
BEGIN
  -- Database migrations and maintenance operate without an end-user JWT. All
  -- authenticated requests continue through the permission check below.
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_requires_financial_authority := true;
  ELSIF TG_OP = 'INSERT' THEN
    v_requires_financial_authority :=
      NEW.scheme_id IS NOT NULL
      OR COALESCE(NEW.work_type, 'orders') <> 'orders'
      OR COALESCE(NEW.custom_columns, '{}'::jsonb) <> '{}'::jsonb
      OR NEW.is_active IS NOT TRUE;
  ELSE
    v_requires_financial_authority :=
      NEW.scheme_id IS DISTINCT FROM OLD.scheme_id
      OR NEW.work_type IS DISTINCT FROM OLD.work_type
      OR NEW.custom_columns IS DISTINCT FROM OLD.custom_columns
      OR NEW.is_active IS DISTINCT FROM OLD.is_active;
  END IF;

  IF v_requires_financial_authority
    AND NOT private.has_permission(
      'salary_schemes',
      CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'edit' END
    )
  THEN
    RAISE EXCEPTION 'Salary scheme permission is required to change payroll-affecting application configuration'
      USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS enforce_financial_app_configuration_authorization ON public.apps;
CREATE TRIGGER enforce_financial_app_configuration_authorization
  BEFORE INSERT OR UPDATE OR DELETE ON public.apps
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_financial_app_configuration_authorization();

CREATE OR REPLACE FUNCTION private.enforce_financial_employee_authorization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_requires_financial_authority boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  v_requires_financial_authority :=
    CASE
      WHEN TG_OP = 'INSERT' THEN
        COALESCE(NEW.base_salary, 0) <> 0
        OR COALESCE(NEW.allowances, '{}'::jsonb) <> '{}'::jsonb
      ELSE
        NEW.base_salary IS DISTINCT FROM OLD.base_salary
        OR NEW.allowances IS DISTINCT FROM OLD.allowances
    END;

  IF v_requires_financial_authority
    AND NOT private.has_permission('salary', 'edit')
  THEN
    RAISE EXCEPTION 'Salary edit permission is required to change employee compensation inputs'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_financial_employee_authorization ON public.employees;
CREATE TRIGGER enforce_financial_employee_authorization
  BEFORE INSERT OR UPDATE OF base_salary, allowances ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_financial_employee_authorization();

CREATE OR REPLACE FUNCTION private.enforce_financial_employee_app_authorization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_new_app_id uuid := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.app_id END;
  v_old_app_id uuid := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.app_id END;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.apps AS app
    WHERE app.id IN (v_new_app_id, v_old_app_id)
      AND COALESCE(app.work_type, 'orders') IN ('shift', 'hybrid')
  )
  AND NOT private.has_permission('salary_schemes', 'edit')
  THEN
    RAISE EXCEPTION 'Salary scheme edit permission is required to change shift or hybrid employee assignments'
      USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS enforce_financial_employee_app_authorization ON public.employee_apps;
CREATE TRIGGER enforce_financial_employee_app_authorization
  BEFORE INSERT OR UPDATE OR DELETE ON public.employee_apps
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_financial_employee_app_authorization();

-- ---------------------------------------------------------------------------
-- Authoritative salary approval: the client submits a request and auditable
-- manual additions/deductions; the database derives every source component.
-- Automatic attendance deductions remain permanently zero by policy.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.salary_snapshot_numeric(
  p_value text,
  p_field text
)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_value numeric;
BEGIN
  IF p_value IS NULL THEN
    RETURN 0;
  END IF;

  BEGIN
    v_value := p_value::numeric;
  EXCEPTION
    WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Salary snapshot field % must be numeric', p_field
        USING ERRCODE = '22023';
  END;

  IF v_value < 0 OR v_value = 'NaN'::numeric THEN
    RAISE EXCEPTION 'Salary snapshot field % must be a non-negative number', p_field
      USING ERRCODE = '22023';
  END IF;

  RETURN v_value;
END;
$$;

CREATE OR REPLACE FUNCTION private.authoritative_salary_approval_components(
  p_employee_id uuid,
  p_month_year text,
  p_sheet_snapshot jsonb
)
RETURNS TABLE (
  base_salary numeric,
  allowances numeric,
  attendance_deduction numeric,
  advance_deduction numeric,
  external_deduction numeric,
  manual_deduction numeric,
  net_salary numeric,
  sheet_snapshot jsonb
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_platform_pay record;
  v_employee_base numeric := 0;
  v_platform_total numeric := 0;
  v_incentives numeric := 0;
  v_sick_allowance numeric := 0;
  v_custom_additions numeric := 0;
  v_custom_deductions numeric := 0;
  v_advance numeric := 0;
  v_fines numeric := 0;
  v_other_external numeric := 0;
  v_item record;
  v_snapshot_base numeric := 0;
  v_has_platform_activity boolean := false;
BEGIN
  IF p_employee_id IS NULL
    OR p_month_year !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
    OR p_sheet_snapshot IS NULL
    OR jsonb_typeof(p_sheet_snapshot) <> 'object'
    OR jsonb_typeof(p_sheet_snapshot -> 'platformSalaries') <> 'object'
  THEN
    RAISE EXCEPTION 'Salary approval requires a valid employee, month, and sheet snapshot'
      USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(employee.base_salary, 0)
  INTO v_employee_base
  FROM public.employees AS employee
  WHERE employee.id = p_employee_id
  FOR KEY SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee not found'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT *
  INTO v_platform_pay
  FROM public.calculate_employee_platform_pay(p_employee_id, p_month_year);

  v_has_platform_activity :=
    COALESCE(v_platform_pay.total_orders, 0) > 0
    OR COALESCE(v_platform_pay.total_shift_days, 0) > 0;

  base_salary := CASE
    WHEN v_has_platform_activity THEN COALESCE(v_platform_pay.base_salary, 0)
    ELSE v_employee_base
  END;

  FOR v_item IN
    SELECT item.key, item.value
    FROM jsonb_each_text(p_sheet_snapshot -> 'platformSalaries') AS item(key, value)
  LOOP
    v_platform_total := v_platform_total
      + private.salary_snapshot_numeric(v_item.value, 'platformSalaries.' || v_item.key);
  END LOOP;

  IF v_has_platform_activity THEN
    v_snapshot_base := v_platform_total;
  ELSE
    v_snapshot_base := private.salary_snapshot_numeric(
      p_sheet_snapshot ->> 'engineBaseSalary',
      'engineBaseSalary'
    );
  END IF;

  IF abs(v_snapshot_base - base_salary) > 0.01 THEN
    RAISE EXCEPTION 'Salary source data changed before approval; reload and try again'
      USING ERRCODE = 'PT409';
  END IF;

  v_incentives := private.salary_snapshot_numeric(
    p_sheet_snapshot ->> 'incentives',
    'incentives'
  );
  v_sick_allowance := private.salary_snapshot_numeric(
    p_sheet_snapshot ->> 'sickAllowance',
    'sickAllowance'
  );

  IF p_sheet_snapshot ? 'customAdditions'
    AND jsonb_typeof(p_sheet_snapshot -> 'customAdditions') <> 'object'
  THEN
    RAISE EXCEPTION 'Salary snapshot customAdditions must be an object'
      USING ERRCODE = '22023';
  END IF;
  FOR v_item IN
    SELECT item.key, item.value
    FROM jsonb_each_text(COALESCE(p_sheet_snapshot -> 'customAdditions', '{}'::jsonb)) AS item(key, value)
  LOOP
    v_custom_additions := v_custom_additions
      + private.salary_snapshot_numeric(v_item.value, 'customAdditions.' || v_item.key);
  END LOOP;

  IF p_sheet_snapshot ? 'customDeductions'
    AND jsonb_typeof(p_sheet_snapshot -> 'customDeductions') <> 'object'
  THEN
    RAISE EXCEPTION 'Salary snapshot customDeductions must be an object'
      USING ERRCODE = '22023';
  END IF;
  FOR v_item IN
    SELECT item.key, item.value
    FROM jsonb_each_text(COALESCE(p_sheet_snapshot -> 'customDeductions', '{}'::jsonb)) AS item(key, value)
  LOOP
    v_custom_deductions := v_custom_deductions
      + private.salary_snapshot_numeric(v_item.value, 'customDeductions.' || v_item.key);
  END LOOP;

  SELECT COALESCE(SUM(installment.amount), 0)
  INTO v_advance
  FROM public.advances AS advance_record
  JOIN public.advance_installments AS installment
    ON installment.advance_id = advance_record.id
  WHERE advance_record.employee_id = p_employee_id
    AND installment.month_year = p_month_year
    AND installment.status IN ('pending'::public.installment_status, 'deferred'::public.installment_status);

  SELECT
    COALESCE(SUM(CASE
      WHEN deduction.type = 'fine'::public.deduction_type
       AND COALESCE(deduction.payment_status, 'unpaid') <> 'paid'
      THEN deduction.amount
      ELSE 0
    END), 0),
    COALESCE(SUM(CASE
      WHEN deduction.type <> 'fine'::public.deduction_type THEN deduction.amount
      ELSE 0
    END), 0)
  INTO v_fines, v_other_external
  FROM public.external_deductions AS deduction
  WHERE deduction.employee_id = p_employee_id
    AND deduction.apply_month = p_month_year
    AND deduction.approval_status = 'approved'::public.approval_status;

  allowances := v_incentives + v_sick_allowance + v_custom_additions;
  attendance_deduction := 0;
  advance_deduction := v_advance;
  external_deduction := v_fines + v_other_external;
  manual_deduction := v_custom_deductions;
  net_salary := greatest(
    base_salary + allowances - advance_deduction - external_deduction - manual_deduction,
    0
  );
  sheet_snapshot := p_sheet_snapshot || jsonb_build_object(
    'engineBaseSalary', base_salary,
    'violations', v_fines,
    'externalDeduction', v_other_external,
    'advanceDeduction', advance_deduction
  );

  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION private.salary_snapshot_numeric(text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.authoritative_salary_approval_components(uuid, text, jsonb)
  FROM PUBLIC, anon, authenticated;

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
  v_components record;
  v_salary_id uuid;
  v_salary_version integer;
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
      OR v_record.payment_method NOT IN ('bank', 'cash')
      OR v_record.sheet_snapshot IS NULL
      OR jsonb_typeof(v_record.sheet_snapshot) <> 'object'
      OR (v_record.expected_version IS NOT NULL AND v_record.expected_version < 1)
    THEN
      RAISE EXCEPTION 'Approval payload contains an invalid salary record'
        USING ERRCODE = '22023';
    END IF;

    IF v_record.attendance_deduction <> 0 THEN
      RAISE EXCEPTION 'Automatic attendance deductions are disabled by policy'
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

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
      USING ERRCODE = 'PT409';
  END IF;

  PERFORM set_config('wasla.salary_approval_actor', v_actor::text, true);

  BEGIN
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
      SELECT *
      INTO v_components
      FROM private.authoritative_salary_approval_components(
        v_record.employee_id,
        v_record.month_year,
        v_record.sheet_snapshot
      );

      IF abs(v_record.base_salary - v_components.base_salary) > 0.01
        OR abs(v_record.allowances - v_components.allowances) > 0.01
        OR abs(v_record.advance_deduction - v_components.advance_deduction) > 0.01
        OR abs(v_record.external_deduction - v_components.external_deduction) > 0.01
        OR abs(v_record.manual_deduction - v_components.manual_deduction) > 0.01
      THEN
        RAISE EXCEPTION 'Salary source data changed before approval; reload and try again'
          USING ERRCODE = 'PT409';
      END IF;

      IF v_record.expected_version IS NULL THEN
        INSERT INTO public.salary_records (
          employee_id, month_year, base_salary, allowances, attendance_deduction,
          advance_deduction, external_deduction, manual_deduction, net_salary,
          is_approved, approved_by, approved_at, payment_method, sheet_snapshot,
          created_by, updated_by
        )
        VALUES (
          v_record.employee_id, v_record.month_year, v_components.base_salary,
          v_components.allowances, v_components.attendance_deduction,
          v_components.advance_deduction, v_components.external_deduction,
          v_components.manual_deduction, v_components.net_salary, true,
          v_actor, clock_timestamp(), v_record.payment_method,
          v_components.sheet_snapshot, v_actor, v_actor
        )
        RETURNING salary_records.id, salary_records.version
        INTO v_salary_id, v_salary_version;
      ELSE
        UPDATE public.salary_records AS salary
        SET base_salary = v_components.base_salary,
            allowances = v_components.allowances,
            attendance_deduction = v_components.attendance_deduction,
            advance_deduction = v_components.advance_deduction,
            external_deduction = v_components.external_deduction,
            manual_deduction = v_components.manual_deduction,
            net_salary = v_components.net_salary,
            is_approved = true,
            approved_by = v_actor,
            approved_at = clock_timestamp(),
            payment_method = v_record.payment_method,
            sheet_snapshot = v_components.sheet_snapshot,
            updated_by = v_actor
        WHERE salary.employee_id = v_record.employee_id
          AND salary.month_year = v_record.month_year
          AND salary.version = v_record.expected_version
        RETURNING salary.id, salary.version
        INTO v_salary_id, v_salary_version;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'A salary record changed before approval; reload and try again'
            USING ERRCODE = 'PT409';
        END IF;
      END IF;

      employee_id := v_record.employee_id;
      id := v_salary_id;
      version := v_salary_version;
      RETURN NEXT;
    END LOOP;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'A salary record changed before approval; reload and try again'
        USING ERRCODE = 'PT409';
  END;
END;
$$;

REVOKE ALL ON FUNCTION private.approve_salary_records(jsonb)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.approve_salary_records(jsonb)
  TO authenticated;

-- Keep the legacy B6 RPC safe while `pay_salary` provides independent payment
-- authority. The trigger observes the caller JWT even when the B6 routine is
-- SECURITY DEFINER, so approval alone cannot complete its payment update.
CREATE OR REPLACE FUNCTION private.enforce_salary_payment_authorization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.paid_at IS DISTINCT FROM OLD.paid_at
    OR NEW.paid_by IS DISTINCT FROM OLD.paid_by
  THEN
    IF auth.uid() IS NULL
      OR NOT private.has_permission('salary', 'pay')
    THEN
      RAISE EXCEPTION 'Salary payment permission is required'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.enforce_salary_payment_authorization()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_salary_payment_authorization ON public.salary_records;
CREATE TRIGGER enforce_salary_payment_authorization
  BEFORE UPDATE OF paid_at, paid_by ON public.salary_records
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_salary_payment_authorization();

-- The B6 settlement routine is immutable. Keep it inaccessible to API roles
-- and expose this forward-only pay-capability boundary instead.
CREATE OR REPLACE FUNCTION private.pay_salary(p_salary_id uuid)
RETURNS TABLE (
  salary_id uuid,
  employee_id uuid,
  month_year text,
  payment_state text,
  paid_at timestamptz,
  paid_by uuid,
  already_paid boolean,
  settled_installment_ids uuid[]
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_salary public.salary_records%ROWTYPE;
  v_snapshot jsonb;
  v_installment_ids uuid[] := ARRAY[]::uuid[];
  v_affected_advance_ids uuid[] := ARRAY[]::uuid[];
  v_distinct_id_count bigint := 0;
  v_found_count bigint := 0;
  v_expected_count integer := 0;
  v_installment_total numeric := 0;
  v_now timestamptz;
  v_installment record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to pay a salary'
      USING ERRCODE = '42501';
  END IF;

  IF NOT private.has_permission('salary', 'pay') THEN
    RAISE EXCEPTION 'Salary payment permission is required'
      USING ERRCODE = '42501';
  END IF;

  IF p_salary_id IS NULL THEN
    RAISE EXCEPTION 'A salary record is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT salary.*
  INTO v_salary
  FROM public.salary_records AS salary
  WHERE salary.id = p_salary_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salary record not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_salary.is_approved THEN
    RAISE EXCEPTION 'Only approved salary records can be paid'
      USING ERRCODE = '55000';
  END IF;

  IF v_salary.paid_at IS NOT NULL THEN
    RETURN QUERY
    SELECT
      v_salary.id,
      v_salary.employee_id,
      v_salary.month_year,
      'paid'::text,
      v_salary.paid_at,
      v_salary.paid_by,
      true,
      ARRAY[]::uuid[];
    RETURN;
  END IF;

  IF v_salary.paid_by IS NOT NULL THEN
    RAISE EXCEPTION 'Salary payment state is invalid'
      USING ERRCODE = '55000';
  END IF;

  v_snapshot := COALESCE(v_salary.sheet_snapshot, '{}'::jsonb);
  IF v_snapshot ? 'advanceInstallmentIds' THEN
    IF jsonb_typeof(v_snapshot -> 'advanceInstallmentIds') <> 'array' THEN
      RAISE EXCEPTION 'Approved salary installment identity is invalid'
        USING ERRCODE = '55000';
    END IF;

    IF jsonb_array_length(v_snapshot -> 'advanceInstallmentIds') > 0 THEN
      IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(v_snapshot -> 'advanceInstallmentIds') AS item(value)
        WHERE value !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      ) THEN
        RAISE EXCEPTION 'Approved salary installment identity is invalid'
          USING ERRCODE = '55000';
      END IF;
    END IF;

    SELECT
      COALESCE(
        array_agg(item.value::uuid ORDER BY item.ordinality),
        ARRAY[]::uuid[]
      ),
      COUNT(DISTINCT item.value)
    INTO v_installment_ids, v_distinct_id_count
    FROM jsonb_array_elements_text(v_snapshot -> 'advanceInstallmentIds')
      WITH ORDINALITY AS item(value, ordinality);

    IF jsonb_array_length(v_snapshot -> 'advanceInstallmentIds') <> v_distinct_id_count THEN
      RAISE EXCEPTION 'Approved salary installment identity contains duplicates'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  v_expected_count := cardinality(v_installment_ids);
  IF v_salary.advance_deduction > 0 AND v_expected_count = 0 THEN
    RAISE EXCEPTION 'Approved salary installment identity is unavailable'
      USING ERRCODE = '55000';
  END IF;
  IF v_salary.advance_deduction = 0 AND v_expected_count > 0 THEN
    RAISE EXCEPTION 'Approved salary installment identity does not match the salary deduction'
      USING ERRCODE = '55000';
  END IF;

  -- Lock parent advances first in a deterministic order. This prevents two
  -- salary payments for different months from deadlocking on one advance.
  IF v_expected_count > 0 THEN
    SELECT
      COUNT(*),
      COALESCE(SUM(installment.amount), 0),
      COALESCE(
        array_agg(DISTINCT advance.id ORDER BY advance.id),
        ARRAY[]::uuid[]
      )
    INTO v_found_count, v_installment_total, v_affected_advance_ids
    FROM public.advance_installments AS installment
    JOIN public.advances AS advance
      ON advance.id = installment.advance_id
    WHERE installment.id = ANY(v_installment_ids)
      AND advance.employee_id = v_salary.employee_id;

    IF v_found_count <> v_expected_count
      OR v_installment_total IS DISTINCT FROM v_salary.advance_deduction
    THEN
      RAISE EXCEPTION 'Approved salary installment identity does not match the approved salary'
        USING ERRCODE = '55000';
    END IF;

    PERFORM 1
    FROM public.advances AS advance
    WHERE advance.id = ANY(v_affected_advance_ids)
    ORDER BY advance.id
    FOR UPDATE;

    v_found_count := 0;
    v_installment_total := 0;
    v_affected_advance_ids := ARRAY[]::uuid[];
    FOR v_installment IN
      SELECT
        installment.id,
        installment.advance_id,
        installment.month_year,
        installment.amount,
        installment.status
      FROM public.advance_installments AS installment
      JOIN public.advances AS advance
        ON advance.id = installment.advance_id
      WHERE installment.id = ANY(v_installment_ids)
        AND advance.employee_id = v_salary.employee_id
      ORDER BY installment.id
      FOR UPDATE OF installment
    LOOP
      v_found_count := v_found_count + 1;
      v_installment_total := v_installment_total + v_installment.amount;

      IF v_installment.month_year IS DISTINCT FROM v_salary.month_year
        OR v_installment.status::text NOT IN ('pending', 'deferred', 'deducted')
      THEN
        RAISE EXCEPTION 'Approved salary installment changed before payment'
          USING ERRCODE = '40001';
      END IF;

      IF NOT v_installment.advance_id = ANY(v_affected_advance_ids) THEN
        v_affected_advance_ids := array_append(
          v_affected_advance_ids,
          v_installment.advance_id
        );
      END IF;
    END LOOP;

    IF v_found_count <> v_expected_count
      OR v_installment_total IS DISTINCT FROM v_salary.advance_deduction
    THEN
      RAISE EXCEPTION 'Approved salary installment changed before payment'
        USING ERRCODE = '40001';
    END IF;
  END IF;

  v_now := clock_timestamp();

  IF v_expected_count > 0 THEN
    UPDATE public.advance_installments AS installment
    SET status = 'deducted'::public.installment_status,
        deducted_at = v_now,
        updated_by = v_actor
    WHERE installment.id = ANY(v_installment_ids)
      AND installment.status IN (
        'pending'::public.installment_status,
        'deferred'::public.installment_status
      );

    UPDATE public.advances AS advance
    SET status = 'completed'::public.advance_status
    WHERE advance.id = ANY(v_affected_advance_ids)
      AND advance.is_written_off IS NOT TRUE
      AND advance.status IS DISTINCT FROM 'completed'::public.advance_status
      AND NOT EXISTS (
        SELECT 1
        FROM public.advance_installments AS other_installment
        WHERE other_installment.advance_id = advance.id
          AND other_installment.status <> 'deducted'::public.installment_status
      );
  END IF;

  PERFORM set_config('wasla.salary_payment_actor', v_actor::text, true);

  UPDATE public.salary_records AS salary
  SET paid_at = v_now,
      paid_by = v_actor,
      updated_by = v_actor
  WHERE salary.id = v_salary.id;

  RETURN QUERY
  SELECT
    salary.id,
    salary.employee_id,
    salary.month_year,
    'paid'::text,
    salary.paid_at,
    salary.paid_by,
    false,
    v_installment_ids
  FROM public.salary_records AS salary
  WHERE salary.id = v_salary.id;
END;
$$;

REVOKE ALL ON FUNCTION private.pay_salary(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.pay_salary(p_salary_id uuid)
RETURNS TABLE (
  salary_id uuid,
  employee_id uuid,
  month_year text,
  payment_state text,
  paid_at timestamptz,
  paid_by uuid,
  already_paid boolean,
  settled_installment_ids uuid[]
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT *
  FROM private.pay_salary(p_salary_id);
$$;

REVOKE ALL ON FUNCTION public.pay_salary(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.pay_salary(uuid)
  TO authenticated;


NOTIFY pgrst, 'reload schema';

COMMIT;
