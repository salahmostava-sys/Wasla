# Final Forward Migration Validation Report

**Branch:** `database-baseline`  
**Date:** 2026-08-13  
**Scope:** Local disposable Supabase only — no Production changes.

---

## 1. Candidate filename

`supabase/baseline/FINAL_PRODUCTION_SECURITY_FORWARD_MIGRATION.sql`

---

## 2. Exact objects modified

| # | Object | Change type | Details |
|---|--------|-------------|---------|
| 1 | `public.telegram_notification_logs` | **Privileges** | `REVOKE ALL` from `PUBLIC`, `anon`, `authenticated`, `service_role`; `GRANT SELECT, INSERT, UPDATE` to `service_role` only (no `DELETE`) |
| 2 | `public.locked_months` | **RLS SELECT** | Replace `unified_select_policy` → `active AND (admin OR finance)` |
| 3 | `public.maintenance_logs` | **RLS SELECT + legacy cleanup** | Drop `"Active users can view maintenance_logs"`, `"Operations/admin can manage maintenance_logs"`; replace `unified_select_policy` → `active AND (admin OR operations)` |
| 4 | `public.vehicle_mileage_daily` | **RLS SELECT** | Replace `unified_select_policy` → `active AND (admin OR operations OR finance OR hr)` |
| 5 | `public.salary_scheme_tiers` | **RLS SELECT** | Replace `unified_select_policy` → `active AND (admin OR finance OR hr)` |
| 6 | `public.pricing_rules` | **RLS SELECT** | Replace `unified_select_policy` → `active AND (admin OR finance OR hr)` |
| 7 | `public.salary_tiers` | **RLS SELECT** | Replace `unified_select_policy` → `active AND (admin OR finance)` |
| 8 | `public.scheme_month_snapshots` | **RLS SELECT** | Replace `unified_select_policy` → `active AND (admin OR finance)` |
| 9 | `public.employee_roles` | **RLS SELECT** | Replace `unified_select_policy` → `active AND (admin OR hr)` |
| 10 | `public.maintenance_invoices` | **RLS SELECT** | Replace `"Active users can view maintenance_invoices"` → `active AND (admin OR operations OR finance OR viewer)` |
| 11 | `public.maintenance_invoice_items` | **RLS SELECT** | Replace `"Active users can view maintenance invoice items"` → same role set as invoices |

**Helpers used:** `is_active_user(auth.uid())`, `has_role(auth.uid(), …::public.app_role)` — same style as `007_final_rls.sql`.

**Not modified:** write policies, unrelated tables, historical files under `supabase/migrations/`.

---

## 3. Local apply PASS/FAIL

| Step | Result |
|------|--------|
| Fresh replay baseline `001→008` | **PASS** |
| Apply `FINAL_PRODUCTION_SECURITY_FORWARD_MIGRATION.sql` | **PASS** |
| Idempotent re-apply (second run) | **PASS** |
| `forward_migration_checks.sql` | **PASS** |
| `telegram_privilege_smoke.sql` | **PASS** |
| `behavioral_validation.py` (115 checks) | **PASS** (115/115) |

---

## 4. RLS behavior matrix

Authenticated role SELECT smoke tests (seed data present; inactive user excluded):

| Table | admin | finance | hr | operations | viewer |
|-------|:-----:|:-------:|:--:|:----------:|:------:|
| `locked_months` | YES | YES | NO | NO | NO |
| `maintenance_logs` | YES | NO | NO | YES | NO |
| `vehicle_mileage_daily` | YES | YES | YES | YES | NO |
| `salary_scheme_tiers` | YES | YES | YES | NO | NO |
| `pricing_rules` | YES | YES | YES | NO | NO |
| `salary_tiers` | YES | YES | NO | NO | NO |
| `scheme_month_snapshots` | YES | YES | NO | NO | NO |
| `employee_roles` | YES | NO | YES | NO | NO |
| `maintenance_invoices` | YES | YES | NO | YES | YES |
| `maintenance_invoice_items` | YES | YES | NO | YES | YES |

