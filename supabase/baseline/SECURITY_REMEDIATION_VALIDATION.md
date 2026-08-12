# SECURITY REMEDIATION VALIDATION

**STATIC VALIDATION ONLY — EXECUTABILITY NOT PROVEN.**

---

## public.vehicle_mileage

### Before

| Cmd | Parallel policies | Effective expression |
|-----|-------------------|---------------------|
| SELECT | Ops/admin can view, unified_select, ALL (via manage) | `is_active_user AND (admin OR operations)` |
| INSERT | Admin/operations manage (ALL), unified_insert | `is_active_user AND (admin OR operations)` |
| UPDATE | Admin/operations manage (ALL), unified_update | `is_active_user AND (admin OR operations)` |
| DELETE | Admin/operations manage (ALL), unified_delete | `is_active_user AND (admin OR operations)` |

### After

| Cmd | Policies | Effective expression |
|-----|----------|---------------------|
| SELECT | unified_select_policy only | `is_active_user AND (admin OR operations)` |
| INSERT | unified_insert_policy only | `is_active_user AND (admin OR operations)` |
| UPDATE | unified_update_policy only | `is_active_user AND (admin OR operations)` |
| DELETE | unified_delete_policy only | `is_active_user AND (admin OR operations)` |

### Changes

| Action | Policy |
|--------|--------|
| **Removed** | Admin/operations can manage vehicle_mileage |
| **Removed** | Ops/admin can view vehicle_mileage |
| **Added** | — (unified_* retained) |

### Validation

- Unintended parallel bypass: **eliminated** (0 parallel groups remain)
- Effective access matches intended: **YES**
- Remaining bypasses: **none**

---

## public.locked_months

### Before

| Cmd | Parallel policies | Effective expression |
|-----|-------------------|---------------------|
| SELECT | unified_select only | **`is_active_user(uid)`** (any active user) |
| INSERT | unified_insert | `is_active_user AND (admin OR finance)` |
| UPDATE | unified_update | `is_active_user AND (admin OR finance)` |
| DELETE | unified_delete | `is_active_user AND (admin OR finance)` |

### After

| Cmd | Policies | Effective expression |
|-----|----------|---------------------|
| SELECT | unified_select_policy (recreated) | `is_active_user AND (admin OR finance)` |
| INSERT | unified_insert_policy | `is_active_user AND (admin OR finance)` |
| UPDATE | unified_update_policy | `is_active_user AND (admin OR finance)` |
| DELETE | unified_delete_policy | `is_active_user AND (admin OR finance)` |

### Changes

| Action | Policy |
|--------|--------|
| **Removed** | unified_select_policy (broad version) |
| **Added** | unified_select_policy (admin/finance only) |

### Validation

- SELECT no longer reduces to any active user: **YES**
- Effective access matches intended: **YES**
- Remaining bypasses: **none**

---

## Remaining parallel policy groups (post-remediation)

| Table | Command | Policy count |
|-------|---------|-------------|
| vehicle_mileage | SELECT/INSERT/UPDATE/DELETE | 1 each |
| locked_months | SELECT/INSERT/UPDATE/DELETE | 1 each |

**Remaining bypasses:** none identified for these two tables.

---

## Files updated

- `supabase/baseline/SECURITY_REMEDIATION_MIGRATION.sql` — forward-only candidate
- `supabase/baseline/007_final_rls.sql` — post-remediation fresh-database state

## Database execution

**NO** — not executed against any database.
