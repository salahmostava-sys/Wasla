-- Exact ACL regression for the 20260829151100 canonical Wasla catalog.
-- The baseline replay runs this before any pending migration; when the
-- The app_targets and apps corrective migrations are present, the same
-- assertions additionally require their service-role read grants.
\connect postgres postgres
drop table if exists public.acl_postgres_default_probe;
create table public.acl_postgres_default_probe (id bigint);

\connect postgres supabase_admin
drop table if exists public.acl_supabase_admin_default_probe;
create table public.acl_supabase_admin_default_probe (id bigint);

\connect postgres postgres
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(41);

create temporary table expected_relation (
  schema_name text not null,
  relation_name text not null,
  relation_kind text not null,
  primary key (schema_name, relation_name)
) on commit drop;

insert into expected_relation values
  ('app_archive', 'maintenance_logs_pre_fleet_20260328', 'r'),
  ('private', 'role_permission_templates', 'r'),
  ('public', 'account_assignments', 'r'),
  ('public', 'admin_action_log', 'r'),
  ('public', 'advance_installments', 'r'),
  ('public', 'advances', 'r'),
  ('public', 'alerts', 'r'),
  ('public', 'app_hybrid_rules', 'r'),
  ('public', 'app_monthly_activations', 'r'),
  ('public', 'app_targets', 'r'),
  ('public', 'apps', 'r'),
  ('public', 'attendance', 'r'),
  ('public', 'attendance_status_configs', 'r'),
  ('public', 'audit_log', 'r'),
  ('public', 'commercial_records', 'r'),
  ('public', 'daily_orders', 'r'),
  ('public', 'daily_shifts', 'r'),
  ('public', 'departments', 'r'),
  ('public', 'edge_rate_limits', 'r'),
  ('public', 'employee_apps', 'r'),
  ('public', 'employee_roles', 'r'),
  ('public', 'employee_scheme', 'r'),
  ('public', 'employee_targets', 'r'),
  ('public', 'employee_tiers', 'r'),
  ('public', 'employee_wallet_balances', 'v'),
  ('public', 'employee_wallet_transactions', 'r'),
  ('public', 'employees', 'r'),
  ('public', 'external_deductions', 'r'),
  ('public', 'finance_transactions', 'r'),
  ('public', 'hr_performance_reviews', 'r'),
  ('public', 'leave_balances', 'v'),
  ('public', 'leave_ledger', 'r'),
  ('public', 'leave_policies', 'r'),
  ('public', 'leave_requests', 'r'),
  ('public', 'leave_requests_archived_20260503', 'r'),
  ('public', 'leave_types', 'r'),
  ('public', 'locked_months', 'r'),
  ('public', 'maintenance_invoice_items', 'r'),
  ('public', 'maintenance_invoices', 'r'),
  ('public', 'maintenance_logs', 'r'),
  ('public', 'maintenance_parts', 'r'),
  ('public', 'mv_rider_daily_performance', 'v'),
  ('public', 'order_import_batches', 'r'),
  ('public', 'pl_records', 'r'),
  ('public', 'platform_accounts', 'r'),
  ('public', 'positions', 'r'),
  ('public', 'pricing_rules', 'r'),
  ('public', 'profiles', 'r'),
  ('public', 'public_holidays', 'r'),
  ('public', 'rental_violation_charges', 'r'),
  ('public', 'roles', 'r'),
  ('public', 'salary_drafts', 'r'),
  ('public', 'salary_month_snapshots', 'r'),
  ('public', 'salary_records', 'r'),
  ('public', 'salary_scheme_tiers', 'r'),
  ('public', 'salary_schemes', 'r'),
  ('public', 'salary_slip_templates', 'r'),
  ('public', 'salary_tiers', 'r'),
  ('public', 'scheme_month_snapshots', 'r'),
  ('public', 'spare_parts', 'r'),
  ('public', 'supervisor_employee_assignments', 'r'),
  ('public', 'system_settings', 'r'),
  ('public', 'telegram_actor_mappings', 'r'),
  ('public', 'telegram_alert_deliveries', 'r'),
  ('public', 'telegram_bot_activity', 'r'),
  ('public', 'telegram_campaign_recipients', 'r'),
  ('public', 'telegram_data_campaigns', 'r'),
  ('public', 'telegram_delivery_attempts', 'r'),
  ('public', 'telegram_delivery_log', 'r'),
  ('public', 'telegram_link_challenges', 'r'),
  ('public', 'telegram_notification_logs', 'r'),
  ('public', 'telegram_operations_alert_config', 'r'),
  ('public', 'telegram_pending_fuel_imports', 'r'),
  ('public', 'telegram_rider_requests', 'r'),
  ('public', 'telegram_salary_slip_deliveries', 'r'),
  ('public', 'telegram_settings', 'r'),
  ('public', 'telegram_violation_acknowledgements', 'r'),
  ('public', 'trade_registers', 'r'),
  ('public', 'treasury_accounts', 'r'),
  ('public', 'treasury_categories', 'r'),
  ('public', 'treasury_transactions', 'r'),
  ('public', 'user_permissions', 'r'),
  ('public', 'user_roles', 'r'),
  ('public', 'v_rider_daily_performance', 'v'),
  ('public', 'v_rider_daily_platform_orders', 'v'),
  ('public', 'v_rider_monthly_performance', 'v'),
  ('public', 'vehicle_assignments', 'r'),
  ('public', 'vehicle_documents', 'r'),
  ('public', 'vehicle_mileage', 'r'),
  ('public', 'vehicle_mileage_daily', 'r'),
  ('public', 'vehicle_rental_assignments', 'r'),
  ('public', 'vehicles', 'r'),
  ('public', 'violation_review_queue', 'r');

create temporary table expected_table_acl (
  schema_name text not null,
  relation_name text not null,
  role_name text not null,
  privilege_type text not null,
  primary key (schema_name, relation_name, role_name, privilege_type)
) on commit drop;

