-- H3: attendance-only users must not read the full public.employees row.
--
-- The baseline SELECT policy (supabase/baseline/007_final_rls.sql "unified_select_policy")
-- admitted has_permission('attendance', 'view') next to employees.view, so an
-- attendance viewer could read every column (iban, bank_account_number, national_id,
-- base_salary, ...) through PostgREST.
--
-- After this migration:
--   * public.get_attendance_employees() is the attendance read path. It returns only
--     the columns the attendance module and its roster filters use
--     (frontend/services/attendanceService.ts, frontend/shared/lib/employeeVisibility.ts)
--     and requires an internal user with attendance.view.
--   * Direct SELECT on public.employees requires employees.view.
--
-- No frontend or database consumer other than attendanceService.ts relied on the
-- attendance branch of the policy (the server rider-request join uses service_role).
BEGIN;

CREATE OR REPLACE FUNCTION private.get_attendance_employees()
RETURNS TABLE (
  id uuid,
  name text,
  job_title text,
  sponsorship_status text,
  probation_end_date date,
  status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.is_internal_user()
     OR NOT private.has_permission('attendance', 'view') THEN
    RAISE EXCEPTION 'Attendance view permission is required'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    employee.id,
    employee.name,
    employee.job_title,
    employee.sponsorship_status::text,
    employee.probation_end_date,
    employee.status::text
  FROM public.employees AS employee;
END;
$$;

COMMENT ON FUNCTION private.get_attendance_employees() IS
  'Attendance-only employee projection (no identity, banking or salary columns). Uses the caller attendance.view permission; never accepts an actor id.';

REVOKE ALL ON FUNCTION private.get_attendance_employees()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.get_attendance_employees()
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_attendance_employees()
RETURNS TABLE (
  id uuid,
  name text,
  job_title text,
  sponsorship_status text,
  probation_end_date date,
  status text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT *
  FROM private.get_attendance_employees();
$$;

COMMENT ON FUNCTION public.get_attendance_employees() IS
  'PostgREST entry point for the attendance employee projection; delegates to private.get_attendance_employees().';

REVOKE ALL ON FUNCTION public.get_attendance_employees()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_attendance_employees()
  TO authenticated, service_role;

-- Same shape as the baseline policy, without the attendance branch.
DROP POLICY IF EXISTS "unified_select_policy" ON public.employees;
CREATE POLICY "unified_select_policy" ON public.employees FOR SELECT
  USING (
    public.is_internal_user() AND public.has_permission('employees'::text, 'view'::text)
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
