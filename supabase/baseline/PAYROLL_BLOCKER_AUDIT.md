# PAYROLL BLOCKER AUDIT — `salary_schemes.monthly_amount`

**Branch:** `database-baseline`  
**Date:** 2026-08-13

## Question

Does `public.salary_schemes.monthly_amount` exist in the final migration-proven schema?

## Evidence

### Introduction

| Migration | Action |
|-----------|--------|
| `20260318074211_ce2d15d2-a550-4026-889a-c46208c3b4d1.sql` | `ADD COLUMN IF NOT EXISTS monthly_amount NUMERIC DEFAULT NULL` on `public.salary_schemes` |

Exact definition:

```sql
ADD COLUMN IF NOT EXISTS monthly_amount NUMERIC DEFAULT NULL;
```

Also introduced `scheme_type TEXT NOT NULL DEFAULT 'order_based'` on the same table.

### Subsequent use (never dropped)

| Migration | Reference |
|-----------|-----------|
| `20260413100000_fix_salary_rpc_flat_rate_and_scheme.sql` | Reads `salary_schemes.monthly_amount` for shift platforms |
| `20260415210000_shift_salary_fallback_full_month.sql` | JOIN `salary_schemes s` for `s.monthly_amount` |
| `20260415220000_shift_salary_always_full_month.sql` | Same |
| `20260628000004_prioritize_app_scheme_over_pricing_rules.sql` | `ss.monthly_amount` in earnings calc |
| `20260628000005_fix_preview_salary_for_month_to_use_app_salary.sql` | SELECT `s.monthly_amount` |
| `20260706100000_fix_salary_engine_insert_columns.sql` | SELECT `s.monthly_amount` in salary engine |
| `20260716000000_group_platform_orders_by_salary_scheme.sql` | JOIN uses `monthly_amount` |

### Drop / rename search

No migration contains `DROP COLUMN … monthly_amount` on `salary_schemes`.  
No rename migration exists.

## Final payroll functions (baseline 006)

These functions reference `ss.monthly_amount` / `s.monthly_amount`:

- `public.calculate_order_salary_for_app`
- `public.calculate_employee_platform_pay`
- `public.preview_salary_for_month` (if present)
- Salary engine paths inside `calculate_salary_for_employee_month`

Functions are **not stale** — they match the latest migration chain.

## Conclusion

**Column is required.** The baseline extraction omitted a live column from `005_finance_payroll.sql`.

## Repair applied

Added to `CREATE TABLE public.salary_schemes` in `005_finance_payroll.sql`:

```sql
monthly_amount NUMERIC DEFAULT NULL,
```

Matches migration `20260318074211` exactly (type, nullability, default).

## Classification

**BASELINE EXTRACTION BUG** — schema fix, not function rollback.
