-- ==================================================
-- WASLA BASELINE - 007 FINAL RLS POLICIES
-- Enable RLS & Assert Final Canonical Policies Across All 74 Tables
-- ==================================================

ALTER TABLE public."account_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."admin_action_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."advance_installments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."advances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."alerts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."app_hybrid_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."app_monthly_activations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."app_targets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."apps" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."attendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."attendance_status_configs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."audit_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."commercial_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."daily_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."daily_shifts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."departments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."edge_rate_limits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employee_apps" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employee_roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employee_scheme" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employee_targets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employee_tiers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employee_wallet_transactions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employees" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."external_deductions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."finance_transactions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."hr_performance_reviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."leave_ledger" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."leave_policies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."leave_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."leave_types" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."locked_months" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."maintenance_invoice_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."maintenance_invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."maintenance_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."maintenance_parts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."order_import_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."pl_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."platform_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."positions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."pricing_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."public_holidays" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."rental_violation_charges" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."salary_drafts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."salary_month_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."salary_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."salary_scheme_tiers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."salary_schemes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."salary_slip_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."salary_tiers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."scheme_month_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."spare_parts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."supervisor_employee_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."supervisor_targets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."system_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."telegram_bot_activity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."telegram_notification_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."telegram_pending_fuel_imports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."telegram_rider_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."telegram_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."telegram_violation_acknowledgements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."trade_registers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."treasury_categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."treasury_transactions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."user_permissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."user_roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."vehicle_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."vehicle_documents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."vehicle_mileage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."vehicle_mileage_daily" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."vehicle_rental_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."vehicles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."violation_review_queue" ENABLE ROW LEVEL SECURITY;

-- Canonical Unified RLS Policies
CREATE POLICY "unified_delete_policy" ON public."employee_tiers" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."employee_tiers" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."employee_tiers" FOR SELECT
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_update_policy" ON public."employee_tiers" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."profiles" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."profiles" FOR INSERT
  WITH CHECK ( has_role(auth.uid(), 'admin'::app_role) );

CREATE POLICY "unified_select_policy" ON public."profiles" FOR SELECT
  USING ( (is_active_user(auth.uid()) OR (auth.uid() = id)) );

CREATE POLICY "unified_update_policy" ON public."profiles" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (auth.uid() = id)) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (auth.uid() = id)) );

CREATE POLICY "unified_delete_policy" ON public."user_permissions" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."user_permissions" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_select_policy" ON public."user_permissions" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR ((auth.uid() = user_id) OR (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)))) );

CREATE POLICY "unified_update_policy" ON public."user_permissions" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) )
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_delete_policy" ON public."hr_performance_reviews" FOR DELETE
  USING ( is_admin_or_hr(auth.uid()) );

CREATE POLICY "unified_insert_policy" ON public."hr_performance_reviews" FOR INSERT
  WITH CHECK ( is_admin_or_hr(auth.uid()) );

CREATE POLICY "unified_update_policy" ON public."hr_performance_reviews" FOR UPDATE
  USING ( is_admin_or_hr(auth.uid()) )
  WITH CHECK ( is_admin_or_hr(auth.uid()) );

CREATE POLICY "unified_delete_policy" ON public."apps" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."apps" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_select_policy" ON public."apps" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."apps" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) )
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_delete_policy" ON public."salary_scheme_tiers" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."salary_scheme_tiers" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."salary_scheme_tiers" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."salary_scheme_tiers" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."trade_registers" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."trade_registers" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_select_policy" ON public."trade_registers" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."trade_registers" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) )
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_delete_policy" ON public."employee_scheme" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."employee_scheme" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."employee_scheme" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))) );

CREATE POLICY "unified_update_policy" ON public."employee_scheme" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."employee_apps" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."employee_apps" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."employee_apps" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role)))) );

CREATE POLICY "unified_update_policy" ON public."employee_apps" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."salary_schemes" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."salary_schemes" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."salary_schemes" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."salary_schemes" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."vehicle_assignments" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."vehicle_assignments" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."vehicle_assignments" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role)))) );

CREATE POLICY "unified_update_policy" ON public."vehicle_assignments" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."daily_orders" FOR DELETE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR (is_internal_user() AND has_permission('orders'::text, 'delete'::text))) );

CREATE POLICY "unified_insert_policy" ON public."daily_orders" FOR INSERT
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR (is_internal_user() AND has_permission('orders'::text, 'write'::text))) );

CREATE POLICY "unified_select_policy" ON public."daily_orders" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR ((is_internal_user() AND has_permission('orders'::text, 'view'::text)) OR (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))))) );

CREATE POLICY "unified_update_policy" ON public."daily_orders" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR (is_internal_user() AND has_permission('orders'::text, 'write'::text))) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR (is_internal_user() AND has_permission('orders'::text, 'write'::text))) );

