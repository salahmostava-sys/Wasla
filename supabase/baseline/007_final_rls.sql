-- ==================================================
-- WASLA BASELINE - 007 FINAL RLS POLICIES
-- Row Level Security policies from migration source of truth
-- ==================================================

-- Source: 20260718000000_harden_exposed_security_definer_rpcs.sql.
-- Private helpers are the authoritative policy dependencies. Keeping private
-- first makes the unqualified expressions extracted from the unified-policy
-- migration resolve to the same function identities as the validated target.
SET search_path = private, public, auth, extensions, pg_catalog;

-- Enable RLS on all tables
ALTER TABLE public.account_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_action_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advance_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_hybrid_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_monthly_activations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_status_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.edge_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_apps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_scheme ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_deductions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_performance_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.locked_months ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pl_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rental_violation_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_month_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_scheme_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_schemes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_slip_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheme_month_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spare_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supervisor_employee_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_bot_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_pending_fuel_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_rider_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_violation_acknowledgements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trade_registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.treasury_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.treasury_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.treasury_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_mileage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_mileage_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_rental_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.violation_review_queue ENABLE ROW LEVEL SECURITY;


-- Final active public schema policies (chronological migration replay)
-- Policy count: 258

CREATE POLICY "unified_insert_policy" ON public."account_assignments" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."account_assignments" FOR SELECT
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_update_policy" ON public."account_assignments" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."admin_action_log" FOR INSERT
  WITH CHECK ( (is_internal_user() AND (NOT (user_id IS DISTINCT FROM auth.uid()))) );

CREATE POLICY "unified_select_policy" ON "public"."admin_action_log" FOR SELECT
  USING (
    ((is_internal_user() AND has_permission('audit'::text, 'view'::text)))
  );

CREATE POLICY "unified_delete_policy" ON public."advance_installments" FOR DELETE
  USING ( ((is_active_user(auth.uid()) AND advance_in_my_company(advance_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'delete'::text))) );

CREATE POLICY "unified_insert_policy" ON public."advance_installments" FOR INSERT
  WITH CHECK ( ((is_active_user(auth.uid()) AND advance_in_my_company(advance_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) );

CREATE POLICY "unified_select_policy" ON public."advance_installments" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND advance_in_my_company(advance_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR ((is_internal_user() AND has_permission('financials'::text, 'view'::text)) OR (is_active_user(auth.uid()) AND advance_in_my_company(advance_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))))) );

CREATE POLICY "unified_update_policy" ON public."advance_installments" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND advance_in_my_company(advance_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND advance_in_my_company(advance_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) );

CREATE POLICY "unified_delete_policy" ON public."advances" FOR DELETE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'delete'::text))) );

CREATE POLICY "unified_insert_policy" ON public."advances" FOR INSERT
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) );

CREATE POLICY "unified_select_policy" ON public."advances" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR ((is_internal_user() AND has_permission('financials'::text, 'view'::text)) OR (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))))) );

CREATE POLICY "unified_update_policy" ON public."advances" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) );

CREATE POLICY "unified_delete_policy" ON public."alerts" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."alerts" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."alerts" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."alerts" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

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

CREATE POLICY "App managers can delete app activations"
  ON public.app_monthly_activations
  FOR DELETE
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.has_permission('apps', 'delete')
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

CREATE POLICY "unified_delete_policy" ON public."app_targets" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."app_targets" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."app_targets" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."app_targets" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."apps" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."apps" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_select_policy" ON public."apps" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."apps" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) )
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_delete_policy" ON public."attendance" FOR DELETE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_internal_user() AND has_permission('attendance'::text, 'delete'::text))) );

CREATE POLICY "unified_insert_policy" ON public."attendance" FOR INSERT
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_internal_user() AND has_permission('attendance'::text, 'write'::text))) );

CREATE POLICY "unified_select_policy" ON public."attendance" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('attendance'::text, 'view'::text))) );

CREATE POLICY "unified_update_policy" ON public."attendance" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_internal_user() AND has_permission('attendance'::text, 'write'::text))) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_internal_user() AND has_permission('attendance'::text, 'write'::text))) );

