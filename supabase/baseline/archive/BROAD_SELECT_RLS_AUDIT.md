# Broad SELECT RLS Audit (Static Review)

**Scope:** Read-only security intent audit of `supabase/baseline/007_final_rls.sql`  
**Date:** 2026-08-12  
**Branch:** `database-baseline`  
**Method:** Static review of effective SELECT policies only. No SQL executed. No changes to `007_final_rls.sql` or production migrations.

## Simplification rule

A policy is in scope when its boolean expression is **logically equivalent to** `is_active_user(auth.uid())` for any authenticated active user, including via:

- Pure check: `USING (is_active_user(auth.uid()))`
- Dead privileged branch: `(privileged_condition) OR is_active_user(auth.uid())`
- Absorbing admin branch: `(is_active_user AND has_role(...)) OR is_active_user(auth.uid())` → `is_active_user(auth.uid())`
- Role tail: `(has_role(...) OR is_active_user(auth.uid()))` → any active user passes via the final disjunct

Policies that require **additional** constraints (`employee_in_my_company`, `has_permission`, `auth.uid() = user_id`, etc.) without a bare `OR is_active_user(...)` tail are **out of scope**.

## Out of scope (not broad)

| Table | Reason |
| --- | --- |
| `locked_months` | Remediated in baseline: admin/finance only (no `OR is_active_user` tail) |
| `vehicle_mileage` | Remediated in baseline: admin/operations only |
| `app_hybrid_rules` | `is_active_user AND (has_permission apps/salaries view)` |
| `app_monthly_activations` | `is_active_user AND (has_permission ...)` |
| `daily_shifts` | `is_active_user AND employee_in_my_company AND has_permission orders view` |
| `employee_tiers` | Role or explicit `user_permissions.can_view` required |
| `salary_month_snapshots` | admin/finance only |
| `salary_slip_templates` | admin/finance/operations only |
| Most financial/HR tables | Company scope + role or permission gates |

---

## Priority tables (requested)

### `salary_schemes`

| Field | Value |
| --- | --- |
| **Policy** | `unified_select_policy` |
| **Exact expression** | `((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500_fix_all_remaining_rls.sql` (OR-tail regression); originally `20260320000002_rls_comprehensive_fix.sql` (`Active users can view salary_schemes`); reaffirmed `20260320100000_restrict_pii_rls.sql` comment *"SALARY SCHEMES (non-sensitive, keep broad)"* |
| **Data sensitivity** | **Medium–high.** Scheme names, target orders, bonus amounts, scheme type. Marked sensitive in `docs/SUPABASE_USAGE_CLASSIFICATION.md`. No employee PII, but compensation structure metadata. |
| **All active users intentional?** | **Yes** — explicit security-review comment keeps broad read while PII tables were tightened. |
| **Classification** | **A. INTENTIONALLY BROAD** |

### `salary_scheme_tiers`

| Field | Value |
| --- | --- |
| **Policy** | `unified_select_policy` |
| **Exact expression** | `((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500_fix_all_remaining_rls.sql`; originally `20260320000002_rls_comprehensive_fix.sql` (`Active users can view salary_scheme_tiers`) |
| **Data sensitivity** | **High.** Per-tier `price_per_order`, order bands — direct payroll calculation inputs. Marked sensitive in usage classification. |
| **All active users intentional?** | **Yes** — same broad-read pattern as `salary_schemes`; never restricted in `restrict_pii` pass. |
| **Classification** | **C. NEEDS HUMAN PRODUCT DECISION** — intentional in migrations, but rate data exposure to every active account (including `viewer`) may exceed current product/security expectations. |

### `salary_tiers`

| Field | Value |
| --- | --- |
| **Policy** | `unified_select_policy` |
| **Exact expression** | `(has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500_fix_all_remaining_rls.sql`; originally `20260324193000_erd_foundation_roles_salary_structure.sql` (`Active users can view salary_tiers`); unified in `20260606000007_unified_rls_policies.sql` |
| **Data sensitivity** | **High.** App-level rates, fixed amounts, hybrid pay fields. Marked sensitive (indirect reference). |
| **All active users intentional?** | **Yes** at creation — explicit `Active users can view` policy. |
| **Classification** | **C. NEEDS HUMAN PRODUCT DECISION** |

