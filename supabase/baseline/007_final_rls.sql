-- ==================================================
-- WASLA BASELINE - 007 FINAL RLS POLICIES
-- Enable RLS & Assert Final Canonical Policies
-- ==================================================

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_apps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fuel_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spare_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.traffic_violations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_schemes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_deductions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.locked_months ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.treasury_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_action_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_status_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wps_establishments ENABLE ROW LEVEL SECURITY;

-- Final Active RLS Policies
CREATE POLICY "unified_select_policy" ON "public"."admin_action_log" FOR SELECT
  USING (
    ((is_internal_user() AND has_permission('audit'::text, 'view'::text)))
  );

CREATE POLICY "unified_select_policy" ON "public"."commercial_records" FOR SELECT
  USING (
    ((is_internal_user() AND has_permission('employees'::text, 'view'::text)))
  );

CREATE POLICY "unified_insert_policy" ON "public"."commercial_records" FOR INSERT
  WITH CHECK (
    ((is_internal_user() AND has_permission('employees'::text, 'write'::text)))
  );

CREATE POLICY "unified_update_policy" ON "public"."commercial_records" FOR UPDATE
  USING (
    ((is_internal_user() AND has_permission('employees'::text, 'write'::text)))
  )
  WITH CHECK (
    ((is_internal_user() AND has_permission('employees'::text, 'write'::text)))
  );

CREATE POLICY "unified_delete_policy" ON "public"."commercial_records" FOR DELETE
  USING (
    ((is_internal_user() AND has_permission('employees'::text, 'write'::text)))
  );

CREATE POLICY "unified_select_policy" ON "public"."employees" FOR SELECT
  USING (
    ((is_internal_user() AND (has_permission('employees'::text, 'view'::text) OR has_permission('attendance'::text, 'view'::text))))
  );

CREATE POLICY "unified_select_policy" ON "public"."pl_records" FOR SELECT
  USING (
    ((is_internal_user() AND has_permission('financials'::text, 'view'::text)))
  );

CREATE POLICY "unified_insert_policy" ON "public"."pl_records" FOR INSERT
  WITH CHECK (
    ((is_internal_user() AND has_permission('financials'::text, 'write'::text)))
  );

CREATE POLICY "unified_update_policy" ON "public"."pl_records" FOR UPDATE
  USING (
    ((is_internal_user() AND has_permission('financials'::text, 'write'::text)))
  )
  WITH CHECK (
    ((is_internal_user() AND has_permission('financials'::text, 'write'::text)))
  );

CREATE POLICY "unified_delete_policy" ON "public"."pl_records" FOR DELETE
  USING (
    ((is_internal_user() AND has_permission('financials'::text, 'delete'::text)))
  );

CREATE POLICY "unified_select_policy" ON "public"."roles" FOR SELECT
  USING (
    ((is_internal_user() AND has_permission('roles'::text, 'view'::text)))
  );

CREATE POLICY "unified_insert_policy" ON "public"."roles" FOR INSERT
  WITH CHECK (
    ((is_internal_user() AND has_permission('roles'::text, 'write'::text)))
  );

CREATE POLICY "unified_update_policy" ON "public"."roles" FOR UPDATE
  USING (
    ((is_internal_user() AND has_permission('roles'::text, 'write'::text)))
  )
  WITH CHECK (
    ((is_internal_user() AND has_permission('roles'::text, 'write'::text)))
  );

CREATE POLICY "unified_delete_policy" ON "public"."roles" FOR DELETE
  USING (
    ((is_internal_user() AND has_permission('roles'::text, 'delete'::text)))
  );

CREATE POLICY "unified_select_policy" ON "public"."system_settings" FOR SELECT
  USING (
    (true)
  );

CREATE POLICY "unified_delete_policy" ON "public"."user_roles" FOR DELETE
  USING (
    ((is_internal_user() AND has_permission('roles'::text, 'delete'::text)))
  );

CREATE POLICY "unified_select_policy" ON "storage"."objects" FOR SELECT
  USING (
    (((bucket_id = 'avatars'::text) OR ((bucket_id = 'employee-documents'::text) AND is_internal_user() AND has_permission('employees'::text, 'view'::text)) OR ((bucket_id = 'employee-documents'::text) AND (has_role(auth.uid(), _const_role_admin()) OR has_role(auth.uid(), _const_role_hr())))))
  );

CREATE POLICY "unified_insert_policy" ON "storage"."objects" FOR INSERT
  WITH CHECK (
    ((((bucket_id = 'employee-documents'::text) AND is_internal_user() AND has_permission('employees'::text, 'write'::text)) OR ((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text))))
  );

CREATE POLICY "unified_update_policy" ON "storage"."objects" FOR UPDATE
  USING (
    ((((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)) OR ((bucket_id = 'employee-documents'::text) AND is_internal_user() AND has_permission('employees'::text, 'write'::text))))
  )
  WITH CHECK (
    ((((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)) OR ((bucket_id = 'employee-documents'::text) AND is_internal_user() AND has_permission('employees'::text, 'write'::text))))
  );

CREATE POLICY "unified_delete_policy" ON "storage"."objects" FOR DELETE
  USING (
    ((((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)) OR ((bucket_id = 'employee-documents'::text) AND is_internal_user() AND has_permission('employees'::text, 'write'::text)) OR ((bucket_id = 'employee-documents'::text) AND (has_role(auth.uid(), _const_role_admin()) OR has_role(auth.uid(), _const_role_hr())))))
  );