CREATE POLICY "unified_delete_policy" ON public."attendance_status_configs" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."attendance_status_configs" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_select_policy" ON public."attendance_status_configs" FOR SELECT
  USING ( is_active_user(auth.uid()) );

CREATE POLICY "unified_update_policy" ON public."attendance_status_configs" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) )
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."audit_log" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (auth.uid() = user_id)) );

CREATE POLICY "unified_select_policy" ON public."audit_log" FOR SELECT
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_delete_policy" ON "public"."commercial_records" FOR DELETE
  USING (
    ((is_internal_user() AND has_permission('employees'::text, 'write'::text)))
  );

CREATE POLICY "unified_insert_policy" ON "public"."commercial_records" FOR INSERT
  WITH CHECK (
    ((is_internal_user() AND has_permission('employees'::text, 'write'::text)))
  );

CREATE POLICY "unified_select_policy" ON "public"."commercial_records" FOR SELECT
  USING (
    ((is_internal_user() AND has_permission('employees'::text, 'view'::text)))
  );

CREATE POLICY "unified_update_policy" ON "public"."commercial_records" FOR UPDATE
  USING (
    ((is_internal_user() AND has_permission('employees'::text, 'write'::text)))
  )
  WITH CHECK (
    ((is_internal_user() AND has_permission('employees'::text, 'write'::text)))
  );

CREATE POLICY "unified_delete_policy" ON public."daily_orders" FOR DELETE
  USING (
    ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) 
    OR 
    (is_internal_user() AND (has_permission('work_orders'::text, 'delete'::text) OR has_permission('work_orders'::text, 'write'::text))))
  );

CREATE POLICY "unified_insert_policy" ON public."daily_orders" FOR INSERT
  WITH CHECK (
    ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) 
    OR 
    (is_internal_user() AND has_permission('work_orders'::text, 'write'::text)))
  );

CREATE POLICY "unified_select_policy" ON public."daily_orders" FOR SELECT
  USING (
    ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) 
    OR 
    ((is_internal_user() AND has_permission('work_orders'::text, 'view'::text)) OR (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))))
  );

CREATE POLICY "unified_update_policy" ON public."daily_orders" FOR UPDATE
  USING (
    ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) 
    OR 
    (is_internal_user() AND has_permission('work_orders'::text, 'write'::text)))
  )
  WITH CHECK (
    ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) 
    OR 
    (is_internal_user() AND has_permission('work_orders'::text, 'write'::text)))
  );

CREATE POLICY "unified_delete_policy"
  ON public.daily_shifts FOR DELETE
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.employee_in_my_company(employee_id)
    AND public.has_permission('orders', 'write')
  );

CREATE POLICY "unified_insert_policy"
  ON public.daily_shifts FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND public.employee_in_my_company(employee_id)
    AND public.has_permission('orders', 'write')
  );

CREATE POLICY "unified_select_policy"
  ON public.daily_shifts FOR SELECT
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.employee_in_my_company(employee_id)
    AND public.has_permission('orders', 'view')
  );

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

CREATE POLICY "unified_delete_policy" ON public."departments" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."departments" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."departments" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."departments" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public.edge_rate_limits FOR DELETE
  USING (
    is_active_user(auth.uid()) AND
    has_role(auth.uid(), 'admin'::public.app_role)
  );

CREATE POLICY "unified_insert_policy" ON public.edge_rate_limits FOR INSERT
  WITH CHECK (
    is_active_user(auth.uid()) AND
    has_role(auth.uid(), 'admin'::public.app_role)
  );

CREATE POLICY "unified_select_policy" ON public.edge_rate_limits FOR SELECT
  USING (
    is_active_user(auth.uid()) AND
    has_role(auth.uid(), 'admin'::public.app_role)
  );

CREATE POLICY "unified_update_policy" ON public.edge_rate_limits FOR UPDATE
  USING (
    is_active_user(auth.uid()) AND
    has_role(auth.uid(), 'admin'::public.app_role)
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND
    has_role(auth.uid(), 'admin'::public.app_role)
  );