All matrix cells **PASS** via `behavioral_validation.py` RLS SELECT + negative checks.

---

## 5. Privilege behavior (`telegram_notification_logs`)

| Role | Direct table access | Result |
|------|---------------------|--------|
| `anon` | SELECT | **DENIED** |
| `authenticated` | SELECT | **DENIED** |
| `service_role` | SELECT | **ALLOWED** |
| `service_role` | INSERT | **ALLOWED** |
| `service_role` | UPDATE | **ALLOWED** |
| `service_role` | DELETE | **NOT GRANTED** (explicit revoke + no grant) |

Post-migration grants: `service_role` → `INSERT,SELECT,UPDATE` only.

---

## 6. Write-policy regression

Snapshot of non-SELECT policies on all 10 RLS tables **before** vs **after** forward migration:

```
FC: no differences encountered
```

Write-policy counts unchanged per table:

| Table | write policies |
|-------|----------------|
| `locked_months` | 3 |
| `maintenance_logs` | 3 |
| `vehicle_mileage_daily` | 3 |
| `salary_scheme_tiers` | 3 |
| `pricing_rules` | 3 |
| `salary_tiers` | 3 |
| `scheme_month_snapshots` | 3 |
| `employee_roles` | 3 |
| `maintenance_invoices` | 1 |
| `maintenance_invoice_items` | 1 |

RLS write smoke tests (18 cases): **18/18 PASS**.

---

## 7. Payroll regression

| Check | Result |
|-------|--------|
| Tier boundary calculations (`calculate_order_salary_for_app`) | **PASS** |
| Order-based month calc | **PASS** |
| Advance installment deduction | **PASS** |
| Pending salary UPDATE allowed | **PASS** |
| Direct approve UPDATE blocked | **PASS** |
| `approve_salary_records` RPC | **PASS** |
| Approved salary UPDATE blocked | **PASS** |
| Approved salary DELETE blocked | **PASS** |

---

## 8. Maintenance regression

| Check | Result |
|-------|--------|
| `maintenance_logs` legacy policies absent | **PASS** |
| Operations INSERT on `maintenance_logs` | **PASS** |
| Operations INSERT on `maintenance_invoices` / items | **PASS** |
| Viewer SELECT on invoices/items | **PASS** |
| HR denied on invoices/items | **PASS** |

---

## 9. Telegram server compatibility

| Check | Result |
|-------|--------|
| `service_role` SELECT on `telegram_notification_logs` | **PASS** |
| `service_role` INSERT smoke row | **PASS** |
| `service_role` UPDATE smoke row | **PASS** |
| `service_role` DELETE not granted | **PASS** |
| Client roles (`anon`/`authenticated`) direct access denied | **PASS** |

Server workflows using `getAdminClient()` / service role remain valid.

---

## 10. Production touched

**NO** — no linked Production DDL/DML, no `db push`, no migration repair, no remote history changes.

---

## 11. Historical migrations modified

**NO** — no files under `supabase/migrations/` created or edited.

---

## Additional regression (orders / attendance)

| Check | Result |
|-------|--------|
| HR attendance insert | **PASS** |
| HR daily_orders upsert | **PASS** |
| `rider_profile_performance_rpc` | **PASS** |
| `calculate_salary_for_month` | **PASS** |

---

## Verdict

```
FINAL FORWARD MIGRATION CANDIDATE VALIDATED.
READY FOR TIMESTAMPED MIGRATION CREATION.
NO PRODUCTION CHANGES PERFORMED.
```

**Local artifacts:**

- `.tmp/baseline-runtime-validation/forward_behavioral_results.json`
- `.tmp/baseline-runtime-validation/forward_migration_checks.sql`
- `.tmp/baseline-runtime-validation/telegram_privilege_smoke.sql`
- `.tmp/baseline-runtime-validation/write_policies_before.txt`
- `.tmp/baseline-runtime-validation/write_policies_after.txt`