CREATE POLICY "wallet_select_policy" ON public.employee_wallet_transactions FOR SELECT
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

CREATE POLICY "wallet_delete_policy" ON public.employee_wallet_transactions FOR DELETE
  USING (
    is_active_user(auth.uid()) AND
    (has_role(auth.uid(), 'admin'::public.app_role) OR
     has_role(auth.uid(), 'finance'::public.app_role))
  );

CREATE POLICY "finance_transactions_select" ON public.finance_transactions FOR SELECT
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "finance_transactions_insert" ON public.finance_transactions FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "finance_transactions_update" ON public.finance_transactions FOR UPDATE
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)))
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "finance_transactions_delete" ON public.finance_transactions FOR DELETE
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_accounts_select" ON public.treasury_accounts FOR SELECT
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_accounts_insert" ON public.treasury_accounts FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_accounts_update" ON public.treasury_accounts FOR UPDATE
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)))
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_accounts_delete" ON public.treasury_accounts FOR DELETE
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_categories_select" ON public.treasury_categories FOR SELECT
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_categories_insert" ON public.treasury_categories FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_categories_update" ON public.treasury_categories FOR UPDATE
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

CREATE POLICY "treasury_transactions_select" ON public.treasury_transactions FOR SELECT
  USING (is_active_user(auth.uid()) AND 
         (has_role(auth.uid(), 'admin'::public.app_role) OR 
          has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_transactions_insert" ON public.treasury_transactions FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND 
             (has_role(auth.uid(), 'admin'::public.app_role) OR 
              has_role(auth.uid(), 'finance'::public.app_role)));

CREATE POLICY "treasury_transactions_update" ON public.treasury_transactions FOR UPDATE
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

CREATE POLICY leave_types_select ON public.leave_types
  FOR SELECT USING (public.has_permission('leaves', 'view'));

CREATE POLICY leave_types_write ON public.leave_types
  FOR ALL USING (public.has_permission('leaves', 'write'))
  WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY leave_policies_select ON public.leave_policies
  FOR SELECT USING (public.has_permission('leaves', 'view'));

CREATE POLICY leave_policies_write ON public.leave_policies
  FOR ALL USING (public.has_permission('leaves', 'write'))
  WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY public_holidays_select ON public.public_holidays
  FOR SELECT USING (public.has_permission('leaves', 'view'));

CREATE POLICY public_holidays_write ON public.public_holidays
  FOR ALL USING (public.has_permission('leaves', 'write'))
  WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY leave_requests_select ON public.leave_requests
  FOR SELECT USING (public.has_permission('leaves', 'view'));

CREATE POLICY leave_requests_insert ON public.leave_requests
  FOR INSERT WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY leave_requests_update ON public.leave_requests
  FOR UPDATE USING (public.has_permission('leaves', 'write'))
  WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY leave_requests_delete ON public.leave_requests
  FOR DELETE USING (public.has_permission('leaves', 'delete'));

CREATE POLICY leave_ledger_select ON public.leave_ledger
  FOR SELECT USING (public.has_permission('leaves', 'view'));

CREATE POLICY leave_ledger_insert ON public.leave_ledger
  FOR INSERT WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY violation_review_queue_select ON public.violation_review_queue
  FOR SELECT TO authenticated
  USING (public.is_internal_user() AND public.has_permission('violation_resolver', 'view'));

CREATE POLICY violation_review_queue_insert ON public.violation_review_queue
  FOR INSERT TO authenticated
  WITH CHECK (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'));

CREATE POLICY violation_review_queue_update ON public.violation_review_queue
  FOR UPDATE TO authenticated
  USING (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'))
  WITH CHECK (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'));

CREATE POLICY violation_review_queue_delete ON public.violation_review_queue
  FOR DELETE TO authenticated
  USING (
    public.is_internal_user()
    AND (
      public.has_permission('violation_resolver', 'delete')
      OR public.has_permission('violation_resolver', 'write')
    )
  );

CREATE POLICY rental_violation_charges_select ON public.rental_violation_charges
  FOR SELECT TO authenticated
  USING (public.is_internal_user() AND public.has_permission('violation_resolver', 'view'));

CREATE POLICY rental_violation_charges_insert ON public.rental_violation_charges
  FOR INSERT TO authenticated
  WITH CHECK (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'));

CREATE POLICY rental_violation_charges_update ON public.rental_violation_charges
  FOR UPDATE TO authenticated
  USING (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'))
  WITH CHECK (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'));

CREATE POLICY rental_violation_charges_delete ON public.rental_violation_charges
  FOR DELETE TO authenticated
  USING (
    public.is_internal_user()
    AND (
      public.has_permission('violation_resolver', 'delete')
      OR public.has_permission('violation_resolver', 'write')
    )
  );

CREATE POLICY vehicle_rental_assignments_select ON public.vehicle_rental_assignments
  FOR SELECT TO authenticated USING (public.is_active_user(auth.uid()));

CREATE POLICY vehicle_rental_assignments_write ON public.vehicle_rental_assignments
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'operations'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'operations'));