CREATE POLICY "unified_delete_policy" ON public.employee_apps FOR DELETE
USING (
  is_active_user(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'hr'::app_role)
    OR has_role(auth.uid(), 'operations'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key IN ('employees', 'apps', 'employee_apps')
        AND up.can_edit = true
    )
  )
);

CREATE POLICY "unified_insert_policy" ON public.employee_apps FOR INSERT
WITH CHECK (
  is_active_user(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'hr'::app_role)
    OR has_role(auth.uid(), 'operations'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key IN ('employees', 'apps', 'employee_apps')
        AND up.can_edit = true
    )
  )
);

CREATE POLICY "unified_select_policy" ON public."employee_apps" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role)))) );

CREATE POLICY "unified_update_policy" ON public.employee_apps FOR UPDATE
USING (
  is_active_user(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'hr'::app_role)
    OR has_role(auth.uid(), 'operations'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key IN ('employees', 'apps', 'employee_apps')
        AND up.can_edit = true
    )
  )
)
WITH CHECK (
  is_active_user(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'hr'::app_role)
    OR has_role(auth.uid(), 'operations'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key IN ('employees', 'apps', 'employee_apps')
        AND up.can_edit = true
    )
  )
);

CREATE POLICY "unified_delete_policy" ON public."employee_roles" FOR DELETE
  USING ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."employee_roles" FOR INSERT
  WITH CHECK ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role)) );

CREATE POLICY "unified_select_policy" ON public."employee_roles" FOR SELECT
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR has_role(auth.uid(), 'hr'::app_role)
    )
  );

CREATE POLICY "unified_update_policy" ON public."employee_roles" FOR UPDATE
  USING ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role)) )
  WITH CHECK ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role)) );

CREATE POLICY "unified_delete_policy" ON public."employee_scheme" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."employee_scheme" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."employee_scheme" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))) );

CREATE POLICY "unified_update_policy" ON public."employee_scheme" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."employee_targets" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."employee_targets" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."employee_targets" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."employee_targets" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public.employee_tiers FOR DELETE
USING (
  is_active_user(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'hr'::app_role)
    OR has_role(auth.uid(), 'operations'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key = 'employee_tiers'
        AND up.can_delete = true
    )
  )
);

CREATE POLICY "unified_insert_policy" ON public.employee_tiers FOR INSERT
WITH CHECK (
  is_active_user(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'hr'::app_role)
    OR has_role(auth.uid(), 'operations'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key = 'employee_tiers'
        AND up.can_edit = true
    )
  )
);

CREATE POLICY "unified_select_policy" ON public."employee_tiers"
  FOR SELECT
  USING (
    is_active_user(auth.uid())
    AND (
      -- default: admin or hr roles can always read
      has_role(auth.uid(), 'admin'::app_role)
      OR has_role(auth.uid(), 'hr'::app_role)
      -- custom override: user has explicit can_view permission for this page
      OR EXISTS (
        SELECT 1
        FROM public.user_permissions up
        WHERE up.user_id       = auth.uid()
          AND up.permission_key = 'employee_tiers'
          AND up.can_view       = true
      )
    )
  );

CREATE POLICY "unified_update_policy" ON public.employee_tiers FOR UPDATE
USING (
  is_active_user(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'hr'::app_role)
    OR has_role(auth.uid(), 'operations'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key = 'employee_tiers'
        AND up.can_edit = true
    )
  )
)
WITH CHECK (
  is_active_user(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'hr'::app_role)
    OR has_role(auth.uid(), 'operations'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key = 'employee_tiers'
        AND up.can_edit = true
    )
  )
);

CREATE POLICY "wallet_delete_policy" ON public.employee_wallet_transactions FOR DELETE
  USING (
    is_active_user(auth.uid()) AND
    (has_role(auth.uid(), 'admin'::public.app_role) OR
     has_role(auth.uid(), 'finance'::public.app_role))
  );

CREATE POLICY "wallet_insert_policy" ON public.employee_wallet_transactions FOR INSERT
  WITH CHECK (
    is_active_user(auth.uid()) AND
    (has_role(auth.uid(), 'admin'::public.app_role) OR
     has_role(auth.uid(), 'finance'::public.app_role))
  );

