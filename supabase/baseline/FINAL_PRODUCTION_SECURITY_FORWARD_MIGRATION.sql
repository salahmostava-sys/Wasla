-- ==================================================
-- FINAL PRODUCTION SECURITY FORWARD MIGRATION (CANDIDATE ONLY)
-- DO NOT place in supabase/migrations/ until human review approves.
-- DO NOT apply to Production from this file.
--
-- Category C approved changes only (11 objects):
--   telegram_notification_logs privileges
--   locked_months, maintenance_logs, vehicle_mileage_daily,
--   salary_scheme_tiers, pricing_rules, salary_tiers,
--   scheme_month_snapshots, employee_roles,
--   maintenance_invoices, maintenance_invoice_items
-- ==================================================

BEGIN;

-- --------------------------------------------------------------------------
-- CHANGE 1 — telegram_notification_logs (privileges)
-- Target: anon/authenticated no direct access; service_role SELECT/INSERT/UPDATE
-- --------------------------------------------------------------------------

REVOKE ALL ON TABLE public.telegram_notification_logs
  FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE
  ON TABLE public.telegram_notification_logs
  TO service_role;

-- --------------------------------------------------------------------------
-- CHANGE 2 — locked_months (SELECT only)
-- Target: active AND (admin OR finance)
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.locked_months;

CREATE POLICY "unified_select_policy"
  ON public.locked_months
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'finance'::public.app_role)
    )
  );

-- --------------------------------------------------------------------------
-- CHANGE 3 — maintenance_logs (SELECT only)
-- Drop obsolete legacy policies; replace unified SELECT
-- Target: active AND (admin OR operations)
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "Active users can view maintenance_logs" ON public.maintenance_logs;
DROP POLICY IF EXISTS "Operations/admin can manage maintenance_logs" ON public.maintenance_logs;

DROP POLICY IF EXISTS "unified_select_policy" ON public.maintenance_logs;

CREATE POLICY "unified_select_policy"
  ON public.maintenance_logs
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'operations'::public.app_role)
    )
  );

-- --------------------------------------------------------------------------
-- CHANGE 4 — vehicle_mileage_daily (SELECT only)
-- Target: active AND (admin OR operations OR finance OR hr)
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.vehicle_mileage_daily;

CREATE POLICY "unified_select_policy"
  ON public.vehicle_mileage_daily
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'operations'::public.app_role)
      OR has_role(auth.uid(), 'finance'::public.app_role)
      OR has_role(auth.uid(), 'hr'::public.app_role)
    )
  );

-- --------------------------------------------------------------------------
-- CHANGE 5 — salary_scheme_tiers (SELECT only)
-- Target: active AND (admin OR finance OR hr)
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.salary_scheme_tiers;

CREATE POLICY "unified_select_policy"
  ON public.salary_scheme_tiers
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'finance'::public.app_role)
      OR has_role(auth.uid(), 'hr'::public.app_role)
    )
  );

-- --------------------------------------------------------------------------
-- CHANGE 6 — pricing_rules (SELECT only)
-- Target: active AND (admin OR finance OR hr)
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.pricing_rules;

CREATE POLICY "unified_select_policy"
  ON public.pricing_rules
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'finance'::public.app_role)
      OR has_role(auth.uid(), 'hr'::public.app_role)
    )
  );

-- --------------------------------------------------------------------------
-- CHANGE 7 — salary_tiers (SELECT only)
-- Target: active AND (admin OR finance)
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.salary_tiers;

CREATE POLICY "unified_select_policy"
  ON public.salary_tiers
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'finance'::public.app_role)
    )
  );

-- --------------------------------------------------------------------------
-- CHANGE 8 — scheme_month_snapshots (SELECT only)
-- Target: active AND (admin OR finance)
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.scheme_month_snapshots;

CREATE POLICY "unified_select_policy"
  ON public.scheme_month_snapshots
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'finance'::public.app_role)
    )
  );

-- --------------------------------------------------------------------------
-- CHANGE 9 — employee_roles (SELECT only)
-- Target: active AND (admin OR hr)
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.employee_roles;

CREATE POLICY "unified_select_policy"
  ON public.employee_roles
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'hr'::public.app_role)
    )
  );

-- --------------------------------------------------------------------------
-- CHANGE 10 — maintenance_invoices (SELECT only)
-- Target: active AND (admin OR operations OR finance OR viewer)
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "Active users can view maintenance_invoices" ON public.maintenance_invoices;

CREATE POLICY "Active users can view maintenance_invoices"
  ON public.maintenance_invoices
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'operations'::public.app_role)
      OR has_role(auth.uid(), 'finance'::public.app_role)
      OR has_role(auth.uid(), 'viewer'::public.app_role)
    )
  );

-- --------------------------------------------------------------------------
-- CHANGE 11 — maintenance_invoice_items (SELECT only)
-- Target: same as maintenance_invoices
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "Active users can view maintenance invoice items" ON public.maintenance_invoice_items;

CREATE POLICY "Active users can view maintenance invoice items"
  ON public.maintenance_invoice_items
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'operations'::public.app_role)
      OR has_role(auth.uid(), 'finance'::public.app_role)
      OR has_role(auth.uid(), 'viewer'::public.app_role)
    )
  );

COMMIT;
