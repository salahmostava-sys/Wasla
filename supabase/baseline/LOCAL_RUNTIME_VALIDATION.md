# LOCAL RUNTIME VALIDATION

**Branch:** `database-baseline`  
**Date:** 2026-08-12  
**Result:** **BASELINE RUNTIME EXECUTION PASSED** (001–008, uninterrupted fresh replay #21)

---

## 1. Local environment

| Item | Value |
|------|-------|
| Workspace | `d:\Wasla\.tmp\baseline-runtime-validation\` (disposable, gitignored) |
| Supabase project id | `baseline-runtime-validation` (not linked to remote) |
| Database URL | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| Container | `supabase_db_baseline-runtime-validation` |
| Port proof | `0.0.0.0:54322` / `[::]:54322` (localhost only) |

## 2. Tooling versions

| Tool | Version |
|------|---------|
| Docker | 29.7.2 |
| Supabase CLI | 2.110.0 |

## 3. Proof target was LOCAL

- Disposable stack started with `supabase start` inside `.tmp/baseline-runtime-validation/` only.
- **Never** used `--linked`, `db push`, migration repair, or remote SQL.
- DB hostname verified: `127.0.0.1:54322`.
- No production/staging credentials or project linkage.

## 4. Files executed (order)

| # | File | Final replay #21 |
|---|------|------------------|
| 001 | `001_core_schema.sql` | SUCCESS |
| 002 | `002_auth_permissions.sql` | SUCCESS |
| 003 | `003_operations.sql` | SUCCESS |
| 004 | `004_fleet.sql` | SUCCESS |
| 005 | `005_finance_payroll.sql` | SUCCESS |
| 006 | `006_functions_triggers_views.sql` | SUCCESS |
| 007 | `007_final_rls.sql` | SUCCESS |
| 008 | `008_reference_data.sql` | SUCCESS |

Execution used `psql -v ON_ERROR_STOP=1` (via `docker exec`).

## 5. Failures encountered (repair loop)

Early blockers (syntax / missing columns) through mid-session fixes on 003–005. Major 006 extraction gaps (private schema helpers, views, ordering). Final 007 blocker: missing `supervisor_targets` table and `public.advance_in_my_company` wrapper.

Representative errors fixed:

| Phase | Error | Classification |
|-------|-------|----------------|
| 003 | `,,` / split `CONSTRAINT name,` + `CHECK` | Baseline extraction syntax |
| 004 | `rental_monthly_amount` missing on `vehicles` | Missing column in CREATE TABLE |
| 005 | Empty `check_treasury_transaction_types` body | Extraction truncation |
| 006 | `private.assign_platform_account` missing | Missing impl + missing `ALTER … SET SCHEMA private` |
| 006 | `private.get_company_branding` missing | Missing impl + schema move |
| 006 | `private.replace_daily_orders_month_rpc` missing | Missing impl + schema move |
| 006 | `v_rider_*` views missing | Missing view DDL |
| 006 | `_const_work_orders` used before defined | Dependency order |
| 006 | `leave_requests` table missing | Missing table in 005 |
| 006 | `dashboard_overview` before RPC overloads | Dependency order |
| 006 | Duplicate `performance_dashboard_rpc` | Missing rename-to-private step |
| 006 | `log_admin_action_cud` missing | Missing function body |
| 003 | `employees.city`, `sponsorship_status`, telegram columns | Missing columns |
| 007 | `advance_in_my_company(uuid)` not found | Missing public wrapper after private move |
| 007 | `supervisor_targets` does not exist | Missing table in 003 |

## 6. Repairs made (baseline files only)

Modified under `supabase/baseline/` only:

- `003_operations.sql` — syntax, columns (`city`, `sponsorship_status`, `license_status`, telegram fields, `trade_registers.tax_number`, `supervisor_targets`)
- `004_fleet.sql` — `rental_monthly_amount`, syntax
- `005_finance_payroll.sql` — constraints, `leave_ledger` CHECK, treasury CHECK, `leave_requests` table
- `006_functions_triggers_views.sql` — private auth/RPC implementations, schema migration block, views, wrappers, ordering fixes, missing triggers/functions
- **Not modified:** `supabase/migrations/`, production, remote DB

## 7. Full fresh replays

**21** complete destroy-and-replay cycles (`supabase stop --no-backup` → `supabase start` → 001→008).

Passing uninterrupted replay: **#21**.

## 8. Final per-file result

All **001–008: SUCCESS** on replay #21.

## 9–14. Post-execution structural counts

| Metric | Count | Audit expectation |
|--------|------:|-------------------|
| Public tables | 77 | — |
| RLS-enabled public tables | 76 | — |
| Public functions | 121 | — |
| Private functions | 18 | — |
| Public policies | 258 | ~260 (archive/STATIC_EXECUTION_AUDIT) |
| Public views | 3 | performance read models added in repair |
| Triggers | 81 | — |

Core objects verified:

- `public.app_role` enum: **YES**
- `public.roles`, `user_roles`, `user_permissions`: **YES**
- Reference roles seeded (`admin`, `hr`, `finance`, `accountant`, `operations`, `viewer`): **6/6**

## 15. Final 11 remediation policies (catalog validation)

Schema-level spot check on `pg_policies` after successful replay:

| Table | Verified |
|-------|----------|
| `vehicle_mileage` | YES — admin + operations |
| `locked_months` | YES — admin + finance |
| `maintenance_logs` | YES — admin + operations |
| `vehicle_mileage_daily` | YES — SELECT: admin/operations/finance/hr; writes: admin/operations/finance |
| `salary_scheme_tiers` | YES — admin + finance (+ hr SELECT) |
| `pricing_rules` | YES — admin + finance (+ hr SELECT) |
| `salary_tiers` | YES — admin + finance |
| `scheme_month_snapshots` | YES — admin + finance |
| `employee_roles` | YES — admin + hr |
| `maintenance_invoices` | YES — admin/operations/finance/viewer SELECT; admin/operations ALL |
| `maintenance_invoice_items` | YES — admin/operations/finance/viewer SELECT; admin/operations INSERT |

Behavioral authenticated-user tests: **not performed** (separate phase).

## 16–18. Safety checklist

| Question | Answer |
|----------|--------|
| Existing migrations modified? | **NO** |
| Production touched? | **NO** |
| Remote database touched? | **NO** |

---

## Outcome

**BASELINE RUNTIME EXECUTION PASSED.**  
**STOPPED BEFORE BEHAVIORAL VALIDATION.**

Policy count (258 vs ~260) and simplified `rider_profile_performance_rpc` body are noted for follow-up hardening; they did not block DDL replay.