CREATE POLICY "wallet_select_policy" ON public.employee_wallet_transactions FOR SELECT
  USING (
    is_active_user(auth.uid()) AND
    (has_role(auth.uid(), 'admin'::public.app_role) OR
     has_role(auth.uid(), 'finance'::public.app_role))
  );

CREATE POLICY "wallet_update_policy" ON public.employee_wallet_transactions FOR UPDATE
  USING (
    is_active_user(auth.uid()) AND
    (has_role(auth.uid(), 'admin'::public.app_role) OR
     has_role(auth.uid(), 'finance'::public.app_role))
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND
    (has_role(auth.uid(), 'admin'::public.app_role) OR
     has_role(auth.uid(), 'finance'::public.app_role))
  );

CREATE POLICY "unified_delete_policy" ON public.employees FOR DELETE
USING (
  is_active_user(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'hr'::app_role)
    OR has_role(auth.uid(), 'operations'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key = 'employees'
        AND up.can_delete = true
    )
  )
);

CREATE POLICY "unified_insert_policy" ON public.employees FOR INSERT
WITH CHECK (
  is_active_user(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'hr'::app_role)
    OR has_role(auth.uid(), 'operations'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key = 'employees'
        AND up.can_edit = true
    )
  )
);

CREATE POLICY "unified_select_policy" ON "public"."employees" FOR SELECT
  USING (
    ((is_internal_user() AND (has_permission('employees'::text, 'view'::text) OR has_permission('attendance'::text, 'view'::text))))
  );

CREATE POLICY "unified_update_policy" ON public.employees FOR UPDATE
USING (
  is_active_user(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'hr'::app_role)
    OR has_role(auth.uid(), 'operations'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key = 'employees'
        AND up.can_edit = true
    )
  )
)
WITH CHECK (
  is_active_user(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'hr'::app_role)
    OR has_role(auth.uid(), 'operations'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid()
        AND up.permission_key = 'employees'
        AND up.can_edit = true
    )
  )
);

CREATE POLICY "unified_delete_policy" ON public."external_deductions" FOR DELETE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'delete'::text))) );

CREATE POLICY "unified_insert_policy" ON public."external_deductions" FOR INSERT
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) );

CREATE POLICY "unified_select_policy" ON public."external_deductions" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'view'::text)))) );

CREATE POLICY "unified_update_policy" ON public."external_deductions" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) );

CREATE POLICY "finance_transactions_delete" ON public.finance_transactions FOR DELETE
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "finance_transactions_insert" ON public.finance_transactions FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "finance_transactions_select" ON public.finance_transactions FOR SELECT
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "finance_transactions_update" ON public.finance_transactions FOR UPDATE
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)))
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY leave_ledger_insert ON public.leave_ledger
  FOR INSERT WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY leave_ledger_select ON public.leave_ledger
  FOR SELECT USING (public.has_permission('leaves', 'view'));

CREATE POLICY leave_policies_select ON public.leave_policies
  FOR SELECT USING (public.has_permission('leaves', 'view'));

CREATE POLICY leave_policies_write ON public.leave_policies
  FOR ALL USING (public.has_permission('leaves', 'write'))
  WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY leave_requests_delete ON public.leave_requests
  FOR DELETE USING (public.has_permission('leaves', 'delete'));

CREATE POLICY leave_requests_insert ON public.leave_requests
  FOR INSERT WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY leave_requests_select ON public.leave_requests
  FOR SELECT USING (public.has_permission('leaves', 'view'));

CREATE POLICY leave_requests_update ON public.leave_requests
  FOR UPDATE USING (public.has_permission('leaves', 'write'))
  WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY leave_types_select ON public.leave_types
  FOR SELECT USING (public.has_permission('leaves', 'view'));

CREATE POLICY leave_types_write ON public.leave_types
  FOR ALL USING (public.has_permission('leaves', 'write'))
  WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY "unified_delete_policy" ON public."locked_months" FOR DELETE
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))) );

