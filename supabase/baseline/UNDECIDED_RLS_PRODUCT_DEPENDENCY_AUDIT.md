# Undecided RLS Product Dependency Audit

**Scope:** Read-only audit of application dependencies for seven tables still awaiting human RLS decision.  
**Date:** 2026-08-12  
**Branch:** `database-baseline`  
**Method:** Static search of `frontend/`, `server/`, `api/`. No RLS changes. No SQL executed.

---

## Summary matrix

| Table | Direct client SELECT | Primary route | App permission | Recommended minimum SELECT | Recommendation |
| --- | --- | --- | --- | --- | --- |
| `salary_scheme_tiers` | YES | `/salaries`, `/settings?tab=schemes` | `salaries`, `salary_schemes` | admin + finance + hr (salaries view) | **E. PERMISSION-BASED ACCESS** |
| `salary_tiers` | NO | — | — | admin + finance | **B. ADMIN + FINANCE** |
| `pricing_rules` | YES | `/salaries`, app delete checks | `salaries`, `apps` | admin + finance + hr (salaries view) | **E. PERMISSION-BASED ACCESS** |
| `scheme_month_snapshots` | YES | `/settings?tab=schemes` | `settings`, `salary_schemes` | admin + finance | **B. ADMIN + FINANCE** |
| `employee_roles` | NO | — | — | admin + hr | **D. ADMIN + HR** |
| `maintenance_invoices` | YES | `/maintenance` | `maintenance` | admin + operations + finance + viewer | **F. OTHER** — see below |
| `maintenance_invoice_items` | YES (nested) | `/maintenance` | `maintenance` | match invoices | **F. OTHER** — see below |

**Note:** Salary RPCs (`calculate_salary_for_*`, etc.) use service-role / admin client and bypass user RLS. Narrowing user SELECT does not break server-side payroll calculation.

---

## 1. `salary_scheme_tiers`

**TABLE:** `salary_scheme_tiers`

**APPLICATION CONSUMERS:**
- `frontend/services/salarySchemeService.ts` — `getTiers()`, insert/delete on scheme edit
- `frontend/services/appService.ts` — `getActiveWithSalarySchemes()` nested join `salary_schemes → salary_scheme_tiers`
- `frontend/services/salaryDataService.ts` — loads schemes for `/salaries` monthly context
- UI: `frontend/modules/settings/pages/SalarySchemesPage.tsx`, `frontend/modules/salaries/components/schemes/SchemeFormModal.tsx`, `SalaryTableCells.tsx`, `useSalaryActions.ts`

**ROUTE/PAGE:** `/salaries` (Payroll), `/settings?tab=schemes` (Salary Schemes)

**APPLICATION PERMISSION:** `view_salaries`, `view_salary_schemes` (manifest); edit gated by `salary_schemes.can_edit`

**EXPECTED ROLES (defaults in `usePermissions.ts`):**
- `/salaries`: admin, hr (view), finance (edit+approve) — operations/viewer denied
- Schemes tab: admin only reaches `/settings` hub by default (`settings.can_view: false` for hr/finance despite `salary_schemes.can_view: true`)

**DIRECT CLIENT DB ACCESS:** YES — `.from('salary_scheme_tiers')` and nested select via apps join

**SAFE MINIMUM SELECT ACCESS:** `is_active_user AND (admin OR finance OR hr)` with optional `has_permission('salaries','view')` for hr

**EVIDENCE FILE/PATH:**
- `frontend/services/salarySchemeService.ts`
- `frontend/services/appService.ts`
- `frontend/app/routesManifest.ts`
- `frontend/shared/hooks/usePermissions.ts`

**RECOMMENDATION:** **E. PERMISSION-BASED ACCESS** — Align with payroll page consumers (admin + finance + hr). Do not grant operations/viewer. Narrowing below hr breaks `/salaries` tier display.

---

## 2. `salary_tiers`

**TABLE:** `salary_tiers`

**APPLICATION CONSUMERS:** None at runtime (types and activity-log labels only)

**ROUTE/PAGE:** None

**APPLICATION PERMISSION:** None

