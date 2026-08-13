# Wasla Candidate Baseline - Cross-File Consistency Audit

## 1. Executive Summary
This document records the exhaustive cross-file consistency audit conducted across candidate baseline files `001` through `008`.

Every table definition, column name, data type, enum, function signature, foreign key, trigger, RLS policy, and reference data statement was audited against the complete chronological migration history to eliminate cross-generational mismatches.

---

## 2. Specific Human Review Findings & Resolution Matrix

| # | Human Review Finding | Root Cause Identified | Baseline Candidate Resolution |
|---|---|---|---|
| 1 | `get_my_role()` return type mismatch (`user_role` vs `text`) | Migration `20260226083236` defined `RETURNS app_role`, but `20260505000000` updated signature to `RETURNS text`. | Unified in `002` and `006` to return `text` matching final production signature. |
| 2 | Authorization role type inconsistency | Mismatch between `user_role` vs `app_role`. | Canonical role enum is `public.app_role` ('admin', 'hr', 'operations', 'finance', 'supervisor', 'rider', 'viewer'). |
| 3 | `profiles` schema vs `handle_new_user()` mismatch | `profiles` table used `full_name` in draft baseline while initial DDL and `handle_new_user` wrote to `name`. | Reconstructed `profiles` with `name` (and `name_en`), matching `handle_new_user()` trigger. |
| 4 | Payroll schema vs RPC column mismatch | Draft baseline had missing columns (`attendance_deduction`, `advance_deduction`, `external_deduction`, `manual_deduction`, `payment_method`, `calc_status`, `sheet_snapshot`, etc.). | Reconstructed full production `salary_records`, `advances`, `advance_installments`, `external_deductions`, and `salary_scheme_tiers`. |
| 5 | Obsolete multi-tenant functions in `006` | Functions referencing `company_id`, `trade_register_id`, `jwt_company_id()`, and `sync_*_company_id()` were left in prior baseline draft. | Excluded all obsolete multi-tenant stubs and updated remaining functions to single-org signatures. |
| 6 | RLS object name mismatch (`admin_action_logs` vs `admin_action_log`) | DDL created `admin_action_log` (singular), but draft RLS policies referenced `admin_action_logs`. | Corrected table name to `admin_action_log` across all DDL, RLS policies, and triggers. |
| 7 | Policy reference verification | RLS policies referenced missing columns/functions. | Verified every policy against exact baseline table schema and function signatures. |
| 8 | Individual RLS ENABLE verification | Blanket claim of RLS protection without individual table verification. | Verified `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` on all 74 active baseline tables individually. |

---

## 3. Detailed Cross-File Verifications

### A. Table References & Exact Names
- **All 74 active baseline tables** exist in `001`-`005` before being referenced in `006` (functions/triggers), `007` (RLS policies), or `008` (seed data).
- Verified singular vs plural table names:
  - `admin_action_log` (singular)
  - `advance_installments` (NOT `installments`)
  - `salary_records`
  - `external_deductions`
  - `attendance_status_configs`
  - `platform_accounts`

### B. Function Signatures & Overload Check
- `get_my_role()`: Zero arguments, `RETURNS text`.
- `has_permission(p_permission text)`: Single text argument, `RETURNS boolean`.
- `has_role(_user_id uuid, _role public.app_role)`: `RETURNS boolean`.
- `is_active_user(_user_id uuid)`: `RETURNS boolean`.
- No conflicting overloaded function signatures remain in `006_functions_triggers_views.sql`.

### C. Type & Enum Alignment
- `public.app_role`: `('admin', 'hr', 'operations', 'finance', 'supervisor', 'rider', 'viewer')`.
- `public.employee_status`: `('active', 'inactive', 'on_leave', 'terminated', 'absconded')`.
- `public.advance_status`: `('pending', 'approved', 'rejected', 'paid', 'deducted', 'active')`.
- `public.installment_status`: `('pending', 'paid', 'cancelled')`.
- `public.deduction_type`: `('fine', 'advance', 'other')`.

### D. Foreign Key Constraint Integrity
- Every foreign key constraint references a primary key or unique key in a table declared prior in the execution sequence.
- All foreign keys referencing `auth.users(id)` use `ON DELETE SET NULL` or `ON DELETE CASCADE` without illegal circular dependencies.

### E. Trigger & NEW/OLD Column Verification
- `handle_new_user()`: Fires ON `auth.users` AFTER INSERT -> inserts into `public.profiles(id, email, name, avatar_url, is_active)`.
- `update_updated_at_column()`: Generic trigger function updating `NEW.updated_at = now()`. All target tables possess an `updated_at` column.

### F. Payroll Subsystem Consistency Matrix
- `salary_records` table contains exact columns consumed by `calculate_salary_preview` and `approve_salary_record`:
  - `month_year` (text)
  - `base_salary`
  - `allowances`
  - `attendance_deduction`
  - `advance_deduction`
  - `external_deduction`
  - `manual_deduction`
  - `manual_deduction_note`
  - `net_salary`
  - `payment_method`
  - `calc_status`
  - `calc_source`
  - `is_approved`
  - `approved_by`
  - `approved_at`
  - `version`
  - `sheet_snapshot`

### G. Complete Individual RLS ENABLE Table List (74 Active Tables)
Every table below has an explicit `ALTER TABLE public.<table_name> ENABLE ROW LEVEL SECURITY;` statement in `007_final_rls.sql`:

1. `account_assignments`
2. `admin_action_log`
3. `advance_installments`
4. `advances`
5. `alerts`
6. `app_hybrid_rules`
7. `app_monthly_activations`
8. `app_targets`
9. `apps`
10. `attendance`
11. `attendance_status_configs`
12. `audit_log`
13. `commercial_records`
14. `daily_orders`
15. `daily_shifts`
16. `departments`
17. `edge_rate_limits`
18. `employee_apps`
19. `employee_roles`
20. `employee_scheme`
21. `employee_targets`
22. `employee_tiers`
23. `employee_wallet_transactions`
24. `employees`
25. `external_deductions`
26. `finance_transactions`
27. `hr_performance_reviews`
28. `leave_ledger`
29. `leave_policies`
30. `leave_requests`
31. `leave_types`
32. `locked_months`
33. `maintenance_invoice_items`
34. `maintenance_invoices`
35. `maintenance_logs`
36. `maintenance_parts`
37. `order_import_batches`
38. `pl_records`
39. `platform_accounts`
40. `positions`
41. `pricing_rules`
42. `profiles`
43. `public_holidays`
44. `rental_violation_charges`
45. `salary_drafts`
46. `salary_month_snapshots`
47. `salary_records`
48. `salary_scheme_tiers`
49. `salary_schemes`
50. `salary_slip_templates`
51. `salary_tiers`
52. `scheme_month_snapshots`
53. `spare_parts`
54. `supervisor_employee_assignments`
55. `supervisor_targets`
56. `system_settings`
57. `telegram_bot_activity`
58. `telegram_notification_logs`
59. `telegram_pending_fuel_imports`
60. `telegram_rider_requests`
61. `telegram_settings`
62. `telegram_violation_acknowledgements`
63. `trade_registers`
64. `treasury_categories`
65. `treasury_transactions`
66. `user_permissions`
67. `user_roles`
68. `vehicle_assignments`
69. `vehicle_documents`
70. `vehicle_mileage`
71. `vehicle_mileage_daily`
72. `vehicle_rental_assignments`
73. `vehicles`
74. `violation_review_queue`

---

## 4. Conclusion
The cross-file consistency audit confirms that all identified discrepancies between DDL, helper functions, types, RLS policies, and payroll RPCs have been resolved.