CREATE POLICY "unified_insert_policy" ON public."locked_months" FOR INSERT
  WITH CHECK ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))) );

CREATE POLICY "unified_select_policy" ON public."locked_months" FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'finance'::public.app_role)
    )
  );

CREATE POLICY "unified_update_policy" ON public."locked_months" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))) );

create policy "Active users can view maintenance invoice items"
  on public.maintenance_invoice_items for select to authenticated
  using (
    is_active_user(auth.uid())
    and (
      has_role(auth.uid(), 'admin'::app_role)
      or has_role(auth.uid(), 'operations'::app_role)
      or has_role(auth.uid(), 'finance'::app_role)
      or has_role(auth.uid(), 'viewer'::app_role)
    )
  );

create policy "Admin operations can create maintenance invoice items"
  on public.maintenance_invoice_items for insert to authenticated
  with check (
    is_active_user((select auth.uid()))
    and (has_role((select auth.uid()), 'admin') or has_role((select auth.uid()), 'operations'))
  );

CREATE POLICY "Active users can view maintenance_invoices"
  ON public.maintenance_invoices FOR SELECT TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR has_role(auth.uid(), 'operations'::app_role)
      OR has_role(auth.uid(), 'finance'::app_role)
      OR has_role(auth.uid(), 'viewer'::app_role)
    )
  );

CREATE POLICY "Admin/operations can manage maintenance_invoices"
  ON public.maintenance_invoices FOR ALL TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'operations'))
  )
  WITH CHECK (
    is_active_user(auth.uid())
    AND (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'operations'))
  );

CREATE POLICY "unified_delete_policy" ON public."maintenance_logs" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."maintenance_logs" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."maintenance_logs" FOR SELECT
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR has_role(auth.uid(), 'operations'::app_role)
    )
  );

CREATE POLICY "unified_update_policy" ON public."maintenance_logs" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."maintenance_parts" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."maintenance_parts" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."maintenance_parts" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."maintenance_parts" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."order_import_batches" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."order_import_batches" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."order_import_batches" FOR SELECT
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_update_policy" ON public."order_import_batches" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON "public"."pl_records" FOR DELETE
  USING (
    ((is_internal_user() AND has_permission('financials'::text, 'delete'::text)))
  );

CREATE POLICY "unified_insert_policy" ON "public"."pl_records" FOR INSERT
  WITH CHECK (
    ((is_internal_user() AND has_permission('financials'::text, 'write'::text)))
  );

CREATE POLICY "unified_select_policy" ON "public"."pl_records" FOR SELECT
  USING (
    ((is_internal_user() AND has_permission('financials'::text, 'view'::text)))
  );

CREATE POLICY "unified_update_policy" ON "public"."pl_records" FOR UPDATE
  USING (
    ((is_internal_user() AND has_permission('financials'::text, 'write'::text)))
  )
  WITH CHECK (
    ((is_internal_user() AND has_permission('financials'::text, 'write'::text)))
  );

CREATE POLICY "unified_delete_policy" ON public."platform_accounts" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."platform_accounts" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."platform_accounts" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))) );

CREATE POLICY "unified_update_policy" ON public."platform_accounts" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."positions" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."positions" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."positions" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."positions" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."pricing_rules" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."pricing_rules" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."pricing_rules" FOR SELECT
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR has_role(auth.uid(), 'finance'::app_role)
      OR has_role(auth.uid(), 'hr'::app_role)
    )
  );

CREATE POLICY "unified_update_policy" ON public."pricing_rules" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."profiles" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."profiles" FOR INSERT
  WITH CHECK ( has_role(auth.uid(), 'admin'::app_role) );

CREATE POLICY "unified_select_policy"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  auth.uid() = id
  OR (
    public.is_active_user(auth.uid())
    AND public.has_settings_management_access()
  )
);

CREATE POLICY "unified_update_policy" ON public."profiles" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (auth.uid() = id)) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (auth.uid() = id)) );

CREATE POLICY public_holidays_select ON public.public_holidays
  FOR SELECT USING (public.has_permission('leaves', 'view'));

