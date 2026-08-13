# SECURITY REMEDIATION VALIDATION

**STATIC VALIDATION ONLY — EXECUTABILITY NOT PROVEN.**

Approved remediation targets (11): `vehicle_mileage`, `locked_months`, `maintenance_logs`, `vehicle_mileage_daily`, `salary_scheme_tiers`, `pricing_rules`, `salary_tiers`, `scheme_month_snapshots`, `employee_roles`, `maintenance_invoices`, `maintenance_invoice_items`

---

## 1. public.vehicle_mileage

| Field | Value |
| --- | --- |
| **BEFORE SELECT** | Parallel policies OR'd: `is_active_user AND (admin OR operations)` effective, but obsolete parallel policies created audit noise |
| **AFTER SELECT** | `is_active_user AND (admin OR operations)` via `unified_select_policy` only |
| **ALLOWED ROLES/PERMISSIONS** | admin, operations |
| **DENIED ROLES** | hr, finance, viewer, unprivileged active users |
| **WRITE POLICY CHANGED** | NO — dropped obsolete parallel ALL/view policies only |
| **REMAINING BROAD BYPASS** | NO |

---

## 2. public.locked_months

| Field | Value |
| --- | --- |
| **BEFORE SELECT** | `is_active_user(uid)` — any active user |
| **AFTER SELECT** | `is_active_user AND (admin OR finance)` |
| **ALLOWED ROLES/PERMISSIONS** | admin, finance |
| **DENIED ROLES** | hr, operations, viewer, other active users |
| **WRITE POLICY CHANGED** | NO |
| **REMAINING BROAD BYPASS** | NO |

---

## 3. public.maintenance_logs

| Field | Value |
| --- | --- |
| **BEFORE SELECT** | `is_active_user(uid)` — OR-tail regression |
| **AFTER SELECT** | `is_active_user AND (admin OR operations)` |
| **ALLOWED ROLES/PERMISSIONS** | admin, operations |
| **DENIED ROLES** | hr, finance, viewer, other active users |
| **WRITE POLICY CHANGED** | NO |
| **REMAINING BROAD BYPASS** | NO |

---

## 4. public.vehicle_mileage_daily

| Field | Value |
| --- | --- |
| **BEFORE SELECT** | `is_active_user(uid)` — OR-tail regression |
| **AFTER SELECT** | `is_active_user AND (admin OR operations OR finance OR hr)` |
| **ALLOWED ROLES/PERMISSIONS** | admin, operations, finance, hr (SELECT only) |
| **DENIED ROLES** | viewer, other active users |
| **WRITE POLICY CHANGED** | NO — WRITE remains admin OR operations OR finance (hr read-only) |
| **REMAINING BROAD BYPASS** | NO |

---

## 5. public.salary_scheme_tiers

| Field | Value |
| --- | --- |
| **BEFORE SELECT** | `is_active_user(uid)` — OR-tail on unified policy |
| **AFTER SELECT** | `is_active_user AND (admin OR finance OR hr)` |
| **ALLOWED ROLES/PERMISSIONS** | admin, finance, hr |
| **DENIED ROLES** | operations, viewer, other active users |
| **WRITE POLICY CHANGED** | NO — admin OR finance |
| **REMAINING BROAD BYPASS** | NO |

---

## 6. public.pricing_rules

| Field | Value |
| --- | --- |
| **BEFORE SELECT** | `is_active_user(uid)` — OR-tail on unified policy |
| **AFTER SELECT** | `is_active_user AND (admin OR finance OR hr)` |
| **ALLOWED ROLES/PERMISSIONS** | admin, finance, hr |
| **DENIED ROLES** | operations, viewer, other active users |
| **WRITE POLICY CHANGED** | NO — admin OR finance |
| **REMAINING BROAD BYPASS** | NO |

---

## 7. public.salary_tiers

| Field | Value |
| --- | --- |
| **BEFORE SELECT** | `is_active_user(uid)` — OR-tail / role OR active-user |
| **AFTER SELECT** | `is_active_user AND (admin OR finance)` |
| **ALLOWED ROLES/PERMISSIONS** | admin, finance |
| **DENIED ROLES** | hr, operations, viewer, other active users |
| **WRITE POLICY CHANGED** | NO — admin OR finance |
| **REMAINING BROAD BYPASS** | NO |

---

## 8. public.scheme_month_snapshots

