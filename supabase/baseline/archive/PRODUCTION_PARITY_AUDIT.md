# PRODUCTION PARITY AUDIT

**Branch:** `database-baseline`  
**Date:** 2026-08-13 (Category D resolution pass)  
**Phase:** Read-only production parity audit (post baseline adoption)  
**Method:** `supabase migration list`, `supabase db query --linked` (SELECT / catalog only)

---

## Safety attestation

| Check | Result |
|-------|--------|
| Production writes performed | **NO** |
| `supabase db push` | **NOT RUN** |
| `migration repair` | **NOT RUN** |
| `INSERT` / `UPDATE` / `DELETE` / DDL on Production | **NOT RUN** |
| Baseline files modified during audit | **NO** (docs only in this pass) |

---

## Phase 1 — Migration history

**Command:** `supabase migration list` (linked, read-only)

| Metric | Value |
|--------|-------|
| Local migration versions | **284** |
| Remote migration versions | **284** |
| Versions only local | **0** |
| Versions only remote | **0** |
| First divergence | **None** |
| Migration history aligned | **YES** |

---

## Phase 2 — Blocker schema parity (summary)

| OBJECT | MATCH | CLASSIFICATION |
|--------|-------|----------------|
| `salary_schemes.monthly_amount` | YES | **A** |
| Authenticated table DML (representative) | YES | **A** |
| Baseline 006 dynamic GRANT bootstrap | YES (effective) | **B** |
| `public.has_permission` / `user_permissions` / immutability trigger | YES | **A** |
| `telegram_notification_logs` client grants | NO | **C** (approved forward revoke) |

---

## Phase 3 — Payroll enum casts (Category D resolved)

**Production catalog checks (read-only):**

- `external_deductions.approval_status` → `approval_status` enum
- `advance_installments.status` → `installment_status` enum
- No implicit cast `text` → either enum (`text_implicit = false`)
- Production payroll functions: **no** `::public.approval_status` / `::public.installment_status` casts (matches applied migration source)

**Execution safety on Production:** comparisons use `TEXT` variables/constants against enum columns; PostgreSQL resolves these via implicit **enum → text** coercion. Live payroll paths execute without operator errors.

### Per-function report

#### 1. `public.calculate_employee_platform_pay(uuid, text)`

| Field | Detail |
|-------|--------|
| **Production definition** | Platform pay aggregation only; **no** `approval_status` / `installment_status` predicates (confirmed `pg_get_functiondef`, 2026-08-13) |
| **Baseline definition** | Includes advance/external deduction subqueries with explicit casts: `_const_installment_pending()::public.installment_status`, `_const_approval_approved()::public.approval_status` |
| **Difference** | Baseline extraction retained deduction filters in this function; Production latest body (`20260801200100`) moved deduction logic to `calculate_salary_for_employee_month` |
| **Executes safely on Production** | **YES** (enum comparisons not present in this overload) |
| **Classification** | **B** — baseline-only extraction / consolidation drift |

#### 2. `public.calculate_salary_for_employee_month(uuid, text, text, numeric, text)` (5-arg)

| Field | Detail |
|-------|--------|
| **Production definition** | `ed.approval_status = c_approved`; `ai.status IN (c_pending, c_deferred)` where `c_*` are `TEXT := _const_*()` |
| **Baseline definition** | Same logic with explicit casts: `c_approved::public.approval_status`, `c_pending::public.installment_status`, `c_deferred::public.installment_status` |
| **Difference** | Explicit enum casts in baseline replay only |
| **Executes safely on Production** | **YES** (implicit enum→text comparison) |
| **Classification** | **B** — baseline replay portability fix; no Production forward migration |

#### 3. `public.preview_salary_for_month(text)`

| Field | Detail |
|-------|--------|
| **Production definition** | `ed.approval_status = c_approved`; `ai.status IN (c_pending, c_deferred)` (TEXT constants) |
| **Baseline definition** | Same with explicit `::public.approval_status` / `::public.installment_status` casts |
| **Difference** | Explicit casts in baseline only |
| **Executes safely on Production** | **YES** |
| **Classification** | **B** |