CREATE POLICY public_holidays_write ON public.public_holidays
  FOR ALL USING (public.has_permission('leaves', 'write'))
  WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY rental_violation_charges_delete ON public.rental_violation_charges
  FOR DELETE TO authenticated
  USING (
    public.is_internal_user()
    AND (
      public.has_permission('violation_resolver', 'delete')
      OR public.has_permission('violation_resolver', 'write')
    )
  );

CREATE POLICY rental_violation_charges_insert ON public.rental_violation_charges
  FOR INSERT TO authenticated
  WITH CHECK (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'));

CREATE POLICY rental_violation_charges_select ON public.rental_violation_charges
  FOR SELECT TO authenticated
  USING (public.is_internal_user() AND public.has_permission('violation_resolver', 'view'));

CREATE POLICY rental_violation_charges_update ON public.rental_violation_charges
  FOR UPDATE TO authenticated
  USING (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'))
  WITH CHECK (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'));

CREATE POLICY "unified_delete_policy" ON "public"."roles" FOR DELETE
  USING (
    ((is_internal_user() AND has_permission('roles'::text, 'delete'::text)))
  );

CREATE POLICY "unified_insert_policy" ON "public"."roles" FOR INSERT
  WITH CHECK (
    ((is_internal_user() AND has_permission('roles'::text, 'write'::text)))
  );

CREATE POLICY "unified_select_policy" ON "public"."roles" FOR SELECT
  USING (
    ((is_internal_user() AND has_permission('roles'::text, 'view'::text)))
  );

CREATE POLICY "unified_update_policy" ON "public"."roles" FOR UPDATE
  USING (
    ((is_internal_user() AND has_permission('roles'::text, 'write'::text)))
  )
  WITH CHECK (
    ((is_internal_user() AND has_permission('roles'::text, 'write'::text)))
  );

CREATE POLICY "unified_delete_policy" ON public."salary_drafts" FOR DELETE
  USING ( (auth.uid() = user_id) );

CREATE POLICY "unified_insert_policy" ON public."salary_drafts" FOR INSERT
  WITH CHECK ( (auth.uid() = user_id) );

CREATE POLICY "unified_select_policy" ON public."salary_drafts" FOR SELECT
  USING ( (auth.uid() = user_id) );

CREATE POLICY "unified_update_policy" ON public."salary_drafts" FOR UPDATE
  USING ( (auth.uid() = user_id) )
  WITH CHECK ( (auth.uid() = user_id) );

CREATE POLICY "unified_delete_policy" ON public."salary_month_snapshots" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."salary_month_snapshots" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."salary_month_snapshots" FOR SELECT
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_update_policy" ON public."salary_month_snapshots" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."salary_records" FOR DELETE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('salary'::text, 'delete'::text))) );

CREATE POLICY "unified_insert_policy" ON public."salary_records" FOR INSERT
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('salary'::text, 'write'::text))) );

CREATE POLICY "unified_select_policy" ON public."salary_records" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR ((is_internal_user() AND has_permission('salary'::text, 'view'::text)) OR (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))))) );

CREATE POLICY "unified_update_policy" ON public."salary_records" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('salary'::text, 'write'::text))) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('salary'::text, 'write'::text))) );

CREATE POLICY "unified_delete_policy" ON public."salary_scheme_tiers" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."salary_scheme_tiers" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."salary_scheme_tiers" FOR SELECT
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR has_role(auth.uid(), 'finance'::app_role)
      OR has_role(auth.uid(), 'hr'::app_role)
    )
  );

CREATE POLICY "unified_update_policy" ON public."salary_scheme_tiers" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."salary_schemes" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."salary_schemes" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."salary_schemes" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."salary_schemes" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public.salary_slip_templates FOR DELETE
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin'::public.app_role) OR
      has_role(auth.uid(), 'operations'::public.app_role)
    )
  );

CREATE POLICY "unified_insert_policy" ON public.salary_slip_templates FOR INSERT
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin'::public.app_role) OR
      has_role(auth.uid(), 'operations'::public.app_role)
    )
  );