CREATE POLICY "unified_delete_policy" ON public."attendance" FOR DELETE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_internal_user() AND has_permission('attendance'::text, 'delete'::text))) );

CREATE POLICY "unified_insert_policy" ON public."attendance" FOR INSERT
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_internal_user() AND has_permission('attendance'::text, 'write'::text))) );

CREATE POLICY "unified_select_policy" ON public."attendance" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('attendance'::text, 'view'::text))) );

CREATE POLICY "unified_update_policy" ON public."attendance" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_internal_user() AND has_permission('attendance'::text, 'write'::text))) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_internal_user() AND has_permission('attendance'::text, 'write'::text))) );

CREATE POLICY "unified_delete_policy" ON public."vehicles" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."vehicles" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."vehicles" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role)))) );

CREATE POLICY "unified_update_policy" ON public."vehicles" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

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

CREATE POLICY "unified_delete_policy" ON public."advance_installments" FOR DELETE
  USING ( ((is_active_user(auth.uid()) AND advance_in_my_company(advance_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'delete'::text))) );

CREATE POLICY "unified_insert_policy" ON public."advance_installments" FOR INSERT
  WITH CHECK ( ((is_active_user(auth.uid()) AND advance_in_my_company(advance_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) );

CREATE POLICY "unified_select_policy" ON public."advance_installments" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND advance_in_my_company(advance_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR ((is_internal_user() AND has_permission('financials'::text, 'view'::text)) OR (is_active_user(auth.uid()) AND advance_in_my_company(advance_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))))) );

CREATE POLICY "unified_update_policy" ON public."advance_installments" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND advance_in_my_company(advance_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND advance_in_my_company(advance_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) );

CREATE POLICY "unified_delete_policy" ON public."departments" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."departments" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."departments" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."departments" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."vehicle_mileage_daily" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."vehicle_mileage_daily" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."vehicle_mileage_daily" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR is_active_user(auth.uid()))) );

CREATE POLICY "unified_update_policy" ON public."vehicle_mileage_daily" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."pricing_rules" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."pricing_rules" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."pricing_rules" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."pricing_rules" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."locked_months" FOR DELETE
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))) );

CREATE POLICY "unified_insert_policy" ON public."locked_months" FOR INSERT
  WITH CHECK ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))) );

CREATE POLICY "unified_select_policy" ON public."locked_months" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."locked_months" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))) );

CREATE POLICY "unified_delete_policy" ON public."platform_accounts" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."platform_accounts" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."platform_accounts" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role)))) );

CREATE POLICY "unified_update_policy" ON public."platform_accounts" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."account_assignments" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."account_assignments" FOR SELECT
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_update_policy" ON public."account_assignments" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."employee_targets" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."employee_targets" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."employee_targets" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."employee_targets" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."employee_roles" FOR DELETE
  USING ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."employee_roles" FOR INSERT
  WITH CHECK ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role)) );

CREATE POLICY "unified_select_policy" ON public."employee_roles" FOR SELECT
  USING ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."employee_roles" FOR UPDATE
  USING ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role)) )
  WITH CHECK ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role)) );

CREATE POLICY "unified_delete_policy" ON public."salary_tiers" FOR DELETE
  USING ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."salary_tiers" FOR INSERT
  WITH CHECK ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)) );

CREATE POLICY "unified_select_policy" ON public."salary_tiers" FOR SELECT
  USING ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."salary_tiers" FOR UPDATE
  USING ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)) )
  WITH CHECK ( (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role)) );

CREATE POLICY "unified_delete_policy" ON public."maintenance_logs" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."maintenance_logs" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."maintenance_logs" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."maintenance_logs" FOR UPDATE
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

CREATE POLICY "unified_delete_policy" ON public."salary_month_snapshots" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."salary_month_snapshots" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."salary_month_snapshots" FOR SELECT
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_update_policy" ON public."salary_month_snapshots" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."app_hybrid_rules" FOR DELETE
  USING ( is_active_user(auth.uid()) );

CREATE POLICY "unified_insert_policy" ON public."app_hybrid_rules" FOR INSERT
  WITH CHECK ( is_active_user(auth.uid()) );

CREATE POLICY "unified_select_policy" ON public."app_hybrid_rules" FOR SELECT
  USING ( is_active_user(auth.uid()) );

CREATE POLICY "unified_update_policy" ON public."app_hybrid_rules" FOR UPDATE
  USING ( is_active_user(auth.uid()) )
  WITH CHECK ( is_active_user(auth.uid()) );

CREATE POLICY "unified_delete_policy" ON public."attendance_status_configs" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."attendance_status_configs" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_select_policy" ON public."attendance_status_configs" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR true) );

CREATE POLICY "unified_update_policy" ON public."attendance_status_configs" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) )
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_delete_policy" ON public."daily_shifts" FOR DELETE
  USING ( is_active_user(auth.uid()) );