insert into expected_table_acl values
  ('public', 'account_assignments', 'authenticated', 'INSERT'),
  ('public', 'account_assignments', 'authenticated', 'SELECT'),
  ('public', 'account_assignments', 'authenticated', 'UPDATE'),
  ('public', 'admin_action_log', 'authenticated', 'INSERT'),
  ('public', 'admin_action_log', 'authenticated', 'SELECT'),
  ('public', 'admin_action_log', 'service_role', 'INSERT'),
  ('public', 'advance_installments', 'authenticated', 'DELETE'),
  ('public', 'advance_installments', 'authenticated', 'INSERT'),
  ('public', 'advance_installments', 'authenticated', 'SELECT'),
  ('public', 'advance_installments', 'authenticated', 'UPDATE'),
  ('public', 'advances', 'authenticated', 'DELETE'),
  ('public', 'advances', 'authenticated', 'INSERT'),
  ('public', 'advances', 'authenticated', 'SELECT'),
  ('public', 'advances', 'authenticated', 'UPDATE'),
  ('public', 'alerts', 'authenticated', 'DELETE'),
  ('public', 'alerts', 'authenticated', 'INSERT'),
  ('public', 'alerts', 'authenticated', 'SELECT'),
  ('public', 'alerts', 'authenticated', 'UPDATE'),
  ('public', 'app_hybrid_rules', 'authenticated', 'DELETE'),
  ('public', 'app_hybrid_rules', 'authenticated', 'INSERT'),
  ('public', 'app_hybrid_rules', 'authenticated', 'SELECT'),
  ('public', 'app_hybrid_rules', 'authenticated', 'UPDATE'),
  ('public', 'app_monthly_activations', 'authenticated', 'DELETE'),
  ('public', 'app_monthly_activations', 'authenticated', 'INSERT'),
  ('public', 'app_monthly_activations', 'authenticated', 'SELECT'),
  ('public', 'app_monthly_activations', 'authenticated', 'UPDATE'),
  ('public', 'app_targets', 'authenticated', 'DELETE'),
  ('public', 'app_targets', 'authenticated', 'INSERT'),
  ('public', 'app_targets', 'authenticated', 'SELECT'),
  ('public', 'app_targets', 'authenticated', 'UPDATE'),
  ('public', 'apps', 'authenticated', 'DELETE'),
  ('public', 'apps', 'authenticated', 'INSERT'),
  ('public', 'apps', 'authenticated', 'SELECT'),
  ('public', 'apps', 'authenticated', 'UPDATE'),
  ('public', 'attendance', 'authenticated', 'DELETE'),
  ('public', 'attendance', 'authenticated', 'INSERT'),
  ('public', 'attendance', 'authenticated', 'SELECT'),
  ('public', 'attendance', 'authenticated', 'UPDATE'),
  ('public', 'attendance', 'service_role', 'SELECT'),
  ('public', 'attendance_status_configs', 'authenticated', 'DELETE'),
  ('public', 'attendance_status_configs', 'authenticated', 'INSERT'),
  ('public', 'attendance_status_configs', 'authenticated', 'SELECT'),
  ('public', 'attendance_status_configs', 'authenticated', 'UPDATE'),
  ('public', 'audit_log', 'authenticated', 'INSERT'),
  ('public', 'audit_log', 'authenticated', 'SELECT'),
  ('public', 'commercial_records', 'authenticated', 'DELETE'),
  ('public', 'commercial_records', 'authenticated', 'INSERT'),
  ('public', 'commercial_records', 'authenticated', 'SELECT'),
  ('public', 'commercial_records', 'authenticated', 'UPDATE'),
  ('public', 'daily_orders', 'authenticated', 'DELETE'),
  ('public', 'daily_orders', 'authenticated', 'INSERT'),
  ('public', 'daily_orders', 'authenticated', 'SELECT'),
  ('public', 'daily_orders', 'authenticated', 'UPDATE'),
  ('public', 'daily_orders', 'service_role', 'SELECT'),
  ('public', 'daily_shifts', 'authenticated', 'DELETE'),
  ('public', 'daily_shifts', 'authenticated', 'INSERT'),
  ('public', 'daily_shifts', 'authenticated', 'SELECT'),
  ('public', 'daily_shifts', 'authenticated', 'UPDATE'),
  -- Production incident 2026-09-20: salary month calculation reads this table
  -- before entering the SECURITY DEFINER per-employee calculation.
  ('public', 'daily_shifts', 'service_role', 'SELECT'),
  ('public', 'departments', 'authenticated', 'DELETE'),
  ('public', 'departments', 'authenticated', 'INSERT'),
  ('public', 'departments', 'authenticated', 'SELECT'),
  ('public', 'departments', 'authenticated', 'UPDATE'),
  ('public', 'edge_rate_limits', 'service_role', 'INSERT'),
  ('public', 'edge_rate_limits', 'service_role', 'SELECT'),
  ('public', 'edge_rate_limits', 'service_role', 'UPDATE'),
  ('public', 'employee_apps', 'authenticated', 'DELETE'),
  ('public', 'employee_apps', 'authenticated', 'INSERT'),
  ('public', 'employee_apps', 'authenticated', 'SELECT'),
  ('public', 'employee_apps', 'authenticated', 'UPDATE'),
  ('public', 'employee_apps', 'service_role', 'SELECT'),
  ('public', 'employee_roles', 'authenticated', 'DELETE'),
  ('public', 'employee_roles', 'authenticated', 'INSERT'),
  ('public', 'employee_roles', 'authenticated', 'SELECT'),
  ('public', 'employee_roles', 'authenticated', 'UPDATE'),
  ('public', 'employee_scheme', 'authenticated', 'DELETE'),
  ('public', 'employee_scheme', 'authenticated', 'INSERT'),
  ('public', 'employee_scheme', 'authenticated', 'SELECT'),
  ('public', 'employee_scheme', 'authenticated', 'UPDATE'),
  ('public', 'employee_targets', 'authenticated', 'DELETE'),
  ('public', 'employee_targets', 'authenticated', 'INSERT'),
  ('public', 'employee_targets', 'authenticated', 'SELECT'),
  ('public', 'employee_targets', 'authenticated', 'UPDATE'),
  ('public', 'employee_tiers', 'authenticated', 'DELETE'),
  ('public', 'employee_tiers', 'authenticated', 'INSERT'),
  ('public', 'employee_tiers', 'authenticated', 'SELECT'),
  ('public', 'employee_tiers', 'authenticated', 'UPDATE'),
  ('public', 'employee_wallet_balances', 'authenticated', 'SELECT'),
  ('public', 'employee_wallet_transactions', 'authenticated', 'DELETE'),
  ('public', 'employee_wallet_transactions', 'authenticated', 'INSERT'),
  ('public', 'employee_wallet_transactions', 'authenticated', 'SELECT'),
  ('public', 'employee_wallet_transactions', 'authenticated', 'UPDATE'),
  ('public', 'employees', 'authenticated', 'DELETE'),
  ('public', 'employees', 'authenticated', 'INSERT'),
  ('public', 'employees', 'authenticated', 'SELECT'),
  ('public', 'employees', 'authenticated', 'UPDATE'),
  ('public', 'employees', 'service_role', 'SELECT'),
  ('public', 'external_deductions', 'authenticated', 'DELETE'),
  ('public', 'external_deductions', 'authenticated', 'INSERT'),
  ('public', 'external_deductions', 'authenticated', 'SELECT'),
  ('public', 'external_deductions', 'authenticated', 'UPDATE'),
  ('public', 'external_deductions', 'service_role', 'SELECT'),
  ('public', 'finance_transactions', 'authenticated', 'DELETE'),
  ('public', 'finance_transactions', 'authenticated', 'INSERT'),
  ('public', 'finance_transactions', 'authenticated', 'SELECT'),
  ('public', 'finance_transactions', 'authenticated', 'UPDATE'),
  ('public', 'finance_transactions', 'service_role', 'SELECT'),
  ('public', 'hr_performance_reviews', 'service_role', 'SELECT'),
  ('public', 'leave_ledger', 'authenticated', 'INSERT'),
  ('public', 'leave_ledger', 'authenticated', 'SELECT'),
  ('public', 'leave_policies', 'authenticated', 'DELETE'),
  ('public', 'leave_policies', 'authenticated', 'INSERT'),
  ('public', 'leave_policies', 'authenticated', 'SELECT'),
  ('public', 'leave_policies', 'authenticated', 'UPDATE'),
  ('public', 'leave_requests', 'authenticated', 'DELETE'),
  ('public', 'leave_requests', 'authenticated', 'INSERT'),
  ('public', 'leave_requests', 'authenticated', 'SELECT'),
  ('public', 'leave_requests', 'authenticated', 'UPDATE'),
  ('public', 'leave_types', 'authenticated', 'DELETE'),
  ('public', 'leave_types', 'authenticated', 'INSERT'),
  ('public', 'leave_types', 'authenticated', 'SELECT'),
  ('public', 'leave_types', 'authenticated', 'UPDATE'),
  ('public', 'locked_months', 'authenticated', 'DELETE'),
  ('public', 'locked_months', 'authenticated', 'INSERT'),
  ('public', 'locked_months', 'authenticated', 'SELECT'),
  ('public', 'locked_months', 'authenticated', 'UPDATE'),
  ('public', 'maintenance_invoice_items', 'authenticated', 'DELETE'),
  ('public', 'maintenance_invoice_items', 'authenticated', 'INSERT'),
  ('public', 'maintenance_invoice_items', 'authenticated', 'SELECT'),
  ('public', 'maintenance_invoices', 'authenticated', 'DELETE'),
  ('public', 'maintenance_invoices', 'authenticated', 'INSERT'),
  ('public', 'maintenance_invoices', 'authenticated', 'SELECT'),
  ('public', 'maintenance_invoices', 'authenticated', 'UPDATE'),
  ('public', 'maintenance_logs', 'authenticated', 'DELETE'),
  ('public', 'maintenance_logs', 'authenticated', 'INSERT'),
  ('public', 'maintenance_logs', 'authenticated', 'SELECT'),
  ('public', 'maintenance_logs', 'authenticated', 'UPDATE'),
  ('public', 'maintenance_logs', 'service_role', 'SELECT'),
  ('public', 'maintenance_parts', 'authenticated', 'DELETE'),
  ('public', 'maintenance_parts', 'authenticated', 'INSERT'),
  ('public', 'maintenance_parts', 'authenticated', 'SELECT'),
  ('public', 'maintenance_parts', 'authenticated', 'UPDATE'),
  ('public', 'mv_rider_daily_performance', 'service_role', 'SELECT'),
  ('public', 'order_import_batches', 'authenticated', 'DELETE'),
  ('public', 'order_import_batches', 'authenticated', 'INSERT'),
  ('public', 'order_import_batches', 'authenticated', 'SELECT'),
  ('public', 'order_import_batches', 'authenticated', 'UPDATE'),
  ('public', 'pl_records', 'authenticated', 'DELETE'),
  ('public', 'pl_records', 'authenticated', 'INSERT'),
  ('public', 'pl_records', 'authenticated', 'SELECT'),
  ('public', 'pl_records', 'authenticated', 'UPDATE'),
  ('public', 'platform_accounts', 'authenticated', 'DELETE'),
  ('public', 'platform_accounts', 'authenticated', 'INSERT'),
  ('public', 'platform_accounts', 'authenticated', 'SELECT'),
  ('public', 'platform_accounts', 'authenticated', 'UPDATE'),
  ('public', 'positions', 'authenticated', 'DELETE'),
  ('public', 'positions', 'authenticated', 'INSERT'),
  ('public', 'positions', 'authenticated', 'SELECT'),
  ('public', 'positions', 'authenticated', 'UPDATE'),
  ('public', 'pricing_rules', 'authenticated', 'DELETE'),
  ('public', 'pricing_rules', 'authenticated', 'INSERT'),
  ('public', 'pricing_rules', 'authenticated', 'SELECT'),
  ('public', 'pricing_rules', 'authenticated', 'UPDATE'),
  ('public', 'profiles', 'authenticated', 'DELETE'),
  ('public', 'profiles', 'authenticated', 'INSERT'),
  ('public', 'profiles', 'authenticated', 'SELECT'),
  ('public', 'profiles', 'authenticated', 'UPDATE'),
  ('public', 'profiles', 'service_role', 'SELECT'),
  ('public', 'profiles', 'service_role', 'UPDATE'),
  ('public', 'public_holidays', 'authenticated', 'DELETE'),
  ('public', 'public_holidays', 'authenticated', 'INSERT'),
  ('public', 'public_holidays', 'authenticated', 'SELECT'),
  ('public', 'public_holidays', 'authenticated', 'UPDATE'),
  ('public', 'rental_violation_charges', 'authenticated', 'DELETE'),
  ('public', 'rental_violation_charges', 'authenticated', 'INSERT'),
  ('public', 'rental_violation_charges', 'authenticated', 'SELECT'),
  ('public', 'rental_violation_charges', 'authenticated', 'UPDATE'),
  ('public', 'rental_violation_charges', 'service_role', 'DELETE'),
  ('public', 'rental_violation_charges', 'service_role', 'INSERT'),
  ('public', 'rental_violation_charges', 'service_role', 'SELECT'),
  ('public', 'rental_violation_charges', 'service_role', 'UPDATE'),
  ('public', 'roles', 'authenticated', 'DELETE'),
  ('public', 'roles', 'authenticated', 'INSERT'),
  ('public', 'roles', 'authenticated', 'SELECT'),
  ('public', 'roles', 'authenticated', 'UPDATE'),
  ('public', 'salary_drafts', 'authenticated', 'DELETE'),
  ('public', 'salary_drafts', 'authenticated', 'INSERT'),
  ('public', 'salary_drafts', 'authenticated', 'SELECT'),
  ('public', 'salary_drafts', 'authenticated', 'UPDATE'),
  ('public', 'salary_month_snapshots', 'authenticated', 'DELETE'),
  ('public', 'salary_month_snapshots', 'authenticated', 'INSERT'),
  ('public', 'salary_month_snapshots', 'authenticated', 'SELECT'),
  ('public', 'salary_month_snapshots', 'authenticated', 'UPDATE'),
  ('public', 'salary_records', 'authenticated', 'DELETE'),
  ('public', 'salary_records', 'authenticated', 'INSERT'),
  ('public', 'salary_records', 'authenticated', 'SELECT'),
  ('public', 'salary_records', 'authenticated', 'UPDATE'),
  ('public', 'salary_records', 'service_role', 'SELECT'),
  ('public', 'salary_scheme_tiers', 'authenticated', 'DELETE'),
  ('public', 'salary_scheme_tiers', 'authenticated', 'INSERT'),
  ('public', 'salary_scheme_tiers', 'authenticated', 'SELECT'),
  ('public', 'salary_scheme_tiers', 'authenticated', 'UPDATE'),
  ('public', 'salary_schemes', 'authenticated', 'DELETE'),
  ('public', 'salary_schemes', 'authenticated', 'INSERT'),
  ('public', 'salary_schemes', 'authenticated', 'SELECT'),
  ('public', 'salary_schemes', 'authenticated', 'UPDATE'),
  ('public', 'salary_slip_templates', 'authenticated', 'DELETE'),
  ('public', 'salary_slip_templates', 'authenticated', 'INSERT'),
  ('public', 'salary_slip_templates', 'authenticated', 'SELECT'),
  ('public', 'salary_slip_templates', 'authenticated', 'UPDATE'),
  ('public', 'salary_tiers', 'authenticated', 'DELETE'),
  ('public', 'salary_tiers', 'authenticated', 'INSERT'),
  ('public', 'salary_tiers', 'authenticated', 'SELECT'),
  ('public', 'salary_tiers', 'authenticated', 'UPDATE'),
  ('public', 'scheme_month_snapshots', 'authenticated', 'DELETE'),
  ('public', 'scheme_month_snapshots', 'authenticated', 'INSERT'),
  ('public', 'scheme_month_snapshots', 'authenticated', 'SELECT'),
  ('public', 'scheme_month_snapshots', 'authenticated', 'UPDATE'),
  ('public', 'spare_parts', 'authenticated', 'DELETE'),
  ('public', 'spare_parts', 'authenticated', 'INSERT'),
  ('public', 'spare_parts', 'authenticated', 'SELECT'),
  ('public', 'spare_parts', 'authenticated', 'UPDATE'),
  ('public', 'supervisor_employee_assignments', 'authenticated', 'DELETE'),
  ('public', 'supervisor_employee_assignments', 'authenticated', 'INSERT'),
  ('public', 'supervisor_employee_assignments', 'authenticated', 'SELECT'),
  ('public', 'supervisor_employee_assignments', 'authenticated', 'UPDATE'),
  ('public', 'system_settings', 'authenticated', 'INSERT'),
  ('public', 'system_settings', 'authenticated', 'SELECT'),
  ('public', 'system_settings', 'authenticated', 'UPDATE'),
  ('public', 'telegram_actor_mappings', 'service_role', 'DELETE'),
  ('public', 'telegram_actor_mappings', 'service_role', 'INSERT'),
  ('public', 'telegram_actor_mappings', 'service_role', 'SELECT'),
  ('public', 'telegram_actor_mappings', 'service_role', 'UPDATE'),
  ('public', 'telegram_alert_deliveries', 'service_role', 'DELETE'),
  ('public', 'telegram_alert_deliveries', 'service_role', 'INSERT'),
  ('public', 'telegram_alert_deliveries', 'service_role', 'SELECT'),
  ('public', 'telegram_alert_deliveries', 'service_role', 'UPDATE'),
  ('public', 'telegram_bot_activity', 'service_role', 'INSERT'),
  ('public', 'telegram_bot_activity', 'service_role', 'SELECT'),
  ('public', 'telegram_campaign_recipients', 'service_role', 'INSERT'),
  ('public', 'telegram_campaign_recipients', 'service_role', 'SELECT'),
  ('public', 'telegram_campaign_recipients', 'service_role', 'UPDATE'),
  ('public', 'telegram_data_campaigns', 'service_role', 'INSERT'),
  ('public', 'telegram_data_campaigns', 'service_role', 'SELECT'),
  ('public', 'telegram_data_campaigns', 'service_role', 'UPDATE'),
  ('public', 'telegram_delivery_attempts', 'service_role', 'DELETE'),
  ('public', 'telegram_delivery_attempts', 'service_role', 'INSERT'),
  ('public', 'telegram_delivery_attempts', 'service_role', 'SELECT'),
  ('public', 'telegram_delivery_attempts', 'service_role', 'UPDATE'),
  ('public', 'telegram_delivery_log', 'service_role', 'DELETE'),
  ('public', 'telegram_delivery_log', 'service_role', 'INSERT'),
  ('public', 'telegram_delivery_log', 'service_role', 'SELECT'),
  ('public', 'telegram_delivery_log', 'service_role', 'UPDATE'),
  ('public', 'telegram_link_challenges', 'service_role', 'DELETE'),
  ('public', 'telegram_link_challenges', 'service_role', 'INSERT'),
  ('public', 'telegram_link_challenges', 'service_role', 'SELECT'),
  ('public', 'telegram_link_challenges', 'service_role', 'UPDATE'),
  ('public', 'telegram_notification_logs', 'service_role', 'INSERT'),
  ('public', 'telegram_notification_logs', 'service_role', 'SELECT'),
  ('public', 'telegram_notification_logs', 'service_role', 'UPDATE'),
  ('public', 'telegram_operations_alert_config', 'service_role', 'DELETE'),
  ('public', 'telegram_operations_alert_config', 'service_role', 'INSERT'),
  ('public', 'telegram_operations_alert_config', 'service_role', 'SELECT'),
  ('public', 'telegram_operations_alert_config', 'service_role', 'UPDATE'),
  ('public', 'telegram_pending_fuel_imports', 'service_role', 'DELETE'),
  ('public', 'telegram_pending_fuel_imports', 'service_role', 'INSERT'),
  ('public', 'telegram_pending_fuel_imports', 'service_role', 'SELECT'),
  ('public', 'telegram_pending_fuel_imports', 'service_role', 'UPDATE'),
  ('public', 'telegram_rider_requests', 'service_role', 'INSERT'),
  ('public', 'telegram_rider_requests', 'service_role', 'SELECT'),
  ('public', 'telegram_rider_requests', 'service_role', 'UPDATE'),
  ('public', 'telegram_salary_slip_deliveries', 'service_role', 'INSERT'),
  ('public', 'telegram_salary_slip_deliveries', 'service_role', 'SELECT'),
  ('public', 'telegram_salary_slip_deliveries', 'service_role', 'UPDATE'),
  ('public', 'telegram_settings', 'service_role', 'INSERT'),
  ('public', 'telegram_settings', 'service_role', 'SELECT'),
  ('public', 'telegram_settings', 'service_role', 'UPDATE'),
  ('public', 'telegram_violation_acknowledgements', 'service_role', 'INSERT'),
  ('public', 'telegram_violation_acknowledgements', 'service_role', 'SELECT'),
  ('public', 'trade_registers', 'authenticated', 'DELETE'),
  ('public', 'trade_registers', 'authenticated', 'INSERT'),
  ('public', 'trade_registers', 'authenticated', 'UPDATE'),
  ('public', 'trade_registers', 'service_role', 'SELECT'),
  ('public', 'treasury_accounts', 'authenticated', 'DELETE'),
  ('public', 'treasury_accounts', 'authenticated', 'INSERT'),
  ('public', 'treasury_accounts', 'authenticated', 'SELECT'),
  ('public', 'treasury_accounts', 'authenticated', 'UPDATE'),
  ('public', 'treasury_categories', 'authenticated', 'DELETE'),
  ('public', 'treasury_categories', 'authenticated', 'INSERT'),
  ('public', 'treasury_categories', 'authenticated', 'SELECT'),
  ('public', 'treasury_categories', 'authenticated', 'UPDATE'),
  ('public', 'treasury_transactions', 'authenticated', 'DELETE'),
  ('public', 'treasury_transactions', 'authenticated', 'INSERT'),
  ('public', 'treasury_transactions', 'authenticated', 'SELECT'),
  ('public', 'treasury_transactions', 'authenticated', 'UPDATE'),
  ('public', 'user_permissions', 'authenticated', 'DELETE'),
  ('public', 'user_permissions', 'authenticated', 'INSERT'),
  ('public', 'user_permissions', 'authenticated', 'SELECT'),
  ('public', 'user_permissions', 'authenticated', 'UPDATE'),
  ('public', 'user_permissions', 'service_role', 'SELECT'),
  ('public', 'user_roles', 'authenticated', 'DELETE'),
  ('public', 'user_roles', 'authenticated', 'INSERT'),
  ('public', 'user_roles', 'authenticated', 'SELECT'),
  ('public', 'user_roles', 'authenticated', 'UPDATE'),
  ('public', 'user_roles', 'service_role', 'DELETE'),
  ('public', 'user_roles', 'service_role', 'INSERT'),
  ('public', 'user_roles', 'service_role', 'SELECT'),
  ('public', 'user_roles', 'service_role', 'UPDATE'),
  ('public', 'v_rider_daily_performance', 'authenticated', 'SELECT'),
  ('public', 'v_rider_daily_performance', 'service_role', 'SELECT'),
  ('public', 'v_rider_daily_platform_orders', 'authenticated', 'SELECT'),
  ('public', 'v_rider_daily_platform_orders', 'service_role', 'SELECT'),
  ('public', 'v_rider_monthly_performance', 'authenticated', 'SELECT'),
  ('public', 'v_rider_monthly_performance', 'service_role', 'SELECT'),
  ('public', 'vehicle_assignments', 'authenticated', 'DELETE'),
  ('public', 'vehicle_assignments', 'authenticated', 'INSERT'),
  ('public', 'vehicle_assignments', 'authenticated', 'SELECT'),
  ('public', 'vehicle_assignments', 'authenticated', 'UPDATE'),
  ('public', 'vehicle_assignments', 'service_role', 'SELECT'),
  ('public', 'vehicle_documents', 'authenticated', 'DELETE'),
  ('public', 'vehicle_documents', 'authenticated', 'INSERT'),
  ('public', 'vehicle_documents', 'authenticated', 'SELECT'),
  ('public', 'vehicle_documents', 'authenticated', 'UPDATE'),
  ('public', 'vehicle_mileage', 'authenticated', 'DELETE'),
  ('public', 'vehicle_mileage', 'authenticated', 'INSERT'),
  ('public', 'vehicle_mileage', 'authenticated', 'SELECT'),
  ('public', 'vehicle_mileage', 'authenticated', 'UPDATE'),
  ('public', 'vehicle_mileage_daily', 'authenticated', 'DELETE'),
  ('public', 'vehicle_mileage_daily', 'authenticated', 'INSERT'),
  ('public', 'vehicle_mileage_daily', 'authenticated', 'SELECT'),
  ('public', 'vehicle_mileage_daily', 'authenticated', 'UPDATE'),
  ('public', 'vehicle_mileage_daily', 'service_role', 'INSERT'),
  ('public', 'vehicle_mileage_daily', 'service_role', 'SELECT'),
  ('public', 'vehicle_mileage_daily', 'service_role', 'UPDATE'),
  ('public', 'vehicle_rental_assignments', 'authenticated', 'DELETE'),
  ('public', 'vehicle_rental_assignments', 'authenticated', 'INSERT'),
  ('public', 'vehicle_rental_assignments', 'authenticated', 'SELECT'),
  ('public', 'vehicle_rental_assignments', 'authenticated', 'UPDATE'),
  ('public', 'vehicle_rental_assignments', 'service_role', 'DELETE'),
  ('public', 'vehicle_rental_assignments', 'service_role', 'INSERT'),
  ('public', 'vehicle_rental_assignments', 'service_role', 'SELECT'),
  ('public', 'vehicle_rental_assignments', 'service_role', 'UPDATE'),
  ('public', 'vehicles', 'authenticated', 'DELETE'),
  ('public', 'vehicles', 'authenticated', 'INSERT'),
  ('public', 'vehicles', 'authenticated', 'SELECT'),
  ('public', 'vehicles', 'authenticated', 'UPDATE'),
  ('public', 'vehicles', 'service_role', 'SELECT'),
  ('public', 'violation_review_queue', 'authenticated', 'DELETE'),
  ('public', 'violation_review_queue', 'authenticated', 'INSERT'),
  ('public', 'violation_review_queue', 'authenticated', 'SELECT'),
  ('public', 'violation_review_queue', 'authenticated', 'UPDATE'),
  ('public', 'violation_review_queue', 'service_role', 'DELETE'),
  ('public', 'violation_review_queue', 'service_role', 'INSERT'),
  ('public', 'violation_review_queue', 'service_role', 'SELECT'),
  ('public', 'violation_review_queue', 'service_role', 'UPDATE');

