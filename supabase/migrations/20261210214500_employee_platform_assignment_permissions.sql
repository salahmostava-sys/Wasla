CREATE POLICY "employee_page_read_assignments" ON public.employee_apps FOR SELECT TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND private.employee_in_my_company(employee_id)
    AND public.has_permission('employees', 'view')
  );

CREATE POLICY "employee_page_add_assignments" ON public.employee_apps FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND private.employee_in_my_company(employee_id)
    AND public.has_permission('employees', 'edit')
  );

CREATE POLICY "employee_page_remove_assignments" ON public.employee_apps FOR DELETE TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND private.employee_in_my_company(employee_id)
    AND public.has_permission('employees', 'edit')
    AND public.has_permission('employees', 'delete')
  );

CREATE FUNCTION public.save_employee_platform_assignments(p_employee_id uuid, p_app_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF p_employee_id IS NULL OR p_app_ids IS NULL OR array_position(p_app_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Employee and valid platform IDs are required' USING ERRCODE = '22023';
  END IF;

  IF NOT COALESCE(public.is_active_user(auth.uid()), false)
    OR NOT COALESCE(private.employee_in_my_company(p_employee_id), false)
    OR NOT COALESCE(public.has_permission('employees', 'view'), false)
    OR NOT COALESCE(public.has_permission('employees', 'edit'), false)
  THEN
    RAISE EXCEPTION 'Employee edit permission is required' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('employee-platform-assignments:' || p_employee_id::text, 0));

  IF EXISTS (
    SELECT 1 FROM public.employee_apps
    WHERE employee_id = p_employee_id AND NOT (app_id = ANY(p_app_ids))
  ) THEN
    IF NOT COALESCE(public.has_permission('employees', 'delete'), false) THEN
      RAISE EXCEPTION 'Employee delete permission is required to remove a platform' USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.employee_apps
    WHERE employee_id = p_employee_id AND NOT (app_id = ANY(p_app_ids));
  END IF;

  -- Keep existing assignment status and let the payroll authorization trigger
  -- validate only assignments actually added or removed by this save.
  INSERT INTO public.employee_apps (employee_id, app_id, status)
  SELECT p_employee_id, requested.app_id, 'active'
  FROM (SELECT DISTINCT unnest(p_app_ids) AS app_id) AS requested
  WHERE NOT EXISTS (
    SELECT 1 FROM public.employee_apps AS existing
    WHERE existing.employee_id = p_employee_id AND existing.app_id = requested.app_id
  )
  ON CONFLICT (employee_id, app_id) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.save_employee_platform_assignments(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_employee_platform_assignments(uuid, uuid[]) TO authenticated;
