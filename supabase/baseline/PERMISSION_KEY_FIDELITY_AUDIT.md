# PERMISSION KEY FIDELITY AUDIT — salary / salaries

**Branch:** `database-baseline`  
**Date:** 2026-08-13

## Canonical permission key

**`salaries`** (plural) — stored in `user_permissions.permission_key`.

## Legacy alias behavior

RLS policies and RPCs call `has_permission('salary', …)` (singular).  
The alias is resolved by `public._permission_resource_key`:

```sql
WHEN 'salary' THEN 'salaries'
```

Introduced in `20260712000000_user_permissions_source_of_truth.sql`.

| Caller surface | Input | Lookup key |
|----------------|-------|------------|
| RLS (`007_final_rls.sql`) | `'salary'` | `'salaries'` |
| RPCs (`approve_salary_records`) | `'salary'` via `private.has_permission` | `'salaries'` |
| Frontend `usePermissions('salaries')` | page key `'salaries'` | direct `'salaries'` row |
| `roles.permissions` JSON (008 seed) | `'salary'` | UI template only, not DB lookup |

## Source migrations

| Migration | Effect |
|-----------|--------|
| `20260324213000_seed_roles_permissions_matrix.sql` | Role JSON uses `'salary'` key (template metadata) |
| `20260712000000_user_permissions_source_of_truth.sql` | `_permission_resource_key`; maps `salary` → `salaries` |
| `20260712002000_backfill_user_permissions_source_of_truth.sql` | Inserts rows with `permission_key = 'salaries'` |
| `20260726000000_salary_approval_endpoint.sql` | `can_approve` backfill on `permission_key = 'salaries'` |

## Baseline inconsistency found

1. **`public.has_permission`** used `can_edit` for `'approve'` action; **`private.has_permission`** correctly uses `can_approve` (from `20260726000000`).
2. **008** lacked `user_permissions` backfill — fresh DB had no permission rows.
3. Behavioral test harness seeded `permission_key = 'salary'` instead of `'salaries'`.

## Application usage (read-only)

| Consumer | Key used |
|----------|----------|
| `frontend/shared/hooks/usePermissions.ts` | Page keys like `'salaries'`, `'employees'` |
| `frontend/services/permissionsService.ts` | Reads `user_permissions.permission_key` as-is |
| RLS | Singular `'salary'` passed to `has_permission()` |

No application change required — alias layer is intentional.

## Repairs applied

1. **`006_functions_triggers_views.sql`** — align `public.has_permission` approve branch with `private.has_permission` (`can_approve`).
2. **`008_reference_data.sql`** — add backfill from `20260712002000` + `can_approve` update from `20260726000000`.

## Classification

**FUNCTION BUG** (public wrapper) + **BASELINE EXTRACTION BUG** (missing 008 backfill).
