# EXECUTION ORDER AUDIT — Fifth Pass

## Method
Static statement-order simulation across baseline files `001`–`008`, tracking created types, tables, and FK targets before each `CREATE TABLE` / `ALTER TABLE` FK statement.

## Initial Findings (pre-repair)

| Object | Dependency | Definition file | Dependency file | Exists before use |
|--------|------------|-----------------|-----------------|-------------------|
| user_roles.role_id | public.roles(id) | 002 | 002 (after user_roles) | **NO** |
| employee_roles.employee_id | public.employees(id) | 002 | 003 | **NO** |
| employee_apps.app_id | public.apps(id) | 003 | 003 (after employee_apps) | **NO** |
| apps.scheme_id | public.salary_schemes(id) | 003 | 005 | **NO** |
| daily_orders.import_batch_id | public.order_import_batches(id) | 003 | 003 (after daily_orders) | **NO** |
| maintenance_parts.maintenance_log_id | public.maintenance_logs(id) | 004 | missing | **NO** |
| maintenance_invoice_items.spare_part_id | public.spare_parts(id) | 004 | 004 (after items) | **NO** |
| violation_review_queue.transferred_deduction_id | public.external_deductions(id) | 004 | 005 | **NO** |

## Repairs Applied

### 002_auth_permissions.sql
- Created `public.roles` **before** `public.user_roles`.
- Moved `user_roles_role_id_fkey` to `ALTER TABLE` after both tables exist.
- Removed `employee_roles` (moved to 003).

### 003_operations.sql
- Added `employee_roles` immediately after `employees`.
- Created `apps` before `employee_apps`; removed inline `scheme_id` FK (deferred to 005).
- Moved `order_import_batches` before `daily_orders`.

### 004_fleet.sql
- Added missing `public.maintenance_logs` table (from `20260328221000_fleet_maintenance_logs_and_parts.sql`).
- Reordered: `maintenance_invoices` → `spare_parts` → `maintenance_invoice_items` → `maintenance_logs` → `maintenance_parts`.
- Removed inline `transferred_deduction_id` FK from `violation_review_queue` (deferred to 005).

### 005_finance_payroll.sql
- Added deferred FK section:
  - `apps.scheme_id` → `salary_schemes(id)`
  - `violation_review_queue.transferred_deduction_id` → `external_deductions(id)`

## Post-Repair Result

| Metric | Count |
|--------|------:|
| Invalid FK forward references | **0** |
| Missing type references | **0** |
| Missing table references | **0** |
| Missing function references (DDL pass) | **0** |

Function bodies in `006` were not regenerated; separate function dependency review in `archive/STATIC_EXECUTION_AUDIT.md`.

**STATIC VALIDATION ONLY — EXECUTABILITY NOT PROVEN.**