CREATE POLICY "unified_select_policy" ON public.salary_slip_templates FOR SELECT
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin'::public.app_role) OR
      has_role(auth.uid(), 'finance'::public.app_role) OR
      has_role(auth.uid(), 'operations'::public.app_role)
    )
  );

CREATE POLICY "unified_update_policy" ON public.salary_slip_templates FOR UPDATE
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin'::public.app_role) OR
      has_role(auth.uid(), 'operations'::public.app_role)
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin'::public.app_role) OR
      has_role(auth.uid(), 'operations'::public.app_role)
    )
  );

CREATE POLICY "unified_delete_policy" ON public."salary_tiers" FOR DELETE
  USING ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."salary_tiers" FOR INSERT
  WITH CHECK ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)) );

CREATE POLICY "unified_select_policy" ON public."salary_tiers" FOR SELECT
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR has_role(auth.uid(), 'finance'::app_role)
    )
  );

CREATE POLICY "unified_update_policy" ON public."salary_tiers" FOR UPDATE
  USING ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)) )
  WITH CHECK ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)) );

CREATE POLICY "unified_delete_policy" ON public."scheme_month_snapshots" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."scheme_month_snapshots" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."scheme_month_snapshots" FOR SELECT
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR has_role(auth.uid(), 'finance'::app_role)
    )
  );

CREATE POLICY "unified_update_policy" ON public."scheme_month_snapshots" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."spare_parts" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."spare_parts" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."spare_parts" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."spare_parts" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."supervisor_employee_assignments" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."supervisor_employee_assignments" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."supervisor_employee_assignments" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."supervisor_employee_assignments" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."supervisor_targets" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."supervisor_targets" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."supervisor_targets" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."supervisor_targets" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."system_settings" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_select_policy" ON "public"."system_settings" FOR SELECT
  USING (
    (true)
  );

CREATE POLICY "unified_update_policy" ON public."system_settings" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) )
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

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

CREATE POLICY "Settings viewers can read telegram notification logs"
  ON public.telegram_notification_logs
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND public.has_permission('settings', 'view')
  );

CREATE POLICY "unified_delete_policy" ON public."trade_registers" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."trade_registers" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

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

CREATE POLICY "unified_update_policy" ON public."trade_registers" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) )
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "treasury_accounts_delete" ON public.treasury_accounts FOR DELETE
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_accounts_insert" ON public.treasury_accounts FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_accounts_select" ON public.treasury_accounts FOR SELECT
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_accounts_update" ON public.treasury_accounts FOR UPDATE
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)))
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_categories_delete" ON public.treasury_categories FOR DELETE
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_categories_insert" ON public.treasury_categories FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_categories_select" ON public.treasury_categories FOR SELECT
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_categories_update" ON public.treasury_categories FOR UPDATE
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)))
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_transactions_delete" ON public.treasury_transactions FOR DELETE
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_transactions_insert" ON public.treasury_transactions FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_transactions_select" ON public.treasury_transactions FOR SELECT
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_transactions_update" ON public.treasury_transactions FOR UPDATE
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)))
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "unified_delete_policy" ON public."user_permissions" FOR DELETE
  USING ( is_active_user(auth.uid()) AND public.has_settings_management_access() );

CREATE POLICY "unified_insert_policy" ON public."user_permissions" FOR INSERT
  WITH CHECK (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR (public.has_settings_management_access() AND user_id <> auth.uid())
    )
  );

CREATE POLICY "unified_select_policy" ON public."user_permissions" FOR SELECT
  USING ( (auth.uid() = user_id) OR public.has_settings_management_access() );

CREATE POLICY "unified_update_policy" ON public."user_permissions" FOR UPDATE
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR (public.has_settings_management_access() AND user_id <> auth.uid())
    )
  )
  WITH CHECK (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR (public.has_settings_management_access() AND user_id <> auth.uid())
    )
  );

CREATE POLICY "unified_delete_policy" ON "public"."user_roles" FOR DELETE
  USING (
    ((is_internal_user() AND has_permission('roles'::text, 'delete'::text)))
  );