insert into expected_table_acl (
  schema_name,
  relation_name,
  role_name,
  privilege_type
)
select 'public', 'app_targets', 'service_role', 'SELECT'
where exists (
  select 1
  from supabase_migrations.schema_migrations
  where version = '20260903113612'
);

insert into expected_table_acl (
  schema_name,
  relation_name,
  role_name,
  privilege_type
)
select 'public', 'apps', 'service_role', 'SELECT'
where exists (
  select 1
  from supabase_migrations.schema_migrations
  where version = '20260904162907'
);

insert into expected_table_acl (
  schema_name,
  relation_name,
  role_name,
  privilege_type
)
select 'public', 'leave_balances', 'authenticated', 'SELECT'
where exists (
  select 1
  from supabase_migrations.schema_migrations
  where version = '20260907095515'
);

create temporary table expected_column_acl (
  schema_name text not null,
  relation_name text not null,
  column_name text not null,
  role_name text not null,
  privilege_type text not null,
  primary key (schema_name, relation_name, column_name, role_name, privilege_type)
) on commit drop;

-- Production regression 2026-09-12: login branding returned 401 because the
-- anonymous role lost access when table ACLs were hardened.
insert into expected_column_acl (
  schema_name,
  relation_name,
  column_name,
  role_name,
  privilege_type
)
select 'public', 'system_settings', columns.column_name, 'anon', 'SELECT'
from (values
  ('project_name_ar'),
  ('project_name_en'),
  ('project_subtitle_ar'),
  ('project_subtitle_en'),
  ('logo_url'),
  ('updated_at')
) as columns(column_name)
where exists (
  select 1
  from supabase_migrations.schema_migrations
  where version = '20260912090000'
);