### `pricing_rules`

| Field | Value |
| --- | --- |
| **Policy** | `unified_select_policy` |
| **Exact expression** | `((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500_fix_all_remaining_rls.sql`; table + broad SELECT introduced `20260324140000_pricing_rules.sql` (`Active users can view pricing_rules`) |
| **Data sensitivity** | **High.** DB-driven payroll rules: `rate_per_order`, `fixed_salary`, bonus thresholds. |
| **All active users intentional?** | **Yes** — created with broad SELECT; never narrowed. |
| **Classification** | **C. NEEDS HUMAN PRODUCT DECISION** |

### `scheme_month_snapshots`

| Field | Value |
| --- | --- |
| **Policy** | `unified_select_policy` |
| **Exact expression** | `((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500_fix_all_remaining_rls.sql`; originally `20260309003853_b312456a-78bf-413c-be9d-7ebb91748221.sql` (`Active users can view scheme_month_snapshots`) |
| **Data sensitivity** | **Medium–high.** JSONB monthly snapshots of scheme/tier configuration — historical compensation state. |
| **All active users intentional?** | **Yes** — broad policy from initial RLS setup. |
| **Classification** | **C. NEEDS HUMAN PRODUCT DECISION** |

### `app_targets`

| Field | Value |
| --- | --- |
| **Policy** | `unified_select_policy` |
| **Exact expression** | `((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500_fix_all_remaining_rls.sql`; originally `20260318013628_09bf19b4-b17d-4b43-bb94-d55ee18d5628.sql` / `20260320000002_rls_comprehensive_fix.sql` |
| **Data sensitivity** | **Low–medium.** Monthly/daily delivery targets per app — operational KPIs, not employee PII. |
| **All active users intentional?** | **Yes** — long-standing `Active users can view app_targets`. |
| **Classification** | **A. INTENTIONALLY BROAD** |

### `alerts`

| Field | Value |
| --- | --- |
| **Policy** | `unified_select_policy` |
| **Exact expression** | `((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500_fix_all_remaining_rls.sql`; originally `20260309003853_...`; reaffirmed `20260320100000_restrict_pii_rls.sql` *"ALERTS (keep broad — low-sensitivity notifications)"* |
| **Data sensitivity** | **Low.** Notification metadata (type, due_date, message, entity refs). |
| **All active users intentional?** | **Yes** — explicit security-review comment. |
| **Classification** | **A. INTENTIONALLY BROAD** |

### `maintenance_logs`

| Field | Value |
| --- | --- |
| **Policy** | `unified_select_policy` |
| **Exact expression** | `((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500_fix_all_remaining_rls.sql` **regressed** narrowing from `20260320100000_restrict_pii_rls.sql` (`Ops/admin can view maintenance_logs`); originally broad `20260320000002` / `20260328221000` |
| **Data sensitivity** | **Medium.** Vehicle maintenance history, costs, linked employee, workshop details. |
| **All active users intentional?** | **No** — `restrict_pii` deliberately removed broad viewer access; `20260628130500` re-introduced it via OR-tail without documented reversal. |
| **Classification** | **B. LIKELY SECURITY ISSUE** |

### `maintenance_parts`

| Field | Value |
| --- | --- |
| **Policy** | `unified_select_policy` |
| **Exact expression** | `((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500_fix_all_remaining_rls.sql`; originally `20260328221000_fleet_maintenance_logs_and_parts.sql` (`Active users can view maintenance_parts`) |
| **Data sensitivity** | **Medium.** Parts used per maintenance job, quantities, costs. |
| **All active users intentional?** | **Yes** — created broad; never restricted in `restrict_pii` (only `maintenance_logs` was narrowed). |
| **Classification** | **A. INTENTIONALLY BROAD** (fleet module default); consider **C** if fleet cost data should match `maintenance_logs` restriction. |