CREATE POLICY "unified_insert_policy" ON public."user_roles" FOR INSERT
  WITH CHECK (
    has_role(auth.uid(), 'admin'::app_role)
    OR (
      public.has_settings_management_access()
      AND role <> 'admin'::app_role
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = user_roles.user_id AND ur.role = 'admin'::app_role
      )
    )
  );

CREATE POLICY "unified_select_policy" ON public."user_roles" FOR SELECT
  USING ( (auth.uid() = user_id) OR public.has_settings_management_access() );

CREATE POLICY "unified_update_policy" ON public."user_roles" FOR UPDATE
  USING (
    has_role(auth.uid(), 'admin'::app_role)
    OR (public.has_settings_management_access() AND role <> 'admin'::app_role)
  )
  WITH CHECK (
    has_role(auth.uid(), 'admin'::app_role)
    OR (public.has_settings_management_access() AND role <> 'admin'::app_role)
  );

CREATE POLICY "unified_delete_policy" ON public."vehicle_assignments" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."vehicle_assignments" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."vehicle_assignments" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role)))) );

CREATE POLICY "unified_update_policy" ON public."vehicle_assignments" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

-- Source: 20260716000000_harden_active_users_and_file_access.sql followed by
-- 20260718000000_harden_exposed_security_definer_rpcs.sql, which moves the
-- policy-bound helper OID into private.
CREATE POLICY "Authenticated users can delete vehicle documents"
  ON public.vehicle_documents FOR DELETE
  TO authenticated
  USING (private.has_permission('vehicles', 'delete'));

CREATE POLICY "Authenticated users can insert vehicle documents"
  ON public.vehicle_documents FOR INSERT
  TO authenticated
  WITH CHECK (private.has_permission('vehicles', 'write'));

CREATE POLICY "Authenticated users can update vehicle documents"
  ON public.vehicle_documents FOR UPDATE
  TO authenticated
  USING (private.has_permission('vehicles', 'write'))
  WITH CHECK (private.has_permission('vehicles', 'write'));

CREATE POLICY "Authenticated users can view vehicle documents"
  ON public.vehicle_documents FOR SELECT
  TO authenticated
  USING (private.has_permission('vehicles', 'view'));

CREATE POLICY "unified_delete_policy" ON public."vehicle_mileage" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."vehicle_mileage" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."vehicle_mileage" FOR SELECT
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_update_policy" ON public."vehicle_mileage" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."vehicle_mileage_daily" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."vehicle_mileage_daily" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."vehicle_mileage_daily" FOR SELECT
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR has_role(auth.uid(), 'operations'::app_role)
      OR has_role(auth.uid(), 'finance'::app_role)
      OR has_role(auth.uid(), 'hr'::app_role)
    )
  );

CREATE POLICY "unified_update_policy" ON public."vehicle_mileage_daily" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY vehicle_rental_assignments_select ON public.vehicle_rental_assignments
  FOR SELECT TO authenticated USING (public.is_active_user(auth.uid()));

CREATE POLICY vehicle_rental_assignments_write ON public.vehicle_rental_assignments
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'operations'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'operations'));

CREATE POLICY "unified_delete_policy" ON public."vehicles" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."vehicles" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."vehicles" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role)))) );

CREATE POLICY "unified_update_policy" ON public."vehicles" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY violation_review_queue_delete ON public.violation_review_queue
  FOR DELETE TO authenticated
  USING (
    public.is_internal_user()
    AND (
      public.has_permission('violation_resolver', 'delete')
      OR public.has_permission('violation_resolver', 'write')
    )
  );

CREATE POLICY violation_review_queue_insert ON public.violation_review_queue
  FOR INSERT TO authenticated
  WITH CHECK (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'));

CREATE POLICY violation_review_queue_select ON public.violation_review_queue
  FOR SELECT TO authenticated
  USING (public.is_internal_user() AND public.has_permission('violation_resolver', 'view'));

CREATE POLICY violation_review_queue_update ON public.violation_review_queue
  FOR UPDATE TO authenticated
  USING (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'))
  WITH CHECK (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'));

RESET search_path;