insert into expected_column_acl values
  ('public', 'trade_registers', 'id', 'authenticated', 'SELECT'),
  ('public', 'trade_registers', 'name', 'authenticated', 'SELECT'),
  ('public', 'trade_registers', 'name_en', 'authenticated', 'SELECT'),
  ('public', 'trade_registers', 'cr_number', 'authenticated', 'SELECT'),
  ('public', 'trade_registers', 'notes', 'authenticated', 'SELECT'),
  ('public', 'trade_registers', 'created_at', 'authenticated', 'SELECT'),
  ('public', 'trade_registers', 'mol_establishment_number', 'authenticated', 'SELECT'),
  ('public', 'trade_registers', 'address', 'authenticated', 'SELECT'),
  ('public', 'trade_registers', 'tax_number', 'authenticated', 'SELECT');

select is((select count(*)::integer from expected_relation), 93, 'the reviewed catalog contains all 93 Wasla relations');

with actual as (
  select
    namespace.nspname as schema_name,
    relation.relname as relation_name,
    case when acl.grantee = 0 then 'PUBLIC' else grantee.rolname end as role_name,
    upper(acl.privilege_type) as privilege_type
  from pg_class as relation
  join pg_namespace as namespace on namespace.oid = relation.relnamespace
  join expected_relation as expected
    on expected.schema_name = namespace.nspname
   and expected.relation_name = relation.relname
  cross join lateral aclexplode(relation.relacl) as acl
  left join pg_roles as grantee on grantee.oid = acl.grantee
  where acl.grantee = 0
     or grantee.rolname in ('anon', 'authenticated', 'service_role')
),
difference as (
  (select * from actual except select * from expected_table_acl)
  union all
  (select * from expected_table_acl except select * from actual)
)
select ok(not exists (select 1 from difference), 'direct table ACLs exactly match the reviewed matrix');

