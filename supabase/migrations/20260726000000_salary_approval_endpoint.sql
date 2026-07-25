BEGIN;

-- Approval is a separate financial capability. Existing admin/finance users
-- keep it only when they already had salary edit access.
ALTER TABLE public.user_permissions
  ADD COLUMN IF NOT EXISTS can_approve boolean NOT NULL DEFAULT false;

UPDATE public.user_permissions AS permission
SET can_approve = true
FROM public.user_roles AS user_role
WHERE permission.user_id = user_role.user_id
  AND permission.permission_key = 'salaries'
  AND permission.can_edit
  AND user_role.role IN ('admin'::public.app_role, 'finance'::public.app_role);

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

REVOKE ALL ON FUNCTION private.has_permission(text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_permission(text, text)
  TO authenticated, service_role;

-- Only the approval RPCs may change the approval state. Other edits to pending
-- rows keep using the ordinary salary edit permission and RLS policies.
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

REVOKE ALL ON FUNCTION public.protect_approved_salary_record()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS protect_approved_salary_record
  ON public.salary_records;
CREATE TRIGGER protect_approved_salary_record
  BEFORE INSERT OR UPDATE OR DELETE ON public.salary_records
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_approved_salary_record();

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

REVOKE ALL ON FUNCTION private.approve_salary_records(jsonb)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.unapprove_salary_record(uuid, text, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.approve_salary_records(jsonb)
  TO authenticated;
GRANT EXECUTE ON FUNCTION private.unapprove_salary_record(uuid, text, integer)
  TO authenticated;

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

REVOKE ALL ON FUNCTION public.approve_salary_records(jsonb)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unapprove_salary_record(uuid, text, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_salary_records(jsonb)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.unapprove_salary_record(uuid, text, integer)
  TO authenticated;

COMMIT;
