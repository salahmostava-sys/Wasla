-- Close the highest-impact RLS gaps found in the system audit.

CREATE OR REPLACE FUNCTION public.employee_in_my_company(_employee_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.employees WHERE id = _employee_id
  );
$$;

REVOKE ALL ON FUNCTION public.employee_in_my_company(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.employee_in_my_company(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "unified_select_policy" ON public.trade_registers;
CREATE POLICY "unified_select_policy"
  ON public.trade_registers FOR SELECT
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND (
      public.has_permission('settings', 'view')
      OR public.has_permission('salaries', 'view')
    )
  );

-- Reports only need public establishment identity. Keep bank details behind
-- the trade_registers policy while allowing active users to brand documents.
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
  WHERE public.is_active_user(auth.uid())
  ORDER BY trade_register.created_at
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_company_branding()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_company_branding()
  TO authenticated, service_role;

DROP POLICY IF EXISTS "unified_delete_policy" ON public.daily_shifts;
CREATE POLICY "unified_delete_policy"
  ON public.daily_shifts FOR DELETE
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.employee_in_my_company(employee_id)
    AND public.has_permission('orders', 'write')
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.daily_shifts;
CREATE POLICY "unified_insert_policy"
  ON public.daily_shifts FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND public.employee_in_my_company(employee_id)
    AND public.has_permission('orders', 'write')
  );

DROP POLICY IF EXISTS "unified_select_policy" ON public.daily_shifts;
CREATE POLICY "unified_select_policy"
  ON public.daily_shifts FOR SELECT
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.employee_in_my_company(employee_id)
    AND public.has_permission('orders', 'view')
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.daily_shifts;
CREATE POLICY "unified_update_policy"
  ON public.daily_shifts FOR UPDATE
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.employee_in_my_company(employee_id)
    AND public.has_permission('orders', 'write')
  )
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND public.employee_in_my_company(employee_id)
    AND public.has_permission('orders', 'write')
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.app_hybrid_rules;
CREATE POLICY "unified_delete_policy"
  ON public.app_hybrid_rules FOR DELETE
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND (
      public.has_permission('apps', 'write')
      OR public.has_permission('salary_schemes', 'write')
    )
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.app_hybrid_rules;
CREATE POLICY "unified_insert_policy"
  ON public.app_hybrid_rules FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND (
      public.has_permission('apps', 'write')
      OR public.has_permission('salary_schemes', 'write')
    )
  );

DROP POLICY IF EXISTS "unified_select_policy" ON public.app_hybrid_rules;
CREATE POLICY "unified_select_policy"
  ON public.app_hybrid_rules FOR SELECT
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND (
      public.has_permission('apps', 'view')
      OR public.has_permission('salaries', 'view')
    )
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.app_hybrid_rules;
CREATE POLICY "unified_update_policy"
  ON public.app_hybrid_rules FOR UPDATE
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND (
      public.has_permission('apps', 'write')
      OR public.has_permission('salary_schemes', 'write')
    )
  )
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND (
      public.has_permission('apps', 'write')
      OR public.has_permission('salary_schemes', 'write')
    )
  );
