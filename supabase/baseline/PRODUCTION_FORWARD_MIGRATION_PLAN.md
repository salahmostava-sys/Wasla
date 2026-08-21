# PRODUCTION FORWARD MIGRATION PLAN

**Branch:** `database-baseline`  
**Date:** 2026-08-13 (target security state reconciliation complete)  
**Status:** EXECUTED — authored and deployed as `supabase/migrations/20260813000000_production_security_hardening.sql`, now part of immutable Production history. Kept as the planning record behind that migration; the "not authorized yet" language below describes the plan's state at authoring time, not current status.

---

## Purpose

List changes Production needs to reach the **validated / approved target security state** — not migration-final historical state.

**Category D remaining: 0.**

---

## Two states (do not conflate)

| State | Meaning | Use for parity? |
|-------|---------|-----------------|
| **Migration-final historical** | Last applied migration body (`20260628130500`, `20260812`, …) | **NO** |
| **Validated / approved target** | Baseline `007` + `archive/SECURITY_REMEDIATION_VALIDATION.md` + behavioral RLS matrix | **YES** |

**Rule:** Matching historical migrations does **not** downgrade a gap to Category B when baseline reflects an approved security decision.

---

## TARGET SECURITY STATE RECONCILIATION

See `archive/PRODUCTION_PARITY_AUDIT.md` §TARGET SECURITY STATE RECONCILIATION for full per-table matrix.

**Summary:** All 11 baseline SELECT policies are **intentionally approved remediations** (not reconstruction-only). Production must forward-migrate **10/11** tables plus `telegram_notification_logs` grants.

### Special case — `maintenance_logs`

- **Approved target:** admin, operations only (not broad active-user access).
- **Orphan legacy drop alone:** insufficient — `unified_select_policy` OR-tail remains.
- **Required:** legacy policy drops **and** unified SELECT replacement.

---

## Classification summary

| Code | Count | Meaning |
|------|------:|---------|
| **A** | 6 | Production matches validated target |
| **B** | 6 | Baseline-only fresh-replay artifact |
| **C** | 11 | Production must adopt validated target |
| **D** | 0 | — |

---

## Category C — every Production forward change (not authored)

When SQL is authorized, adapt from `SECURITY_REMEDIATION_MIGRATION.sql` (baseline candidate only).

| # | Object | Change |
|---|--------|--------|
| 1 | `telegram_notification_logs` | REVOKE anon/authenticated; preserve service_role SELECT/INSERT/UPDATE |
| 2 | `locked_months` | Replace unified SELECT → `active AND (admin OR finance)` |
| 3 | `maintenance_logs` | Drop orphan legacy policies **+** replace unified SELECT → `active AND (admin OR operations)` |
| 4 | `vehicle_mileage_daily` | Replace unified SELECT → `active AND (admin OR operations OR finance OR hr)` |
| 5 | `salary_scheme_tiers` | Replace unified SELECT → `active AND (admin OR finance OR hr)` |
| 6 | `pricing_rules` | Replace unified SELECT → `active AND (admin OR finance OR hr)` |
| 7 | `salary_tiers` | Replace unified SELECT → `active AND (admin OR finance)` |
| 8 | `scheme_month_snapshots` | Replace unified SELECT → `active AND (admin OR finance)` |
| 9 | `employee_roles` | Replace unified SELECT → `active AND (admin OR hr)` |
| 10 | `maintenance_invoices` | Replace SELECT → `active AND (admin OR operations OR finance OR viewer)` |
| 11 | `maintenance_invoice_items` | Replace SELECT → mirror invoices |

**Not in scope:** `vehicle_mileage` — already at validated target (**A**).

---

## Category B — excluded from forward plan

| Item | Reason |
|------|--------|
| Baseline 006 GRANT DO-loop | Fresh-replay bootstrap |
| Payroll enum casts (4 functions) | Replay hardening; Production safe |
| `calculate_employee_platform_pay` structural drift | Extraction vs `20260801200100` |

**Reclassified from prior incorrect B:** RLS gaps that matched `20260628130500` but not validated target → **C**.

---

## Category A — no action

Blocker schema (5) + `vehicle_mileage` RLS.

---

## When SQL authoring is authorized

1. One forward migration combining all 11 Category C items above
2. Validate: RLS matrix (55/55) + staging smoke
3. Deploy only with explicit approval

**Do not** add to `supabase/migrations/` until authorized.

---

## `telegram_notification_logs` — application code investigation

- Direct client access: **NO**
- Server access: service role only
- **APPROVED FOR FORWARD REVOKE MIGRATION**

---

**TARGET SECURITY STATE RECONCILIATION COMPLETE.**  
**PRODUCTION PARITY DECISIONS COMPLETE.**  
**CATEGORY D REMAINING: 0.**  
**READY FOR FINAL FORWARD MIGRATION AUTHORING.**  
**NO PRODUCTION CHANGES PERFORMED.**
