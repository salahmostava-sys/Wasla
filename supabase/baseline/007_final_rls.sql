-- ==================================================
-- WASLA BASELINE - 007 FINAL RLS POLICIES
-- Row Level Security policies from migration source of truth
-- ==================================================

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

-- ============================================================
-- RLS POLICIES (185 final policies)
-- ============================================================

-- public.account_assignments
CREATE POLICY "account_assignments_insert_update"
  ON public.account_assignments FOR INSERT
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
    )
  );

CREATE POLICY "account_assignments_select"
  ON public.account_assignments FOR SELECT
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')    OR
      has_role(auth.uid(), 'operations') OR
      has_role(auth.uid(), 'finance')
    )
  );

CREATE POLICY "account_assignments_update_only"
  ON public.account_assignments FOR UPDATE
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
    )
  );

-- public.advance_installments
CREATE POLICY "Advance installments: manage own company"
ON public.advance_installments
FOR ALL TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.advance_in_my_company(advance_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'finance')
  )
)
WITH CHECK (
  is_active_user(auth.uid())
  AND public.advance_in_my_company(advance_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'finance')
  )
);

CREATE POLICY "Advance installments: select own company"
ON public.advance_installments
FOR SELECT TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.advance_in_my_company(advance_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
    OR has_role(auth.uid(), 'finance')
  )
);

-- public.advances
CREATE POLICY "Advances: manage own company"
ON public.advances
FOR ALL TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'finance')
  )
)
WITH CHECK (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'finance')
  )
);

CREATE POLICY "Advances: select own company"
ON public.advances
FOR SELECT TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
    OR has_role(auth.uid(), 'finance')
  )
);

-- public.alerts
CREATE POLICY "Active users can view alerts"
  ON public.alerts FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "HR/admin can manage alerts"
  ON public.alerts FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
    )
  );

-- public.app_hybrid_rules
CREATE POLICY "Authenticated users can delete app_hybrid_rules"
  ON app_hybrid_rules FOR DELETE
  USING (public.is_active_user(auth.uid()));

CREATE POLICY "Authenticated users can insert app_hybrid_rules"
  ON app_hybrid_rules FOR INSERT
  WITH CHECK (public.is_active_user(auth.uid()));

CREATE POLICY "Authenticated users can update app_hybrid_rules"
  ON app_hybrid_rules FOR UPDATE
  USING (public.is_active_user(auth.uid()));

CREATE POLICY "Authenticated users can view app_hybrid_rules"
  ON app_hybrid_rules FOR SELECT
  USING (public.is_active_user(auth.uid()));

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

-- public.app_monthly_activations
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

-- public.app_targets
CREATE POLICY "Active users can view app_targets"
  ON public.app_targets FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "Admin/ops/finance can manage app_targets"
  ON public.app_targets FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations') OR
      has_role(auth.uid(), 'finance')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations') OR
      has_role(auth.uid(), 'finance')
    )
  );

-- public.apps
CREATE POLICY "Active users can view apps"
  ON public.apps FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "Admins can manage apps"
  ON public.apps FOR ALL
  USING (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'))
  WITH CHECK (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'));

-- public.attendance
CREATE POLICY "Attendance: delete own company"
ON public.attendance
FOR DELETE TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
  )
);

CREATE POLICY "Attendance: insert own company"
ON public.attendance
FOR INSERT TO authenticated
WITH CHECK (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
  )
);

CREATE POLICY "Attendance: select own company"
ON public.attendance
FOR SELECT TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
    OR has_role(auth.uid(), 'operations')
    OR has_role(auth.uid(), 'finance')
  )
);

CREATE POLICY "Attendance: update own company"
ON public.attendance
FOR UPDATE TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
  )
)
WITH CHECK (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
  )
);

-- public.attendance_status_configs
CREATE POLICY "admin can manage configs"
  ON public.attendance_status_configs FOR ALL
  TO authenticated USING (
    is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin')
  );

CREATE POLICY "authenticated users can read configs"
  ON public.attendance_status_configs FOR SELECT
  TO authenticated USING (true);

-- public.audit_log
CREATE POLICY "Active users can insert audit_log"
  ON public.audit_log FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND auth.uid() = user_id);

