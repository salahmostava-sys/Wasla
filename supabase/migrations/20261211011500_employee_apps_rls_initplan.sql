-- Wrap row-independent permission helpers in the 20261210214500 employee_apps
-- policies as scalar InitPlans (Supabase lint 0003_auth_rls_initplan), matching
-- 20261105120000 and supabase/tests/rls_initplan_permission_checks.test.sql.
BEGIN;

ALTER POLICY "employee_page_read_assignments" ON public.employee_apps
  USING (
    (SELECT public.is_active_user(auth.uid()))
    AND private.employee_in_my_company(employee_id)
    AND (SELECT public.has_permission('employees', 'view'))
  );

ALTER POLICY "employee_page_add_assignments" ON public.employee_apps
  WITH CHECK (
    (SELECT public.is_active_user(auth.uid()))
    AND private.employee_in_my_company(employee_id)
    AND (SELECT public.has_permission('employees', 'edit'))
  );

ALTER POLICY "employee_page_remove_assignments" ON public.employee_apps
  USING (
    (SELECT public.is_active_user(auth.uid()))
    AND private.employee_in_my_company(employee_id)
    AND (SELECT public.has_permission('employees', 'edit'))
    AND (SELECT public.has_permission('employees', 'delete'))
  );

COMMIT;