#### 4. `public.preview_salary_for_month_v2(text)`

| Field | Detail |
|-------|--------|
| **Production definition** | `ed.approval_status = c_approved`; `ai.status IN (c_pending, c_deferred)` (TEXT constants) |
| **Baseline definition** | Same with explicit enum casts |
| **Difference** | Explicit casts in baseline only |
| **Executes safely on Production** | **YES** |
| **Classification** | **B** |

**Payroll enum verdict:** No forward migration. Baseline casts are fresh-replay hardening only.

---

## Phase 4 — `maintenance_logs` RLS (Category D resolved)

**Production policies (read-only `pg_policies`, 2026-08-13):**

| Policy name | Cmd | USING (effective) |
|-------------|-----|-------------------|
| `Active users can view maintenance_logs` | SELECT | `private.is_active_user(auth.uid())` |
| `Operations/admin can manage maintenance_logs` | ALL | `private.is_active_user(auth.uid()) AND (admin OR operations)` |
| `unified_select_policy` | SELECT | `(active AND (admin OR operations)) OR active` |

**Effective simplified SELECT (permissive OR across policies):**

`private.is_active_user(auth.uid())` → **any active authenticated user**

**Validated baseline expected SELECT:**

`is_active_user(auth.uid()) AND (has_role(admin) OR has_role(operations))`

| Check | Result |
|-------|--------|
| Match baseline | **NO** |
| Production matches migration-final `unified_select_policy` (`20260628130500` OR branch) | **YES** |
| Legacy policies should exist per migration history | **NO** — dropped in `20260606000007`, not recreated in later migrations |

**Classification (reconciled):** **C** — validated target requires admin/ops SELECT **and** orphan legacy drops **and** unified SELECT tightening. Orphan drop alone is insufficient.

---

## Phase 5 — 11-table RLS SELECT parity (reconciled to validated target)

Permissive-policy OR semantics from Production `pg_policies` (2026-08-13). Target: validated `007_final_rls.sql` (approved remediation, not migration-final historical state).

| TABLE | PRODUCTION EFFECTIVE SELECT | VALIDATED TARGET SELECT | MATCH TARGET | FORWARD MIGRATION | CLASS |
|-------|----------------------------|-------------------------|--------------|-------------------|-------|
| `vehicle_mileage` | `active AND (admin OR operations)` | same | **YES** | NO | **A** |
| `locked_months` | `active` | `active AND (admin OR finance)` | **NO** | YES | **C** |
| `maintenance_logs` | `active` | `active AND (admin OR operations)` | **NO** | YES | **C** |
| `vehicle_mileage_daily` | `active` | `active AND (admin OR operations OR finance OR hr)` | **NO** | YES | **C** |
| `salary_scheme_tiers` | `active` | `active AND (admin OR finance OR hr)` | **NO** | YES | **C** |
| `pricing_rules` | `active` | `active AND (admin OR finance OR hr)` | **NO** | YES | **C** |
| `salary_tiers` | `admin OR finance OR active` | `active AND (admin OR finance)` | **NO** | YES | **C** |
| `scheme_month_snapshots` | `active` | `active AND (admin OR finance)` | **NO** | YES | **C** |
| `employee_roles` | `admin OR hr OR active` | `active AND (admin OR hr)` | **NO** | YES | **C** |
| `maintenance_invoices` | `active` | `active AND (admin OR operations OR finance OR viewer)` | **NO** | YES | **C** |
| `maintenance_invoice_items` | `active` | `active AND (admin OR operations OR finance OR viewer)` | **NO** | YES | **C** |

**RLS note:** Production matches migration-final historical state on 10/11 tables but **not** the validated approved target. See §Target state reconciliation.

---

## Classification legend