CREATE POLICY "unified_insert_policy" ON public."daily_shifts" FOR INSERT
  WITH CHECK ( is_active_user(auth.uid()) );

CREATE POLICY "unified_select_policy" ON public."daily_shifts" FOR SELECT
  USING ( is_active_user(auth.uid()) );

CREATE POLICY "unified_update_policy" ON public."daily_shifts" FOR UPDATE
  USING ( is_active_user(auth.uid()) )
  WITH CHECK ( is_active_user(auth.uid()) );

CREATE POLICY "unified_delete_policy" ON public."positions" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."positions" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."positions" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."positions" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."app_targets" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."app_targets" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."app_targets" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."app_targets" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."scheme_month_snapshots" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."scheme_month_snapshots" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."scheme_month_snapshots" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."scheme_month_snapshots" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."vehicle_mileage" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."vehicle_mileage" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."vehicle_mileage" FOR SELECT
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_update_policy" ON public."vehicle_mileage" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."system_settings" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_update_policy" ON public."system_settings" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) )
  WITH CHECK ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_insert_policy" ON public."audit_log" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (auth.uid() = user_id)) );

CREATE POLICY "unified_select_policy" ON public."audit_log" FOR SELECT
  USING ( (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) );

CREATE POLICY "unified_delete_policy" ON public."salary_drafts" FOR DELETE
  USING ( (auth.uid() = user_id) );

CREATE POLICY "unified_insert_policy" ON public."salary_drafts" FOR INSERT
  WITH CHECK ( (auth.uid() = user_id) );

CREATE POLICY "unified_select_policy" ON public."salary_drafts" FOR SELECT
  USING ( (auth.uid() = user_id) );

CREATE POLICY "unified_update_policy" ON public."salary_drafts" FOR UPDATE
  USING ( (auth.uid() = user_id) )
  WITH CHECK ( (auth.uid() = user_id) );

CREATE POLICY "unified_delete_policy" ON public."external_deductions" FOR DELETE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'delete'::text))) );

CREATE POLICY "unified_insert_policy" ON public."external_deductions" FOR INSERT
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) );

CREATE POLICY "unified_select_policy" ON public."external_deductions" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'view'::text)))) );

CREATE POLICY "unified_update_policy" ON public."external_deductions" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('financials'::text, 'write'::text))) );

CREATE POLICY "unified_insert_policy" ON public."admin_action_log" FOR INSERT
  WITH CHECK ( (is_internal_user() AND (NOT (user_id IS DISTINCT FROM auth.uid()))) );

CREATE POLICY "unified_delete_policy" ON public."salary_records" FOR DELETE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('salary'::text, 'delete'::text))) );

CREATE POLICY "unified_insert_policy" ON public."salary_records" FOR INSERT
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('salary'::text, 'write'::text))) );

CREATE POLICY "unified_select_policy" ON public."salary_records" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR ((is_internal_user() AND has_permission('salary'::text, 'view'::text)) OR (is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))))) );

CREATE POLICY "unified_update_policy" ON public."salary_records" FOR UPDATE
  USING ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('salary'::text, 'write'::text))) )
  WITH CHECK ( ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR (is_internal_user() AND has_permission('salary'::text, 'write'::text))) );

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

CREATE POLICY "unified_delete_policy" ON public."maintenance_parts" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."maintenance_parts" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."maintenance_parts" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."maintenance_parts" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."spare_parts" FOR DELETE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_insert_policy" ON public."spare_parts" FOR INSERT
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_select_policy" ON public."spare_parts" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR is_active_user(auth.uid())) );

CREATE POLICY "unified_update_policy" ON public."spare_parts" FOR UPDATE
  USING ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) )
  WITH CHECK ( (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) );

CREATE POLICY "unified_delete_policy" ON public."leave_requests" FOR DELETE
  USING ( is_admin_or_hr(auth.uid()) );

CREATE POLICY "unified_insert_policy" ON public."leave_requests" FOR INSERT
  WITH CHECK ( is_admin_or_hr(auth.uid()) );

CREATE POLICY "unified_update_policy" ON public."leave_requests" FOR UPDATE
  USING ( is_admin_or_hr(auth.uid()) )
  WITH CHECK ( is_admin_or_hr(auth.uid()) );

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

CREATE POLICY "unified_update_policy" ON public."user_roles" FOR UPDATE
  USING (
    has_role(auth.uid(), 'admin'::app_role)
    OR (public.has_settings_management_access() AND role <> 'admin'::app_role)
  )
  WITH CHECK (
    has_role(auth.uid(), 'admin'::app_role)
    OR (public.has_settings_management_access() AND role <> 'admin'::app_role)
  );

CREATE POLICY "unified_insert_policy" ON public."user_permissions" FOR INSERT
  WITH CHECK (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::app_role)
      OR (public.has_settings_management_access() AND user_id <> auth.uid())
    )
  );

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