CREATE POLICY "Admins can view audit_log"
  ON public.audit_log FOR SELECT
  USING (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'));

-- public.daily_orders
CREATE POLICY "Daily orders: manage own company"
ON public.daily_orders
FOR ALL TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
    OR has_role(auth.uid(), 'operations')
  )
)
WITH CHECK (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
    OR has_role(auth.uid(), 'operations')
  )
);

CREATE POLICY "Daily orders: select own company"
ON public.daily_orders
FOR SELECT TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
    OR has_role(auth.uid(), 'operations')
    OR has_role(auth.uid(), 'finance')
  )
);

-- public.daily_shifts
CREATE POLICY "Authenticated users can delete daily_shifts"
  ON daily_shifts FOR DELETE
  USING (public.is_active_user(auth.uid()));

CREATE POLICY "Authenticated users can insert daily_shifts"
  ON daily_shifts FOR INSERT
  WITH CHECK (public.is_active_user(auth.uid()));

CREATE POLICY "Authenticated users can update daily_shifts"
  ON daily_shifts FOR UPDATE
  USING (public.is_active_user(auth.uid()));

CREATE POLICY "Authenticated users can view daily_shifts"
  ON daily_shifts FOR SELECT
  USING (public.is_active_user(auth.uid()));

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

-- public.departments
CREATE POLICY "Active users can view departments"
  ON public.departments FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "HR/admin can manage departments"
  ON public.departments FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
    )
  );

-- public.edge_rate_limits
CREATE POLICY "service_role_full_access" ON public.edge_rate_limits
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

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

-- public.employee_apps
CREATE POLICY "Employee apps: manage own company"
ON public.employee_apps
FOR ALL
TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
  )
)
WITH CHECK (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
  )
);

CREATE POLICY "Employee apps: select own company"
ON public.employee_apps
FOR SELECT
TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
    OR has_role(auth.uid(), 'operations')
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

-- public.employee_roles
CREATE POLICY "Active users can view employee_roles"
  ON public.employee_roles FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "Admin or HR can manage employee_roles"
  ON public.employee_roles FOR ALL
  USING (
    has_role(auth.uid(), 'admin') OR
    has_role(auth.uid(), 'hr')
  )
  WITH CHECK (
    has_role(auth.uid(), 'admin') OR
    has_role(auth.uid(), 'hr')
  );

-- public.employee_scheme
CREATE POLICY "Employee scheme: manage own company"
ON public.employee_scheme
FOR ALL
TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
  )
)
WITH CHECK (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
  )
);

CREATE POLICY "Employee scheme: select own company"
ON public.employee_scheme
FOR SELECT
TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'hr')
    OR has_role(auth.uid(), 'finance')
  )
);

-- public.employee_tiers
CREATE POLICY "HR/admin can manage employee_tiers"
  ON public.employee_tiers FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
    )
  );

CREATE POLICY "HR/admin can view employee_tiers"
  ON public.employee_tiers FOR SELECT
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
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

-- public.employee_wallet_transactions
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

-- public.employees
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

-- public.external_deductions
CREATE POLICY "External deductions: manage own company"
ON public.external_deductions
FOR ALL TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'finance')
  )
)
WITH CHECK (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'finance')
  )
);

CREATE POLICY "External deductions: select own company"
ON public.external_deductions
FOR SELECT TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'finance')
  )
);

-- public.finance_transactions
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

-- public.locked_months
CREATE POLICY "Active users can view locked_months"
  ON public.locked_months FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "Admin/finance can manage locked_months"
  ON public.locked_months FOR ALL
  USING (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'finance')))
  WITH CHECK (is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'finance')));

CREATE POLICY "locked_months_manage"
  ON public.locked_months FOR ALL
  USING (
    is_active_user(auth.uid()) AND
    has_role(auth.uid(), 'admin')
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND
    has_role(auth.uid(), 'admin')
  );

CREATE POLICY "locked_months_select"
  ON public.locked_months FOR SELECT
  USING (is_active_user(auth.uid()));

-- public.maintenance_invoice_items
create policy "Active users can view maintenance invoice items"
  on public.maintenance_invoice_items for select to authenticated
  using (is_active_user((select auth.uid())));

