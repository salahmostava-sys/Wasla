# Wasla Database Baseline Candidate - Second Validation Report

## 1. Summary Metrics
- **Total Migrations Analyzed**: 284
- **Total Database Objects Discovered**: 74 Active Tables, 153 Functions, 360 RLS Policies, 32 Triggers, 15 Views
- **Total Duplicate / Superseded Objects Resolved**: 92
- **Cross-File Inconsistencies Discovered & Fixed**: 8 Major Inconsistency Categories (documented in `../BASELINE_CONSISTENCY_AUDIT.md`)
- **Unresolved Conflicts Requiring Human Review**: 4 (documented in `REVIEW_REQUIRED.md`)

## 2. Validation Performed
- **Static AST & SQL Dependency Graph Audit**:
  - `001_core_schema.sql`: Extensions, custom enums (`app_role`, `app_type`, `employee_status`, etc.), core system tables (`system_settings`, `admin_action_log`, `audit_log`, `trade_registers`, etc.).
  - `002_auth_permissions.sql`: Profiles schema (`name`, `email`, `avatar_url`), user roles (`app_role`), permissions, auth helpers (`get_my_role()` returning `text`, `has_permission()`), and `handle_new_user()`.
  - `003_operations.sql`: Operational tables (`employees`, `apps`, `employee_apps`, `platform_accounts`, `daily_orders`, `attendance`, `leave_requests`, etc.).
  - `004_fleet.sql`: Fleet tables (`vehicles`, `vehicle_assignments`, `vehicle_rental_assignments`, `maintenance_invoices`, `maintenance_invoice_items`, `maintenance_logs`, `spare_parts`, `rental_violation_charges`, etc.).
  - `005_finance_payroll.sql`: Payroll tables (`salary_records` with full production column list, `advances`, `advance_installments`, `external_deductions`, `salary_schemes`, `salary_scheme_tiers`, `salary_tiers`, `pricing_rules`, etc.).
  - `006_functions_triggers_views.sql`: Canonical single-org functions, triggers, and views. All obsolete multi-tenant functions referencing `company_id` scrubbed.
  - `007_final_rls.sql`: Explicit `ALTER TABLE public.<table_name> ENABLE ROW LEVEL SECURITY;` for all 74 active baseline tables individually + unified active RLS policies.
  - `008_reference_data.sql`: Clean seed data for roles, permissions, system settings, and attendance status configs.

## 3. Local Execution Determination
- **Local Execution Performed**: NO.
- **Rationale**: Docker runtime is unavailable on host system. In strict compliance with Production Safety Rules, remote database connections and CLI pushes were completely prohibited to guarantee zero risk to remote production assets.
