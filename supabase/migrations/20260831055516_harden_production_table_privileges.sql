BEGIN;

-- Future postgres-owned public objects must be opt-in for every Data API role.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON TABLES FROM PUBLIC, anon, authenticated, service_role;

-- MANAGED_PLATFORM_DEFAULT_ACL_RESIDUAL: supabase_admin-owned defaults are
-- UNMODIFIABLE_BY_STANDARD_PROJECT_MIGRATION and are intentionally not changed.

-- Reset every Wasla-owned relation to a deny-by-default table ACL.
REVOKE ALL PRIVILEGES ON TABLE
  app_archive.maintenance_logs_pre_fleet_20260328,
  private.role_permission_templates,
  public.account_assignments,
  public.admin_action_log,
  public.advance_installments,
  public.advances,
  public.alerts,
  public.app_hybrid_rules,
  public.app_monthly_activations,
  public.app_targets,
  public.apps,
  public.attendance,
  public.attendance_status_configs,
  public.audit_log,
  public.commercial_records,
  public.daily_orders,
  public.daily_shifts,
  public.departments,
  public.edge_rate_limits,
  public.employee_apps,
  public.employee_roles,
  public.employee_scheme,
  public.employee_targets,
  public.employee_tiers,
  public.employee_wallet_balances,
  public.employee_wallet_transactions,
  public.employees,
  public.external_deductions,
  public.finance_transactions,
  public.hr_performance_reviews,
  public.leave_balances,
  public.leave_ledger,
  public.leave_policies,
  public.leave_requests,
  public.leave_requests_archived_20260503,
  public.leave_types,
  public.locked_months,
  public.maintenance_invoice_items,
  public.maintenance_invoices,
  public.maintenance_logs,
  public.maintenance_parts,
  public.mv_rider_daily_performance,
  public.order_import_batches,
  public.pl_records,
  public.platform_accounts,
  public.positions,
  public.pricing_rules,
  public.profiles,
  public.public_holidays,
  public.rental_violation_charges,
  public.roles,
  public.salary_drafts,
  public.salary_month_snapshots,
  public.salary_records,
  public.salary_scheme_tiers,
  public.salary_schemes,
  public.salary_slip_templates,
  public.salary_tiers,
  public.scheme_month_snapshots,
  public.spare_parts,
  public.supervisor_employee_assignments,
  public.system_settings,
  public.telegram_actor_mappings,
  public.telegram_alert_deliveries,
  public.telegram_bot_activity,
  public.telegram_campaign_recipients,
  public.telegram_data_campaigns,
  public.telegram_delivery_attempts,
  public.telegram_delivery_log,
  public.telegram_link_challenges,
  public.telegram_notification_logs,
  public.telegram_operations_alert_config,
  public.telegram_pending_fuel_imports,
  public.telegram_rider_requests,
  public.telegram_salary_slip_deliveries,
  public.telegram_settings,
  public.telegram_violation_acknowledgements,
  public.trade_registers,
  public.treasury_accounts,
  public.treasury_categories,
  public.treasury_transactions,
  public.user_permissions,
  public.user_roles,
  public.v_rider_daily_performance,
  public.v_rider_daily_platform_orders,
  public.v_rider_monthly_performance,
  public.vehicle_assignments,
  public.vehicle_documents,
  public.vehicle_mileage,
  public.vehicle_mileage_daily,
  public.vehicle_rental_assignments,
  public.vehicles,
  public.violation_review_queue
