-- Approved payroll is immutable until an explicit unapproval.

CREATE OR REPLACE FUNCTION public.protect_approved_salary_record()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_approved THEN
      RAISE EXCEPTION 'Approved salary records cannot be deleted; unapprove the record first'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.is_approved THEN
    IF NEW.is_approved THEN
      RAISE EXCEPTION 'Approved salary records cannot be modified; unapprove the record first'
        USING ERRCODE = '55000';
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
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_approved_salary_record()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS protect_approved_salary_record
  ON public.salary_records;
CREATE TRIGGER protect_approved_salary_record
  BEFORE UPDATE OR DELETE ON public.salary_records
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_approved_salary_record();

-- Bulk recalculation must leave approved rows untouched. Direct per-employee
-- calls remain protected by the trigger above.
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

REVOKE ALL ON FUNCTION public.calculate_salary_for_month(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calculate_salary_for_month(text, text)
  TO service_role;