| Code | Meaning |
|------|---------|
| **A** | Production already matches the **validated / approved target state** |
| **B** | Baseline-only artifact (fresh-replay fidelity) — **not** an approved Production divergence |
| **C** | Production requires forward migration to reach the **validated / approved target state** |
| **D** | Unknown / human review required |

**Critical rule:** Do **not** classify a Production RLS gap as **B** solely because Production matches migration-final historical state (`20260628130500`, `20260812`, etc.). When baseline `007` reflects an approved security remediation (`SECURITY_REMEDIATION_VALIDATION.md`, behavioral RLS matrix §5), Production must adopt that target → **C**.

---

## TARGET SECURITY STATE RECONCILIATION

**Rule:** Do **not** classify a Production RLS gap as **B** solely because Production matches migration-final historical state. If baseline `007` reflects an **approved target security decision**, Production not matching it is **Category C**.

**Sources:** `BROAD_SELECT_RLS_AUDIT.md`, `UNDECIDED_RLS_PRODUCT_DEPENDENCY_AUDIT.md`, `SECURITY_REMEDIATION_VALIDATION.md`, validated `007_final_rls.sql`, Production `pg_policies` (read-only, 2026-08-13).

### Per-table reconciliation (11 remediated tables)

| TABLE | HISTORICAL PRODUCTION STATE | VALIDATED BASELINE STATE | INTENTIONAL REMEDIATION | APPROVED PRODUCT ACCESS | PRODUCTION NEEDS FORWARD CHANGE | FINAL CATEGORY |
|-------|----------------------------|--------------------------|-------------------------|-------------------------|--------------------------------|----------------|
| `vehicle_mileage` | `unified_select_policy`: `active AND (admin OR operations)` — matches `20260628130500` | Same (`007_final_rls.sql`) | **YES** — approved policy hygiene; SELECT unchanged | admin, operations | **NO** | **A** |
| `locked_months` | `unified_select_policy` trailing `OR is_active_user()` → **any active user** (`20260628130500`) | `active AND (admin OR finance)` | **YES** (`SECURITY_REMEDIATION_VALIDATION.md` §2) | admin, finance | **YES** | **C** |
| `maintenance_logs` | Legacy policies + `unified_select_policy` OR-tail → **any active user** | `active AND (admin OR operations)` | **YES** (§3; `BROAD_SELECT` regression) | admin, operations | **YES** — cleanup **and** unified replace | **C** |
| `vehicle_mileage_daily` | `unified_select_policy` OR-tail → **any active user** (`20260628130500`) | `active AND (admin OR operations OR finance OR hr)` | **YES** (§4) | admin, operations, finance, hr | **YES** | **C** |
| `salary_scheme_tiers` | `unified_select_policy` OR-tail → **any active user** (`20260628130500`) | `active AND (admin OR finance OR hr)` | **YES** (§5; product deps) | admin, finance, hr | **YES** | **C** |
| `pricing_rules` | `unified_select_policy` OR-tail → **any active user** (`20260628130500`) | `active AND (admin OR finance OR hr)` | **YES** (§6) | admin, finance, hr | **YES** | **C** |
| `salary_tiers` | `admin OR finance OR is_active_user()` → **any active user** (`20260628130500`) | `active AND (admin OR finance)` | **YES** (§7) | admin, finance | **YES** | **C** |
| `scheme_month_snapshots` | `unified_select_policy` OR-tail → **any active user** (`20260628130500`) | `active AND (admin OR finance)` | **YES** (§8) | admin, finance | **YES** | **C** |
| `employee_roles` | `admin OR hr OR is_active_user()` → **any active user** (`20260628130500`) | `active AND (admin OR hr)` | **YES** (§9) | admin, hr | **YES** | **C** |
| `maintenance_invoices` | Bare `is_active_user()` (`20260812001000`) → **any active user** | `active AND (admin OR operations OR finance OR viewer)` | **YES** (§10) | admin, operations, finance, viewer | **YES** | **C** |
| `maintenance_invoice_items` | Bare `is_active_user()` (`20260812003000`) → **any active user** | Same as invoices | **YES** (§11) | admin, operations, finance, viewer | **YES** | **C** |