### `spare_parts`

| Field | Value |
| --- | --- |
| **Policy** | `unified_select_policy` |
| **Exact expression** | `((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role))) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500_fix_all_remaining_rls.sql`; originally `20260328220000_fleet_spare_parts.sql` / `20260329123000_ensure_spare_parts_exists.sql` |
| **Data sensitivity** | **Medium.** Inventory quantities, `unit_cost`, supplier, invoice metadata. |
| **All active users intentional?** | **Yes** — explicit `Active users can view spare_parts` at introduction. |
| **Classification** | **A. INTENTIONALLY BROAD** |

### `vehicle_mileage_daily`

| Field | Value |
| --- | --- |
| **Policy** | `unified_select_policy` |
| **Exact expression** | `((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role))) OR ((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operations'::app_role) OR has_role(auth.uid(), 'finance'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR is_active_user(auth.uid())))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500_fix_all_remaining_rls.sql` **regressed** `20260320100000_restrict_pii_rls.sql` (`Ops/admin can view`) and intermediate `20260324120001_vehicle_mileage_daily_rls_finance.sql` (finance/hr); originally broad `20260320000002` |
| **Data sensitivity** | **Medium.** Daily odometer / mileage aggregates per vehicle — fleet operational data. |
| **All active users intentional?** | **No** — security fix narrowed to ops/admin (then finance/hr); OR-tail in `20260628130500` restored all-active-user read without documented reversal. |
| **Classification** | **B. LIKELY SECURITY ISSUE** |

---

## All other in-scope broad SELECT policies

### `apps`

| Field | Value |
| --- | --- |
| **Exact expression** | `((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500`; originally `20260320000002` (`Active users can view apps`) |
| **Data sensitivity** | Low — delivery platform catalog / reference |
| **Intentional?** | Yes |
| **Classification** | **A. INTENTIONALLY BROAD** |

### `attendance_status_configs`

| Field | Value |
| --- | --- |
| **Exact expression** | `is_active_user(auth.uid())` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260801200200_clarify_attendance_status_configs_select_policy.sql` (documents intent: every active user reads label/config metadata for attendance UI) |
| **Data sensitivity** | Low — status label metadata |
| **Intentional?** | Yes — migration comment explicitly states product intent |
| **Classification** | **A. INTENTIONALLY BROAD** |

### `departments`

| Field | Value |
| --- | --- |
| **Exact expression** | `((is_active_user(auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role))) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500`; `20260320100000` comment *"DEPARTMENTS & POSITIONS (non-PII, keep broad)"* |
| **Data sensitivity** | Low — org structure names |
| **Intentional?** | Yes |
| **Classification** | **A. INTENTIONALLY BROAD** |

### `positions`

| Field | Value |
| --- | --- |
| **Exact expression** | Same OR-tail pattern as `departments` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500`; `20260320100000` (keep broad) |
| **Data sensitivity** | Low |
| **Intentional?** | Yes |
| **Classification** | **A. INTENTIONALLY BROAD** |

### `employee_roles`

| Field | Value |
| --- | --- |
| **Exact expression** | `(has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'hr'::app_role) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` (any active user; inactive admin/hr also pass via `has_role`) |
| **Source migration** | `20260628130500`; originally `20260324193000_erd_foundation_roles_salary_structure.sql` |
| **Data sensitivity** | Medium — links employees to app roles (authorization-relevant) |
| **Intentional?** | Yes at creation |
| **Classification** | **C. NEEDS HUMAN PRODUCT DECISION** — broad by history, but exposes role assignments company-wide |

### `employee_targets`

| Field | Value |
| --- | --- |
| **Exact expression** | `((is_active_user(auth.uid()) AND (has_role admin/operations/hr/finance)) OR is_active_user(auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500`; originally `20260410000000_performance_engine_foundation.sql` (pure `is_active_user` SELECT) |
| **Data sensitivity** | Medium — per-employee delivery targets |
| **Intentional?** | Yes — performance engine shipped with all-active-user read |
| **Classification** | **A. INTENTIONALLY BROAD** |