create policy "Admin operations can create maintenance invoice items"
  on public.maintenance_invoice_items for insert to authenticated
  with check (
    is_active_user((select auth.uid()))
    and (has_role((select auth.uid()), 'admin') or has_role((select auth.uid()), 'operations'))
  );

-- public.maintenance_invoices
CREATE POLICY "Active users can view maintenance_invoices"
  ON public.maintenance_invoices FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()));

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

-- public.platform_accounts
CREATE POLICY "platform_accounts_manage"
  ON public.platform_accounts FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
    )
  );

CREATE POLICY "platform_accounts_select"
  ON public.platform_accounts FOR SELECT
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')    OR
      has_role(auth.uid(), 'operations') OR
      has_role(auth.uid(), 'finance')
    )
  );

-- public.positions
CREATE POLICY "Active users can view positions"
  ON public.positions FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "HR/admin can manage positions"
  ON public.positions FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')
    )
  );

-- public.pricing_rules
CREATE POLICY "Active users can view pricing_rules"
  ON public.pricing_rules FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "Finance/admin can manage pricing_rules"
  ON public.pricing_rules FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'finance')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'finance')
    )
  );

-- public.profiles
CREATE POLICY "Active users can view profiles"
  ON public.profiles FOR SELECT
  USING (is_active_user(auth.uid()) OR auth.uid() = id);

CREATE POLICY "Admins can delete profiles"
  ON public.profiles FOR DELETE
  USING (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can insert profiles"
  ON public.profiles FOR INSERT
  WITH CHECK (has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update all profiles"
  ON public.profiles FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'));

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id);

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

-- public.salary_drafts
CREATE POLICY "Users can delete own drafts"
ON public.salary_drafts FOR DELETE
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own drafts"
ON public.salary_drafts FOR INSERT
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own drafts"
ON public.salary_drafts FOR UPDATE
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can view own drafts"
ON public.salary_drafts FOR SELECT
USING (auth.uid() = user_id);

-- public.salary_records
CREATE POLICY "Salary records: manage own company"
ON public.salary_records
FOR ALL TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'finance')
  )
)
WITH CHECK (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'finance')
  )
);

CREATE POLICY "Salary records: select own company"
ON public.salary_records
FOR SELECT TO authenticated
USING (
  is_active_user(auth.uid())
  AND public.employee_in_my_company(employee_id)
  AND (
    has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'finance')
  )
);

-- public.salary_scheme_tiers
CREATE POLICY "Active users can view salary_scheme_tiers"
  ON public.salary_scheme_tiers FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "Admins/finance can manage salary_scheme_tiers"
  ON public.salary_scheme_tiers FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'finance')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'finance')
    )
  );

-- public.salary_schemes
CREATE POLICY "Active users can view salary_schemes"
  ON public.salary_schemes FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "Admins/finance can manage salary_schemes"
  ON public.salary_schemes FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'finance')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'finance')
    )
  );

-- public.salary_slip_templates
CREATE POLICY "Enable read access for all users" ON public.salary_slip_templates
    FOR SELECT USING (true);

CREATE POLICY "Enable write access for authenticated users" ON public.salary_slip_templates
    FOR ALL USING (auth.role() = 'authenticated');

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

-- public.salary_tiers
CREATE POLICY "Active users can view salary_tiers"
  ON public.salary_tiers FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "Finance admin can manage salary_tiers"
  ON public.salary_tiers FOR ALL
  USING (
    has_role(auth.uid(), 'admin') OR
    has_role(auth.uid(), 'finance')
  )
  WITH CHECK (
    has_role(auth.uid(), 'admin') OR
    has_role(auth.uid(), 'finance')
  );

-- public.scheme_month_snapshots
CREATE POLICY "Active users can view scheme_month_snapshots"
  ON public.scheme_month_snapshots FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "Admins/finance can manage scheme_month_snapshots"
  ON public.scheme_month_snapshots FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'finance')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'finance')
    )
  );

-- public.spare_parts
CREATE POLICY "Active users can view spare_parts"
  ON public.spare_parts FOR SELECT
  TO authenticated
  USING (is_active_user(auth.uid()));

CREATE POLICY "Admin/operations can manage spare_parts"
  ON public.spare_parts FOR ALL
  TO authenticated
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations')
    )
  );

-- public.supervisor_employee_assignments
CREATE POLICY "Active users can view supervisor_employee_assignments"
  ON public.supervisor_employee_assignments FOR SELECT
  TO authenticated
  USING (is_active_user(auth.uid()));