with actual as (
  select
    namespace.nspname as schema_name,
    relation.relname as relation_name,
    attribute.attname as column_name,
    case when acl.grantee = 0 then 'PUBLIC' else grantee.rolname end as role_name,
    upper(acl.privilege_type) as privilege_type
  from pg_class as relation
  join pg_namespace as namespace on namespace.oid = relation.relnamespace
  join expected_relation as expected
    on expected.schema_name = namespace.nspname
   and expected.relation_name = relation.relname
  join pg_attribute as attribute on attribute.attrelid = relation.oid
  cross join lateral aclexplode(attribute.attacl) as acl
  left join pg_roles as grantee on grantee.oid = acl.grantee
  where acl.grantee = 0
     or grantee.rolname in ('anon', 'authenticated', 'service_role')
),
difference as (
  (select * from actual except select * from expected_column_acl)
  union all
  (select * from expected_column_acl except select * from actual)
)
select ok(not exists (select 1 from difference), 'direct column ACLs exactly match the reviewed matrix');

select ok(not exists (
  select 1
  from pg_class as relation
  join pg_namespace as namespace on namespace.oid = relation.relnamespace
  join expected_relation as expected on expected.schema_name = namespace.nspname and expected.relation_name = relation.relname
  cross join lateral aclexplode(relation.relacl) as acl
  where acl.grantee = 0
), 'PUBLIC has no direct relation privileges');

