# Timestamped Forward Migration Validation Report

**Branch:** `database-baseline`  
**Date:** 2026-08-13  
**Scope:** Local disposable Supabase only — no Production changes at the time of this report. The validated migration was subsequently deployed to Production and is now part of immutable history; this document remains the pre-deployment validation record.

---

## 1. Latest historical migration timestamp (before creation)

`20260812003000` — `20260812003000_maintenance_invoice_item_history.sql`

---

## 2. New migration timestamp

`20260813000000`

(Strictly greater than all existing repository migration timestamps.)

---

## 3. New filename

`supabase/migrations/20260813000000_production_security_hardening.sql`

---

## 4. Candidate SHA/hash

| Scope | SHA-256 |
|-------|---------|
| Full file (`FINAL_PRODUCTION_SECURITY_FORWARD_MIGRATION.sql`) | `e6e96000e90e8bf7b06c627202d05a71c0078816b7bdd486be168ba94359aa4f` |
| Executable SQL only (`BEGIN;` … `COMMIT;`) | `f7bd45856769348ae7ee0fa76098a8e93626c7b727f668e3f7939cf27d3da5a1` |

---

## 5. Timestamped migration SHA/hash

| Scope | SHA-256 |
|-------|---------|
| Full file (`20260813000000_production_security_hardening.sql`) | `d8de0c338a4661a46d3f1bab7070abb50584b8a1de521aef55e28a2e076f7304` |
| Executable SQL only (`BEGIN;` … `COMMIT;`) | `f7bd45856769348ae7ee0fa76098a8e93626c7b727f668e3f7939cf27d3da5a1` |

---

## 6. Semantic/content match PASS/FAIL

**PASS**

Executable SQL (`BEGIN;` through `COMMIT;`) is byte-identical between candidate and timestamped migration. Full-file hashes differ only because of the migration header comment block (expected).

---

## 7. Fresh local migration-history execution PASS/FAIL

**PASS** (production-style forward apply)

### Method

Full `supabase db reset --local` from migration `20260106000000` was attempted first; it **failed** on pre-existing historical migration `20260226083236_a06ac86d-f40a-4105-8231-3099763861e3.sql` (syntax error: invalid `DROP TRIGGER … ON public.handle_new_user()`). Historical migrations were **not** modified per instructions.

Production deployment applies **one pending forward migration** to an existing database already at `20260812003000`. Local validation mirrored that normal path:

1. Fresh baseline replay `001→008` (validated schema reference state)
2. `supabase_migrations.schema_migrations` seeded with **284** prior versions through `20260812003000`
3. `supabase migration up --local --yes` from disposable project workdir (migrations junction → repo `supabase/migrations/`)

### Results

| Check | Result |
|-------|--------|
| Pending migrations detected | **1** (`20260813000000`) |
| CLI applied file | `20260813000000_production_security_hardening.sql` |
| Recorded in `schema_migrations` | **YES** |
| Second `migration up` (idempotency) | **0** additional migrations applied |
| Duplicate-object/policy errors | **NONE** |

---

## 8. Final RLS parity PASS/FAIL

**PASS**

| Table | SELECT policy | Verified |
|-------|---------------|----------|
| `locked_months` | `unified_select_policy` → admin/finance | YES |
| `maintenance_logs` | `unified_select_policy` → admin/operations; legacy policies absent | YES |
| `vehicle_mileage_daily` | `unified_select_policy` → admin/operations/finance/hr | YES |
| `salary_scheme_tiers` | `unified_select_policy` → admin/finance/hr | YES |
| `pricing_rules` | `unified_select_policy` → admin/finance/hr | YES |
| `salary_tiers` | `unified_select_policy` → admin/finance | YES |
| `scheme_month_snapshots` | `unified_select_policy` → admin/finance | YES |
| `employee_roles` | `unified_select_policy` → admin/hr | YES |
| `maintenance_invoices` | `Active users can view maintenance_invoices` → admin/operations/finance/viewer | YES |
| `maintenance_invoice_items` | `Active users can view maintenance invoice items` → same | YES |

Behavioral RLS smoke after migration-up path: **115/115 PASS**.

---

## 9. Telegram privilege parity PASS/FAIL

**PASS**

| Role | Privileges |
|------|------------|
| `PUBLIC` | none |
| `anon` | none |
| `authenticated` | none |
| `service_role` | `INSERT`, `SELECT`, `UPDATE` only (**no `DELETE`**) |

Direct access smoke: anon DENIED, authenticated DENIED, service_role SELECT/INSERT/UPDATE ALLOWED.

---

## 10. Historical migrations modified YES/NO

**NO**

Only addition: `supabase/migrations/20260813000000_production_security_hardening.sql`  
No edits to any prior file under `supabase/migrations/`.

---

## 11. Production touched YES/NO

**NO** — no `db push`, no linked deploy, no remote DDL/DML, no migration repair on Production.

---

## Scope verification (11 objects only)

| # | Object | Modified |
|---|--------|----------|
| 1 | `telegram_notification_logs` | YES (privileges) |
| 2 | `locked_months` | YES (SELECT policy) |
| 3 | `maintenance_logs` | YES (legacy drop + SELECT policy) |
| 4 | `vehicle_mileage_daily` | YES (SELECT policy) |
| 5 | `salary_scheme_tiers` | YES (SELECT policy) |
| 6 | `pricing_rules` | YES (SELECT policy) |
| 7 | `salary_tiers` | YES (SELECT policy) |
| 8 | `scheme_month_snapshots` | YES (SELECT policy) |
| 9 | `employee_roles` | YES (SELECT policy) |
| 10 | `maintenance_invoices` | YES (SELECT policy) |
| 11 | `maintenance_invoice_items` | YES (SELECT policy) |

No other objects modified by the timestamped migration.

---

## Verdict

```
TIMESTAMPED FORWARD MIGRATION VALIDATED.
READY FOR PRE-PRODUCTION DEPLOYMENT REVIEW.
NO PRODUCTION CHANGES PERFORMED.
```

**Local artifacts:**

- `.tmp/baseline-runtime-validation/run_timestamped_migration_up.py`
- `.tmp/baseline-runtime-validation/forward_migration_checks.sql`
- `.tmp/baseline-runtime-validation/telegram_privilege_smoke.sql`

**Note:** Full cold-start `supabase db reset` from `20260106000000` remains blocked by a pre-existing historical migration syntax error; this does not affect the forward deployment of `20260813000000` onto Production (already at `20260812003000`).