CREATE POLICY "Operations/admin can manage supervisor_employee_assignments"
  ON public.supervisor_employee_assignments FOR ALL
  TO authenticated
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations')
    )
  );

-- public.system_settings
CREATE POLICY "Admins can insert system_settings"
  ON public.system_settings FOR INSERT
  WITH CHECK (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update system_settings"
  ON public.system_settings FOR UPDATE
  USING (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'));

CREATE POLICY "Anyone can view system_settings"
  ON public.system_settings FOR SELECT
  USING (true);

-- public.telegram_notification_logs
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

-- public.trade_registers
CREATE POLICY "Active users can view trade_registers"
  ON public.trade_registers FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "Admins can manage trade_registers"
  ON public.trade_registers FOR ALL
  USING (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'))
  WITH CHECK (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'));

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

-- public.treasury_accounts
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

-- public.treasury_categories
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

-- public.treasury_transactions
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

-- public.user_permissions
CREATE POLICY "Admins can manage permissions"
  ON public.user_permissions FOR ALL
  USING (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'))
  WITH CHECK (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can view all permissions"
  ON public.user_permissions FOR SELECT
  USING (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'));

CREATE POLICY "Users can view own permissions"
  ON public.user_permissions FOR SELECT
  USING (auth.uid() = user_id);

-- public.vehicle_assignments
CREATE POLICY "Operations/admin can manage vehicle_assignments"
  ON public.vehicle_assignments FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations')
    )
  );

CREATE POLICY "Ops/admin/hr can view vehicle_assignments"
  ON public.vehicle_assignments FOR SELECT
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')    OR
      has_role(auth.uid(), 'operations')
    )
  );

-- public.vehicle_documents
CREATE POLICY "Authenticated users can delete vehicle documents"
  ON public.vehicle_documents FOR DELETE
  TO authenticated
  USING (public.has_permission('vehicles', 'delete'));

CREATE POLICY "Authenticated users can insert vehicle documents"
  ON public.vehicle_documents FOR INSERT
  TO authenticated
  WITH CHECK (public.has_permission('vehicles', 'write'));

CREATE POLICY "Authenticated users can update vehicle documents"
  ON public.vehicle_documents FOR UPDATE
  TO authenticated
  USING (public.has_permission('vehicles', 'write'))
  WITH CHECK (public.has_permission('vehicles', 'write'));

CREATE POLICY "Authenticated users can view vehicle documents"
  ON public.vehicle_documents FOR SELECT
  TO authenticated
  USING (public.has_permission('vehicles', 'view'));

-- public.vehicle_mileage
CREATE POLICY "Admin/operations can manage vehicle_mileage"
  ON public.vehicle_mileage FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations')
    )
  );

CREATE POLICY "Ops/admin can view vehicle_mileage"
  ON public.vehicle_mileage FOR SELECT
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations')
    )
  );

-- public.vehicle_mileage_daily
CREATE POLICY "Active users can view vehicle_mileage_daily"
  ON public.vehicle_mileage_daily FOR SELECT
  USING (is_active_user(auth.uid()));

CREATE POLICY "Admin/ops/finance can manage vehicle_mileage_daily"
  ON public.vehicle_mileage_daily FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations') OR
      has_role(auth.uid(), 'finance')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations') OR
      has_role(auth.uid(), 'finance')
    )
  );

CREATE POLICY "Ops/admin/finance/hr can view vehicle_mileage_daily"
  ON public.vehicle_mileage_daily FOR SELECT
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations') OR
      has_role(auth.uid(), 'finance') OR
      has_role(auth.uid(), 'hr')
    )
  );

-- public.vehicles
CREATE POLICY "Operations/admin can manage vehicles"
  ON public.vehicles FOR ALL
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations')
    )
  )
  WITH CHECK (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'operations')
    )
  );

CREATE POLICY "Ops/admin/hr can view vehicles"
  ON public.vehicles FOR SELECT
  USING (
    is_active_user(auth.uid()) AND (
      has_role(auth.uid(), 'admin') OR
      has_role(auth.uid(), 'hr')    OR
      has_role(auth.uid(), 'operations')
    )
  );