| Field | Value |
| --- | --- |
| **BEFORE SELECT** | `is_active_user(uid)` — OR-tail on unified policy |
| **AFTER SELECT** | `is_active_user AND (admin OR finance)` |
| **ALLOWED ROLES/PERMISSIONS** | admin, finance |
| **DENIED ROLES** | hr, operations, viewer, other active users |
| **WRITE POLICY CHANGED** | NO — admin OR finance |
| **REMAINING BROAD BYPASS** | NO |

---

## 9. public.employee_roles

| Field | Value |
| --- | --- |
| **BEFORE SELECT** | `has_role(admin) OR has_role(hr) OR is_active_user(uid)` → any active user |
| **AFTER SELECT** | `is_active_user AND (admin OR hr)` |
| **ALLOWED ROLES/PERMISSIONS** | admin, hr |
| **DENIED ROLES** | finance, operations, viewer, other active users |
| **WRITE POLICY CHANGED** | NO — admin OR hr |
| **REMAINING BROAD BYPASS** | NO |

---

## 10. public.maintenance_invoices

| Field | Value |
| --- | --- |
| **BEFORE SELECT** | `is_active_user(uid)` — any active user |
| **AFTER SELECT** | `is_active_user AND (admin OR operations OR finance OR viewer)` |
| **ALLOWED ROLES/PERMISSIONS** | admin, operations, finance, viewer |
| **DENIED ROLES** | hr, other active users without listed roles |
| **WRITE POLICY CHANGED** | NO — `Admin/operations can manage` ALL remains admin OR operations |
| **REMAINING BROAD BYPASS** | NO — parallel ALL policy grants SELECT only to admin/operations (subset of approved set) |

---

## 11. public.maintenance_invoice_items

| Field | Value |
| --- | --- |
| **BEFORE SELECT** | `is_active_user(uid)` — any active user |
| **AFTER SELECT** | `is_active_user AND (admin OR operations OR finance OR viewer)` — matches invoices |
| **ALLOWED ROLES/PERMISSIONS** | admin, operations, finance, viewer |
| **DENIED ROLES** | hr, other active users without listed roles |
| **WRITE POLICY CHANGED** | NO — insert remains admin OR operations |
| **REMAINING BROAD BYPASS** | NO |

---

## Post-remediation broad SELECT scan (11 targets)

Static review of `007_final_rls.sql` confirms **none** of the 11 tables has a SELECT expression that simplifies to bare `is_active_user(auth.uid())`. All require role predicates in addition to active-user check.

Classification A (intentionally broad) tables were **not** modified.

---

## Application compatibility (read-only verification)

| Workflow | Status | Evidence |
| --- | --- | --- |
| HR `/salaries` loads `salary_scheme_tiers` | **COMPATIBLE** | `salarySchemeService.ts`, `appService.getActiveWithSalarySchemes()`; hr role granted SELECT |
| HR `/salaries` loads `pricing_rules` | **COMPATIBLE** | `salaryService.getPricingRulesForApps()`, `salaryDomain.ts`; hr role granted SELECT |
| Viewer `/maintenance` loads invoices + items | **COMPATIBLE** | `maintenanceService.ts`; viewer role granted SELECT; default `maintenance.can_view: true` in `usePermissions.ts` |
| Finance `/maintenance` read-only invoices | **COMPATIBLE** | finance role in SELECT policy; default `maintenance.can_view: true` |
| `salary_tiers` app readers | **COMPATIBLE** | No runtime `.from('salary_tiers')` in frontend/server/api |
| `employee_roles` app readers | **COMPATIBLE** | No runtime SELECT; types/activity-log labels only |

**Application compatibility conflicts found:** NONE

---

## Files updated

- `supabase/baseline/SECURITY_REMEDIATION_MIGRATION.sql` — forward-only candidate (11 tables)
- `supabase/baseline/007_final_rls.sql` — post-remediation fresh-database state
- `supabase/baseline/archive/SECURITY_REMEDIATION_VALIDATION.md` — this document

## Database execution

**NO** — not executed against any database.

**STATIC VALIDATION ONLY — EXECUTABILITY NOT PROVEN.**

**FINAL RLS DECISIONS IMPLEMENTED IN BASELINE CANDIDATE.**

**STOPPED BEFORE LOCAL RUNTIME VALIDATION.**  
**DO NOT MERGE OR APPLY TO PRODUCTION.**