### `maintenance_invoices`

| Field | Value |
| --- | --- |
| **Exact expression** | `is_active_user(auth.uid())` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260812001000_maintenance_invoices_required.sql` |
| **Data sensitivity** | Medium–high — invoice totals, vendor metadata |
| **Intentional?** | Yes at creation (explicit policy name) |
| **Classification** | **C. NEEDS HUMAN PRODUCT DECISION** |

### `maintenance_invoice_items`

| Field | Value |
| --- | --- |
| **Exact expression** | `is_active_user((select auth.uid()))` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260812003000_maintenance_invoice_item_history.sql` |
| **Data sensitivity** | Medium–high — line-item costs, quantities |
| **Intentional?** | Yes at creation |
| **Classification** | **C. NEEDS HUMAN PRODUCT DECISION** |

### `supervisor_employee_assignments`

| Field | Value |
| --- | --- |
| **Exact expression** | OR-tail: admin/ops branch `\|\| is_active_user` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260628130500`; originally `20260329143000_supervisor_targets_and_assignments.sql` |
| **Data sensitivity** | Medium — supervisor ↔ employee mappings |
| **Intentional?** | Yes |
| **Classification** | **A. INTENTIONALLY BROAD** |

### `supervisor_targets`

| Field | Value |
| --- | --- |
| **Exact expression** | Same OR-tail pattern |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260329143000_supervisor_targets_and_assignments.sql` → `20260628130500` |
| **Data sensitivity** | Medium — supervisor KPI targets |
| **Intentional?** | Yes |
| **Classification** | **A. INTENTIONALLY BROAD** |

### `vehicle_rental_assignments`

| Field | Value |
| --- | --- |
| **Exact expression** | `public.is_active_user(auth.uid())` |
| **Simplified** | `is_active_user(auth.uid())` |
| **Source migration** | `20260811172451_add_vehicle_rental_assignments.sql` (SELECT broad; writes admin/ops only) |
| **Data sensitivity** | Medium — lessor name, vehicle custody dates |
| **Intentional?** | Yes — explicit at table introduction |
| **Classification** | **A. INTENTIONALLY BROAD** |

---

## Cross-cutting finding: `20260628130500_fix_all_remaining_rls.sql`

This migration systematically appended `OR is_active_user(auth.uid())` to many `unified_select_policy` definitions. That pattern **preserves** intentionally broad tables but **silently re-broadened** tables previously narrowed by `20260320100000_restrict_pii_rls.sql`, notably:

- `maintenance_logs`
- `vehicle_mileage_daily`

Other fleet/finance tables were either never restricted or were re-created with broad SELECT later (`maintenance_invoices`, `maintenance_invoice_items`).

---

## Summary counts

| Classification | Count | Tables |
| --- | ---: | --- |
| **A. INTENTIONALLY BROAD** | 13 | `alerts`, `app_targets`, `apps`, `attendance_status_configs`, `departments`, `employee_targets`, `maintenance_parts`, `positions`, `salary_schemes`, `spare_parts`, `supervisor_employee_assignments`, `supervisor_targets`, `vehicle_rental_assignments` |
| **B. LIKELY SECURITY ISSUE** | 2 | `maintenance_logs`, `vehicle_mileage_daily` |
| **C. NEEDS HUMAN PRODUCT DECISION** | 7 | `employee_roles`, `maintenance_invoice_items`, `maintenance_invoices`, `pricing_rules`, `salary_scheme_tiers`, `salary_tiers`, `scheme_month_snapshots` |

---

Broad SELECT policies found: **22**  
Intentionally broad: **13**  
Likely security issues: **2**  
Needs human decision: **7**

**STATIC REVIEW ONLY.**  
**STOPPED FOR HUMAN REVIEW.**