**EXPECTED ROLES:** N/A — no product surface. Distinct from `employee_tiers` which is actively used.

**DIRECT CLIENT DB ACCESS:** NO

**SAFE MINIMUM SELECT ACCESS:** `is_active_user AND (admin OR finance)`

**EVIDENCE FILE/PATH:**
- `frontend/services/supabase/types.ts`
- `frontend/modules/settings/lib/activityLog.ts` (label only)

**RECOMMENDATION:** **B. ADMIN + FINANCE** — Zero app reads today; safe to narrow without workflow breakage. Legacy app-level tier table superseded by `pricing_rules` / scheme tiers in UI.

---

## 3. `pricing_rules`

**TABLE:** `pricing_rules`

**APPLICATION CONSUMERS:**
- `frontend/services/salaryService.ts` — `getPricingRules`, `getPricingRulesForApps`
- `frontend/modules/salaries/lib/salaryDomain.ts` — `fetchPricingRulesMap` → `prepareSalaryState`
- `frontend/services/appService.ts` — dependency count + cascade delete on app purge
- UI chain: `SalariesPage` → `useSalaryData` → `salaryDataService.getMonthlyContext`

**ROUTE/PAGE:** `/salaries`; app admin paths for delete dependency checks

**APPLICATION PERMISSION:** `view_salaries`; `view_apps` / `view_app_settings` for app lifecycle

**EXPECTED ROLES:** admin, hr, finance for salaries; operations/viewer denied on salaries by default

**DIRECT CLIENT DB ACCESS:** YES — `.from('pricing_rules')`

**SAFE MINIMUM SELECT ACCESS:** `is_active_user AND (admin OR finance OR hr)`; app dependency count could use narrower `has_permission('apps','view')` if rate payload not required

**EVIDENCE FILE/PATH:**
- `frontend/services/salaryService.ts`
- `frontend/modules/salaries/lib/salaryDomain.ts`
- `frontend/services/appService.ts`

**RECOMMENDATION:** **E. PERMISSION-BASED ACCESS** — Required for payroll UI. Contains compensation rates (`rate_per_order`, `fixed_salary`); must not remain all-active-user.

---

## 4. `scheme_month_snapshots`

**TABLE:** `scheme_month_snapshots`

**APPLICATION CONSUMERS:**
- `frontend/services/salarySchemeService.ts` — `getSnapshots`, `upsertSnapshot`, `deleteSnapshot`
- UI: `frontend/modules/settings/pages/SalarySchemesPage.tsx`, snapshot pin panel

**ROUTE/PAGE:** `/settings?tab=schemes`

**APPLICATION PERMISSION:** `view_settings` (hub) + `salary_schemes` for edit/snapshot actions

**EXPECTED ROLES:** admin (settings hub); finance has `salary_schemes` perm but cannot pass settings `PageGuard` without override

**DIRECT CLIENT DB ACCESS:** YES — `.from('scheme_month_snapshots')`

**SAFE MINIMUM SELECT ACCESS:** `is_active_user AND (admin OR finance)`

**EVIDENCE FILE/PATH:**
- `frontend/services/salarySchemeService.ts`
- `frontend/modules/settings/pages/SalarySchemesPage.tsx`

**RECOMMENDATION:** **B. ADMIN + FINANCE** — Not loaded on `/salaries`; historical scheme JSONB for admin scheme management only.

---

## 5. `employee_roles`

**TABLE:** `employee_roles`

**APPLICATION CONSUMERS:** None at runtime (generated types + activity-log entity label)

**ROUTE/PAGE:** None — no settings/role-management UI reads this table directly today

**APPLICATION PERMISSION:** None for SELECT; RLS writes already admin/hr only in baseline

**EXPECTED ROLES:** Authorization catalog (employee ↔ business role). Not used for harmless label display in current UI.

**DIRECT CLIENT DB ACCESS:** NO

**SAFE MINIMUM SELECT ACCESS:** `is_active_user AND (admin OR hr)`

**EVIDENCE FILE/PATH:**
- `frontend/services/supabase/types.ts`
- `frontend/modules/settings/lib/activityLog.ts`

