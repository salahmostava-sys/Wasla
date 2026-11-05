-- R-2 (docs/BUG_REPORT_2026-11-04.md), verified against Production: the pre-delete check
-- public.check_employee_operational_records is SECURITY INVOKER (20260504000001 converted it,
-- and reconciliation_baseline asserts it stays INVOKER), so RLS filters what it can see. A user who may
-- delete employees but cannot read salary_records / advances / attendance / daily_orders /
-- vehicle_assignments gets `false`, the frontend lets the delete through, and the foreign keys
-- (ON DELETE CASCADE for those tables) then erase the employee's payroll and order history.
--
-- The check cannot be made SECURITY DEFINER without breaking that contract, so the protection moves
-- into the database where RLS cannot hide anything: a BEFORE DELETE trigger on employees (SECURITY
-- DEFINER, not callable as an RPC) refuses the delete for end-user roles when any of those records
-- exist. service_role / postgres / migrations are not end-user roles and are unaffected, as in
-- 20261104130000. platform_accounts is not checked here: its foreign key is ON DELETE SET NULL.
BEGIN;

CREATE OR REPLACE FUNCTION public.employees_block_delete_with_records()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- current_user is the definer inside this function, so read the role the session switched to.
  IF COALESCE(current_setting('role', true), '') NOT IN ('authenticated', 'anon') THEN
    RETURN OLD;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.daily_orders        WHERE employee_id = OLD.id
    UNION ALL
    SELECT 1 FROM public.advances            WHERE employee_id = OLD.id
    UNION ALL
    SELECT 1 FROM public.attendance          WHERE employee_id = OLD.id
    UNION ALL
    SELECT 1 FROM public.vehicle_assignments WHERE employee_id = OLD.id
    UNION ALL
    SELECT 1 FROM public.salary_records      WHERE employee_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'لا يمكن حذف الموظف لوجود طلبات أو سلف أو حضور أو رواتب مسجلة باسمه'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.employees_block_delete_with_records() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_employees_block_delete_with_records ON public.employees;
CREATE TRIGGER trg_employees_block_delete_with_records
  BEFORE DELETE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.employees_block_delete_with_records();

COMMIT;