**Baseline SELECT intent (reconstruction vs remediation):** All **11** → **(B) intentionally approved remediation**. **None** → **(A) reconstruction-only**. Production must adopt validated target on **10/11** tables.

### Special case — `maintenance_logs`

| Decision | Detail |
|----------|--------|
| **Approved target remains** | **admin, operations only** — `is_active_user AND (admin OR operations)` |
| **Broad active-user access intentionally desired?** | **NO** — not a documented product decision; `restrict_pii` narrowed access; OR-tail is regression |
| **Orphan legacy drop alone sufficient?** | **NO** — `unified_select_policy` OR-tail still grants any active user |
| **Required forward change** | **Both:** drop orphan legacy policies **and** replace `unified_select_policy` SELECT |
| **Baseline target update needed?** | **NO** — baseline `007` is correct; Production moves toward it |

### Migration-final vs validated target

Production matches migration-final historical state on **10/11** tables but validated approved target on **1/11** (`vehicle_mileage`). Matching `20260628130500` / `20260812` is **not** sufficient for parity classification.

---

## Final classification counts (reconciled)

| Classification | Count | Scope |
|----------------|------:|-------|
| **A** | 6 | Blocker schema matches (5) + `vehicle_mileage` RLS at validated target |
| **B** | 6 | Baseline 006 GRANT loop; payroll enum casts (4 functions); `calculate_employee_platform_pay` structural drift |
| **C** | 11 | `telegram_notification_logs` grants; **10** RLS tables requiring validated-target adoption |
| **D** | **0** | — |

### Category C — Production forward changes (when SQL authored; **not yet authorized**)

1. **`telegram_notification_logs` privilege hardening** — `REVOKE ALL` from `PUBLIC`, `anon`, `authenticated`; preserve `SELECT`, `INSERT`, `UPDATE` for `service_role`.

2. **`locked_months`** — replace `unified_select_policy` SELECT: `active AND (admin OR finance)`.

3. **`maintenance_logs`** — **(a)** drop orphan legacy policies; **(b)** replace `unified_select_policy` SELECT: `active AND (admin OR operations)` (cleanup alone insufficient).

4. **`vehicle_mileage_daily`** — replace unified SELECT: `active AND (admin OR operations OR finance OR hr)`.

5. **`salary_scheme_tiers`** — replace unified SELECT: `active AND (admin OR finance OR hr)`.

6. **`pricing_rules`** — replace unified SELECT: `active AND (admin OR finance OR hr)`.

7. **`salary_tiers`** — replace unified SELECT: `active AND (admin OR finance)`.

8. **`scheme_month_snapshots`** — replace unified SELECT: `active AND (admin OR finance)`.

9. **`employee_roles`** — replace unified SELECT: `active AND (admin OR hr)`.

10. **`maintenance_invoices`** — replace SELECT policy: `active AND (admin OR operations OR finance OR viewer)`.

11. **`maintenance_invoice_items`** — replace SELECT policy: mirror invoices.

**Reference draft (not in `supabase/migrations/`):** `SECURITY_REMEDIATION_MIGRATION.sql`  
**Not in scope:** `vehicle_mileage` — Production already at validated target (**A**).

---

## Phase 6 — Migration history adoption decision

Existing production-applied migration history **MUST remain untouched**. Do **NOT** mark baseline `001`–`008` as applied, repair history, or `db push` baseline to Production. Close gaps with **new forward-only migrations** after approval.

---

**TARGET SECURITY STATE RECONCILIATION COMPLETE.**  
**PRODUCTION PARITY DECISIONS COMPLETE.**  
**CATEGORY D REMAINING: 0.**  
**READY FOR FINAL FORWARD MIGRATION AUTHORING.**  
**NO PRODUCTION CHANGES PERFORMED.**