**RECOMMENDATION:** **D. ADMIN + HR** — Company-wide broad read is not supported by any workflow. Narrowing has zero app breakage risk today.

---

## 6. `maintenance_invoices`

**TABLE:** `maintenance_invoices`

**APPLICATION CONSUMERS:**
- `frontend/services/maintenanceService.ts` — `getMaintenanceInvoices`, nested in `getSpareparts`
- `frontend/modules/maintenance/hooks/useMaintenanceData.ts`
- UI: `MaintenancePage.tsx`, `InvoicesWorkspaceTab.tsx`, `SparePartsTab.tsx` (invoice metadata)

**ROUTE/PAGE:** `/maintenance`

**APPLICATION PERMISSION:** `view_maintenance`

**EXPECTED ROLES (defaults):**
- admin, operations — full edit
- finance, **viewer** — read-only (`can_view: true`, `can_edit: false`)
- hr — denied (`maintenance.can_view: false`)

**DIRECT CLIENT DB ACCESS:** YES — `.from('maintenance_invoices').select(...)`

**SAFE MINIMUM SELECT ACCESS:** `is_active_user AND (admin OR operations OR finance OR viewer)` if invoice archive/comparison remains for read-only fleet roles; otherwise `admin OR operations OR finance` excluding viewer

**EVIDENCE FILE/PATH:**
- `frontend/services/maintenanceService.ts`
- `frontend/modules/maintenance/pages/MaintenancePage.tsx`
- `frontend/shared/hooks/usePermissions.ts` (viewer + finance maintenance view)

**RECOMMENDATION:** **F. OTHER** — Not admin/ops/finance-only for SELECT: **viewer** and **finance** legitimately read invoices on `/maintenance` per default permissions. Human must decide whether viewer should retain invoice/cost visibility or UI should be gated before RLS tighten.

---

## 7. `maintenance_invoice_items`

**TABLE:** `maintenance_invoice_items`

**APPLICATION CONSUMERS:** Same as invoices — nested select in `getMaintenanceInvoices`; mapped in `InvoicesWorkspaceTab.tsx`

**ROUTE/PAGE:** `/maintenance` (invoices tab)

**APPLICATION PERMISSION:** `view_maintenance`

**EXPECTED ROLES:** Same as `maintenance_invoices`

**DIRECT CLIENT DB ACCESS:** YES — nested `maintenance_invoice_items(...)` in invoice query (no standalone `.from('maintenance_invoice_items')`)

**SAFE MINIMUM SELECT ACCESS:** Must match `maintenance_invoices` — line items are inseparable in UI

**EVIDENCE FILE/PATH:**
- `frontend/services/maintenanceService.ts` (line 188 nested select)
- `frontend/modules/maintenance/components/InvoicesWorkspaceTab.tsx`

**RECOMMENDATION:** **F. OTHER** — Mirror invoice table decision; empty items breaks invoice comparison UI.

---

## Tables still requiring human decision

All seven remain **undecided for RLS change** until product sign-off:

| Table | Blocker |
| --- | --- |
| `salary_scheme_tiers` | Confirm hr-only payroll access vs permission-key model |
| `salary_tiers` | Confirm table is deprecated vs future use |
| `pricing_rules` | Confirm hr read on `/salaries` vs finance-only rates |
| `scheme_month_snapshots` | Confirm finance needs snapshot pin without settings hub access |
| `employee_roles` | Confirm no planned role-management UI |
| `maintenance_invoices` | **Viewer read access** to invoice costs |
| `maintenance_invoice_items` | Same as invoices |

---

## Suggested narrowing order (after human approval)

1. `salary_tiers`, `employee_roles` — no runtime readers
2. `scheme_month_snapshots` — schemes admin surface only
3. `salary_scheme_tiers` + `pricing_rules` — together; preserve hr payroll path
4. `maintenance_invoices` + `maintenance_invoice_items` — decide viewer/finance read first

**STATIC REVIEW ONLY.**  
**STOPPED FOR FINAL SECURITY HUMAN REVIEW.**