FROM PUBLIC, anon, authenticated, service_role;

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE
  public.advance_installments,
  public.advances,
  public.alerts,
  public.app_hybrid_rules,
  public.app_monthly_activations,
  public.app_targets,
  public.apps,
  public.attendance,
  public.attendance_status_configs,
  public.commercial_records,
  public.daily_orders,
  public.daily_shifts,
  public.departments,
  public.employee_apps,
  public.employee_roles,
  public.employee_scheme,
  public.employee_targets,
  public.employee_tiers,
  public.employee_wallet_transactions,
  public.employees,
  public.external_deductions,
  public.finance_transactions,
  public.leave_policies,
  public.leave_requests,
  public.leave_types,
  public.locked_months,
  public.maintenance_invoices,
  public.maintenance_logs,
  public.maintenance_parts,
  public.order_import_batches,
  public.pl_records,
  public.platform_accounts,
  public.positions,
  public.pricing_rules,
  public.profiles,
  public.public_holidays,
  public.rental_violation_charges,
  public.roles,
  public.salary_drafts,
  public.salary_month_snapshots,
  public.salary_records,
  public.salary_scheme_tiers,
  public.salary_schemes,
  public.salary_slip_templates,
  public.salary_tiers,
  public.scheme_month_snapshots,
  public.spare_parts,
  public.supervisor_employee_assignments,
  public.treasury_accounts,
  public.treasury_categories,
  public.treasury_transactions,
  public.user_permissions,
  public.user_roles,
  public.vehicle_assignments,
  public.vehicle_documents,
  public.vehicle_mileage,
  public.vehicle_mileage_daily,
  public.vehicle_rental_assignments,
  public.vehicles,
  public.violation_review_queue
TO authenticated;

GRANT DELETE, INSERT, UPDATE ON TABLE
  public.trade_registers
TO authenticated;

GRANT DELETE, INSERT, SELECT ON TABLE
  public.maintenance_invoice_items
TO authenticated;

GRANT INSERT, SELECT ON TABLE
  public.admin_action_log,
  public.audit_log,
  public.leave_ledger
TO authenticated;

GRANT INSERT, SELECT, UPDATE ON TABLE
  public.account_assignments,
  public.system_settings
TO authenticated;

GRANT SELECT ON TABLE
  public.employee_wallet_balances,
  public.v_rider_daily_performance,
  public.v_rider_daily_platform_orders,
  public.v_rider_monthly_performance
TO authenticated;

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE
  public.rental_violation_charges,
  public.telegram_actor_mappings,
  public.telegram_alert_deliveries,
  public.telegram_delivery_attempts,
  public.telegram_delivery_log,
  public.telegram_link_challenges,
  public.telegram_operations_alert_config,
  public.telegram_pending_fuel_imports,
  public.user_roles,
  public.vehicle_rental_assignments,
  public.violation_review_queue
TO service_role;

GRANT INSERT ON TABLE
  public.admin_action_log
TO service_role;

GRANT INSERT, SELECT ON TABLE
  public.telegram_bot_activity,
  public.telegram_violation_acknowledgements
TO service_role;

GRANT INSERT, SELECT, UPDATE ON TABLE
  public.edge_rate_limits,
  public.telegram_campaign_recipients,
  public.telegram_data_campaigns,
  public.telegram_notification_logs,
  public.telegram_rider_requests,
  public.telegram_salary_slip_deliveries,
  public.telegram_settings,
  public.vehicle_mileage_daily
TO service_role;

GRANT SELECT ON TABLE
  public.attendance,
  public.daily_orders,
  public.employee_apps,
  public.employees,
  public.external_deductions,
  public.finance_transactions,
  public.hr_performance_reviews,
  public.maintenance_logs,
  public.mv_rider_daily_performance,
  public.salary_records,
  public.trade_registers,
  public.user_permissions,
  public.v_rider_daily_performance,
  public.v_rider_daily_platform_orders,
  public.v_rider_monthly_performance,
  public.vehicle_assignments,
  public.vehicles
TO service_role;

GRANT SELECT, UPDATE ON TABLE
  public.profiles
TO service_role;

-- B7: preserve only the reviewed safe establishment projection.
GRANT SELECT (
  id,
  name,
  name_en,
  cr_number,
  notes,
  created_at,
  mol_establishment_number,
  address,
  tax_number
)
ON TABLE public.trade_registers
TO authenticated;

COMMIT;
