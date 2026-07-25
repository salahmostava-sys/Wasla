BEGIN;

-- Restrict monthly app activation writes to users who manage applications.
DROP POLICY IF EXISTS "Authenticated users can manage app activations"
  ON public.app_monthly_activations;

CREATE POLICY "Authorized users can read app activations"
  ON public.app_monthly_activations
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND (
      public.has_permission('apps', 'view')
      OR public.has_permission('salary_schemes', 'view')
    )
  );

CREATE POLICY "App managers can insert app activations"
  ON public.app_monthly_activations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND public.has_permission('apps', 'write')
  );

CREATE POLICY "App managers can update app activations"
  ON public.app_monthly_activations
  FOR UPDATE
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.has_permission('apps', 'write')
  )
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND public.has_permission('apps', 'write')
  );

CREATE POLICY "App managers can delete app activations"
  ON public.app_monthly_activations
  FOR DELETE
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.has_permission('apps', 'delete')
  );

-- Telegram settings include the bot token. Read access is limited to users
-- who can send notifications or manage the integration; only settings
-- managers may change the configuration.
DROP POLICY IF EXISTS "Allow authenticated users to read telegram_settings"
  ON public.telegram_settings;
DROP POLICY IF EXISTS "Allow authenticated users to update telegram_settings"
  ON public.telegram_settings;

CREATE POLICY "Notification users can read telegram settings"
  ON public.telegram_settings
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND (
      public.has_permission('orders', 'write')
      OR public.has_permission('employees', 'write')
      OR public.has_permission('settings', 'view')
    )
  );

CREATE POLICY "Settings managers can insert telegram settings"
  ON public.telegram_settings
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND public.has_permission('settings', 'write')
  );

CREATE POLICY "Settings managers can update telegram settings"
  ON public.telegram_settings
  FOR UPDATE
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.has_permission('settings', 'write')
  )
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND public.has_permission('settings', 'write')
  );

CREATE POLICY "Settings managers can delete telegram settings"
  ON public.telegram_settings
  FOR DELETE
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.has_permission('settings', 'delete')
  );

DROP POLICY IF EXISTS "Allow authenticated users to read telegram_notification_logs"
  ON public.telegram_notification_logs;
DROP POLICY IF EXISTS "Allow authenticated users to insert telegram_notification_logs"
  ON public.telegram_notification_logs;

CREATE POLICY "Settings viewers can read telegram notification logs"
  ON public.telegram_notification_logs
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.has_permission('settings', 'view')
  );

CREATE POLICY "Notification users can insert telegram notification logs"
  ON public.telegram_notification_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND employee_id IS NOT NULL
    AND public.employee_in_my_company(employee_id)
    AND (
      public.has_permission('orders', 'write')
      OR public.has_permission('employees', 'write')
    )
  );

-- A later financial-hardening migration recreated this helper as an exposed
-- SECURITY DEFINER function. Keep the privileged implementation in private
-- and restore an invoker-only public compatibility wrapper.
CREATE OR REPLACE FUNCTION public.employee_in_my_company(_employee_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT private.employee_in_my_company(_employee_id);
$$;

REVOKE ALL ON FUNCTION public.employee_in_my_company(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.employee_in_my_company(uuid)
  TO authenticated, service_role;

-- Branding must bypass trade_registers RLS to expose only its restricted
-- projection. Move that implementation out of the exposed API schema and
-- leave a SECURITY INVOKER wrapper in public.
ALTER FUNCTION public.get_company_branding()
  SET SCHEMA private;

REVOKE ALL ON FUNCTION private.get_company_branding()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_company_branding()
  TO authenticated, service_role;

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

REVOKE ALL ON FUNCTION public.get_company_branding()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_company_branding()
  TO authenticated, service_role;

-- The dashboard optimization migration also recreated an exposed definer.
-- Preserve its latest implementation under a private name and expose only
-- an invoker wrapper.
ALTER FUNCTION public.performance_dashboard_rpc(text, date)
  RENAME TO performance_dashboard_rpc_linter_impl;
ALTER FUNCTION public.performance_dashboard_rpc_linter_impl(text, date)
  SET SCHEMA private;

REVOKE ALL ON FUNCTION private.performance_dashboard_rpc_linter_impl(text, date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.performance_dashboard_rpc_linter_impl(text, date)
  TO authenticated, service_role;

CREATE FUNCTION public.performance_dashboard_rpc(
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

REVOKE ALL ON FUNCTION public.performance_dashboard_rpc(text, date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.performance_dashboard_rpc(text, date)
  TO authenticated, service_role;

COMMIT;