select ok(not exists (
  select 1
  from pg_class as relation
  join pg_namespace as namespace on namespace.oid = relation.relnamespace
  join expected_relation as expected on expected.schema_name = namespace.nspname and expected.relation_name = relation.relname
  cross join lateral aclexplode(relation.relacl) as acl
  where acl.grantee = 'anon'::regrole
), 'anon has no direct relation privileges');

select ok(not exists (
  select 1
  from pg_class as relation
  join pg_namespace as namespace on namespace.oid = relation.relnamespace
  join expected_relation as expected on expected.schema_name = namespace.nspname and expected.relation_name = relation.relname
  cross join lateral aclexplode(relation.relacl) as acl
  where acl.grantee = 'authenticated'::regrole
    and upper(acl.privilege_type) in ('TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN')
), 'authenticated has no dangerous relation privileges');

select ok(not exists (
  select 1
  from pg_class as relation
  join pg_namespace as namespace on namespace.oid = relation.relnamespace
  join expected_relation as expected on expected.schema_name = namespace.nspname and expected.relation_name = relation.relname
  cross join lateral aclexplode(relation.relacl) as acl
  where acl.grantee = 'service_role'::regrole
    and upper(acl.privilege_type) in ('TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN')
), 'service_role has no dangerous relation privileges');

