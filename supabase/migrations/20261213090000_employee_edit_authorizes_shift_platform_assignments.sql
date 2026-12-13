-- Employee edit permission authorizes shift and hybrid platform assignments.
--
-- The Employees page lets operations users (employee edit, no salary-scheme
-- access) set an employee's platforms. The payroll guard added in
-- 20260828225307 still demanded salary-scheme edit for shift and hybrid
-- platforms, so assigning an employee to e.g. Amazon failed for them.
--
-- The guard now accepts employee edit OR salary-scheme edit. Salary-scheme
-- edit keeps governing the schemes themselves. Removing a platform still needs
-- employee delete, enforced by public.save_employee_platform_assignments and
-- the employee_page_remove_assignments RLS policy.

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
  AND NOT private.has_permission('employees', 'edit')
  AND NOT private.has_permission('salary_schemes', 'edit')
  THEN
    RAISE EXCEPTION 'Employee edit permission is required to change shift or hybrid employee assignments'
      USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;