select ok(not exists (
  select 1
  from pg_default_acl as defaults
  join pg_roles as owner on owner.oid = defaults.defaclrole
  join pg_namespace as namespace on namespace.oid = defaults.defaclnamespace
  cross join lateral aclexplode(defaults.defaclacl) as acl
  left join pg_roles as grantee on grantee.oid = acl.grantee
  where owner.rolname = 'postgres'
    and namespace.nspname = 'public'
    and defaults.defaclobjtype = 'r'
    and (acl.grantee = 0 or grantee.rolname in ('anon', 'authenticated', 'service_role'))
), 'standard postgres migrations leave no public/client default table ACLs');

with expected(role_name, privilege_type) as (
  select role_name, privilege_type
  from (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
  cross join (values
    ('DELETE'), ('INSERT'), ('MAINTAIN'), ('REFERENCES'),
    ('SELECT'), ('TRIGGER'), ('TRUNCATE'), ('UPDATE')
  ) as privileges(privilege_type)
),
actual as (
  select grantee.rolname as role_name, upper(acl.privilege_type) as privilege_type
  from pg_default_acl as defaults
  join pg_roles as owner on owner.oid = defaults.defaclrole
  join pg_namespace as namespace on namespace.oid = defaults.defaclnamespace
  cross join lateral aclexplode(defaults.defaclacl) as acl
  join pg_roles as grantee on grantee.oid = acl.grantee
  where owner.rolname = 'supabase_admin'
    and namespace.nspname = 'public'
    and defaults.defaclobjtype = 'r'
    and grantee.rolname in ('anon', 'authenticated', 'service_role')
),
difference as (
  (select * from actual except select * from expected)
  union all
  (select * from expected except select * from actual)
)
select ok(not exists (select 1 from difference),
  'MANAGED_PLATFORM_DEFAULT_ACL_RESIDUAL remains present for supabase_admin');

select ok(not exists (
  select 1 from pg_default_acl as defaults
  join pg_roles as owner on owner.oid = defaults.defaclrole
  join pg_namespace as namespace on namespace.oid = defaults.defaclnamespace
  cross join lateral aclexplode(defaults.defaclacl) as acl
  left join pg_roles as grantee on grantee.oid = acl.grantee
  where owner.rolname in ('postgres', 'supabase_admin') and namespace.nspname = 'public'
    and defaults.defaclobjtype = 'r'
    and acl.grantee = 0
), 'neither default ACL grants table privileges to PUBLIC');

select ok(not has_table_privilege('anon', 'public.salary_records', 'TRUNCATE'), 'anon cannot truncate salary records');
select ok(not has_table_privilege('anon', 'public.salary_records', 'TRIGGER'), 'anon cannot create salary-record triggers');
select ok(not has_table_privilege('anon', 'public.salary_records', 'REFERENCES'), 'anon cannot reference salary records');
select ok(not has_table_privilege('anon', 'public.user_permissions', 'SELECT'), 'anon cannot read user permissions');

select ok(not has_table_privilege('authenticated', 'public.salary_records', 'TRUNCATE'), 'authenticated cannot truncate salary records');
select ok(not has_table_privilege('authenticated', 'public.salary_records', 'TRIGGER'), 'authenticated cannot create salary-record triggers');
select ok(not has_table_privilege('authenticated', 'public.salary_records', 'REFERENCES'), 'authenticated cannot reference salary records');
select ok(not has_table_privilege('authenticated', 'public.employees', 'TRUNCATE'), 'authenticated cannot truncate employees');
select ok(not has_table_privilege('authenticated', 'public.employees', 'TRIGGER'), 'authenticated cannot create employee triggers');
select ok(not has_table_privilege('authenticated', 'public.advances', 'TRUNCATE'), 'authenticated cannot truncate advances');
select ok(not has_table_privilege('authenticated', 'public.user_permissions', 'TRUNCATE'), 'authenticated cannot truncate user permissions');

select ok(not has_table_privilege('authenticated', 'public.trade_registers', 'SELECT'), 'authenticated has no table-wide trade-register SELECT');
select is(
  (select count(*)::integer from expected_column_acl where role_name = 'authenticated' and privilege_type = 'SELECT'),
  9,
  'authenticated retains exactly nine reviewed safe trade-register columns'
);
select ok(
  not has_column_privilege('authenticated', 'public.trade_registers', 'employer_iban', 'SELECT')
  and not has_column_privilege('authenticated', 'public.trade_registers', 'employer_bank_code', 'SELECT'),
  'authenticated cannot directly read employer banking columns'
);
select ok(
  not has_table_privilege('anon', 'public.trade_registers', 'SELECT')
  and not has_table_privilege('anon', 'public.trade_registers', 'INSERT')
  and not has_table_privilege('anon', 'public.trade_registers', 'UPDATE')
  and not has_table_privilege('anon', 'public.trade_registers', 'DELETE'),
  'anon has no direct trade-register access'
);

select is(
  (select count(*)::integer from expected_table_acl where role_name = 'service_role'),
  93
    + case when exists (
        select 1
        from supabase_migrations.schema_migrations
        where version = '20260903113612'
      ) then 1 else 0 end
    + case when exists (
        select 1
        from supabase_migrations.schema_migrations
        where version = '20260904162907'
      ) then 1 else 0 end,
  'service_role retains reviewed grants and corrective rider-read grants when present'
);

select ok(
  has_table_privilege('service_role', 'public.apps', 'SELECT') = exists (
    select 1
    from supabase_migrations.schema_migrations
    where version = '20260904162907'
  ),
  'service_role SELECT on public.apps follows the apps ACL migration state'
);
select ok(not has_table_privilege('service_role', 'public.apps', 'INSERT'), 'service_role cannot insert into public.apps');
select ok(not has_table_privilege('service_role', 'public.apps', 'UPDATE'), 'service_role cannot update public.apps');
select ok(not has_table_privilege('service_role', 'public.apps', 'DELETE'), 'service_role cannot delete from public.apps');
select ok(not has_table_privilege('service_role', 'public.apps', 'TRUNCATE'), 'service_role cannot truncate public.apps');
select ok(not has_table_privilege('service_role', 'public.apps', 'REFERENCES'), 'service_role cannot reference public.apps');
select ok(not has_table_privilege('service_role', 'public.apps', 'TRIGGER'), 'service_role cannot create triggers on public.apps');

select ok(
  has_table_privilege('service_role', 'public.app_targets', 'SELECT')
    and has_table_privilege('service_role', 'public.apps', 'SELECT') = exists (
      select 1
      from supabase_migrations.schema_migrations
      where version = '20260904162907'
    )
    and has_table_privilege('service_role', 'public.daily_orders', 'SELECT')
    and has_table_privilege('service_role', 'public.employee_apps', 'SELECT')
    and has_table_privilege('service_role', 'public.employees', 'SELECT'),
  'rider_daily_notification_rows has the complete service-role read dependency contract'
);

select ok(
  not exists (
    select 1
    from pg_class as relation
    join pg_namespace as namespace on namespace.oid = relation.relnamespace
    cross join lateral aclexplode(relation.relacl) as acl
    where namespace.nspname = 'public'
      and relation.relname = 'apps'
      and acl.grantee = 0
  )
    and not exists (
      select 1
      from pg_class as relation
      join pg_namespace as namespace on namespace.oid = relation.relnamespace
      cross join lateral aclexplode(relation.relacl) as acl
      where namespace.nspname = 'public'
        and relation.relname = 'apps'
        and acl.grantee = 'anon'::regrole
    ),
  'public.apps receives no direct PUBLIC or anon grant'
);

select ok(
  not (select prosecdef from pg_proc where oid = 'public.rider_daily_notification_rows(text,date,uuid[])'::regprocedure),
  'rider_daily_notification_rows remains SECURITY INVOKER'
);
select ok(
  has_function_privilege('service_role', 'public.rider_daily_notification_rows(text,date,uuid[])', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.rider_daily_notification_rows(text,date,uuid[])', 'EXECUTE')
    and not has_function_privilege('anon', 'public.rider_daily_notification_rows(text,date,uuid[])', 'EXECUTE'),
  'rider_daily_notification_rows EXECUTE remains limited to service_role'
);

select is(
  (select count(*)::integer
   from pg_class as relation
   join pg_namespace as namespace on namespace.oid = relation.relnamespace
   join expected_relation as expected on expected.schema_name = namespace.nspname and expected.relation_name = relation.relname
   where relation.relkind in ('r', 'p') and relation.relrowsecurity),
  87,
  'all 87 Wasla tables keep RLS enabled'
);

select is(
  (select count(*)::integer
   from pg_policy as policy
   join pg_class as relation on relation.oid = policy.polrelid
   join pg_namespace as namespace on namespace.oid = relation.relnamespace
   join expected_relation as expected on expected.schema_name = namespace.nspname and expected.relation_name = relation.relname),
  254
    -- 20261027120000 splits the maintenance_invoices FOR ALL policy into
    -- INSERT, UPDATE and DELETE policies.
    + case when exists (
        select 1
        from supabase_migrations.schema_migrations
        where version = '20261027120000'
      ) then 2 else 0 end,
  'the corrective migration preserves all 254 RLS policies, plus later split policies when present'
);

select is(
  (select count(*)::integer
   from (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
   cross join (values
     ('DELETE'), ('INSERT'), ('MAINTAIN'), ('REFERENCES'),
     ('SELECT'), ('TRIGGER'), ('TRUNCATE'), ('UPDATE')
   ) as privileges(privilege_type)
   where has_table_privilege(
     roles.role_name,
     'public.acl_postgres_default_probe',
     privileges.privilege_type
   )),
  0,
  'new postgres-owned tables inherit zero of 24 monitored client privileges'
);

select is(
  (select count(*)::integer
   from (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
   cross join (values
     ('DELETE'), ('INSERT'), ('MAINTAIN'), ('REFERENCES'),
     ('SELECT'), ('TRIGGER'), ('TRUNCATE'), ('UPDATE')
   ) as privileges(privilege_type)
   where has_table_privilege(
     roles.role_name,
     'public.acl_supabase_admin_default_probe',
     privileges.privilege_type
   )),
  24,
  'isolated supabase_admin probe documents the expected unremediated managed-platform residual'
);

select * from finish();
rollback;

drop table public.acl_postgres_default_probe;
\connect postgres supabase_admin
drop table public.acl_supabase_admin_default_probe;
\connect postgres postgres
