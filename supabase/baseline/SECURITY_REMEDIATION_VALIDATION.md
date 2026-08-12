# SECURITY REMEDIATION VALIDATION

**STATIC VALIDATION ONLY — EXECUTABILITY NOT PROVEN.**

Approved remediation targets: `vehicle_mileage`, `locked_months`, `maintenance_logs`, `vehicle_mileage_daily`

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
| **Dropped** | Admin/operations can manage vehicle_mileage |
| **Dropped** | Ops/admin can view vehicle_mileage |
| **Created** | — (unified_* retained) |

### Final effective access

| Cmd | Expression |
|-----|------------|
| SELECT | `is_active_user AND (admin OR operations)` |
| WRITE | `is_active_user AND (admin OR operations)` |

**Remaining bypass:** NO

---

## public.locked_months

### Before

| Cmd | Policies | Effective expression |
|-----|----------|---------------------|
| SELECT | unified_select | **`is_active_user(uid)`** (any active user) |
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
| **Dropped** | unified_select_policy (broad version) |
| **Created** | unified_select_policy (admin/finance only) |

### Final effective access

| Cmd | Expression |
|-----|------------|
| SELECT | `is_active_user AND (admin OR finance)` |
| WRITE | `is_active_user AND (admin OR finance)` |

**Remaining bypass:** NO

---

## public.maintenance_logs

### Before

| Cmd | Policies | Effective expression |
|-----|----------|---------------------|
| SELECT | unified_select | **`is_active_user(uid)`** — OR-tail regression |
| INSERT | unified_insert | `is_active_user AND (admin OR operations)` |
| UPDATE | unified_update | `is_active_user AND (admin OR operations)` |
| DELETE | unified_delete | `is_active_user AND (admin OR operations)` |

**Migration chronology:**
1. `20260320100000_restrict_pii_rls.sql` — narrowed SELECT to admin + operations
2. `20260328221000_fleet_maintenance_logs_and_parts.sql` — table recreated with broad SELECT
3. `20260606000007_unified_rls_policies.sql` — unified with `OR is_active_user` tail
4. `20260628130500_fix_all_remaining_rls.sql` — copied OR-tail forward
5. No later migration changed product intent

### After

| Cmd | Policies | Effective expression |
|-----|----------|---------------------|
| SELECT | unified_select_policy (recreated) | `is_active_user AND (admin OR operations)` |
| INSERT | unified_insert_policy (unchanged) | `is_active_user AND (admin OR operations)` |
| UPDATE | unified_update_policy (unchanged) | `is_active_user AND (admin OR operations)` |
| DELETE | unified_delete_policy (unchanged) | `is_active_user AND (admin OR operations)` |

### Changes

| Action | Policy |
|--------|--------|
| **Dropped** | unified_select_policy (broad OR-tail version) |
| **Created** | unified_select_policy (admin/operations only) |

### Final effective access

| Cmd | Expression |
|-----|------------|
| SELECT | `is_active_user AND (admin OR operations)` |
| WRITE | `is_active_user AND (admin OR operations)` |

**Remaining bypass:** NO

---

## public.vehicle_mileage_daily

### Before

| Cmd | Policies | Effective expression |
|-----|----------|---------------------|
| SELECT | unified_select | **`is_active_user(uid)`** — OR-tail regression |
| INSERT | unified_insert | `is_active_user AND (admin OR operations OR finance)` |
| UPDATE | unified_update | `is_active_user AND (admin OR operations OR finance)` |
| DELETE | unified_delete | `is_active_user AND (admin OR operations OR finance)` |

**Migration chronology:**
1. `20260320100000_restrict_pii_rls.sql` — admin + operations
2. `20260324120001_vehicle_mileage_daily_rls_finance.sql` — **last intentional role set:** admin + operations + finance + hr (SELECT)
3. `20260606000006_consolidate_rls_policies.sql` — `combined_select_policy` added `OR is_active_user` tail
4. `20260606000007_unified_rls_policies.sql` — unified with same OR-tail
5. `20260628130500_fix_all_remaining_rls.sql` — copied forward
6. No later migration changed product intent

### After

| Cmd | Policies | Effective expression |
|-----|----------|---------------------|
| SELECT | unified_select_policy (recreated) | `is_active_user AND (admin OR operations OR finance OR hr)` |
| INSERT | unified_insert_policy (unchanged) | `is_active_user AND (admin OR operations OR finance)` |
| UPDATE | unified_update_policy (unchanged) | `is_active_user AND (admin OR operations OR finance)` |
| DELETE | unified_delete_policy (unchanged) | `is_active_user AND (admin OR operations OR finance)` |

### Changes

| Action | Policy |
|--------|--------|
| **Dropped** | unified_select_policy (broad OR-tail version) |
| **Created** | unified_select_policy (admin/operations/finance/hr) |

### Final effective access

| Cmd | Expression |
|-----|------------|
| SELECT | `is_active_user AND (admin OR operations OR finance OR hr)` |
| WRITE | `is_active_user AND (admin OR operations OR finance)` |

**Remaining bypass:** NO — hr can SELECT but not INSERT/UPDATE/DELETE (matches pre-regression intent: hr read-only on daily mileage)

---

## Post-remediation policy counts

| Table | SELECT | INSERT | UPDATE | DELETE |
|-------|--------|--------|--------|--------|
| vehicle_mileage | 1 | 1 | 1 | 1 |
| locked_months | 1 | 1 | 1 | 1 |
| maintenance_logs | 1 | 1 | 1 | 1 |
| vehicle_mileage_daily | 1 | 1 | 1 | 1 |

**Remaining bypasses:** none identified for these four tables.

---

## Files updated

- `supabase/baseline/SECURITY_REMEDIATION_MIGRATION.sql` — forward-only candidate (4 tables)
- `supabase/baseline/007_final_rls.sql` — post-remediation fresh-database state
- `supabase/baseline/UNDECIDED_RLS_PRODUCT_DEPENDENCY_AUDIT.md` — product dependency audit (7 tables, read-only)

## Database execution

**NO** — not executed against any database.

**STATIC VALIDATION ONLY — EXECUTABILITY NOT PROVEN.**

**STOPPED FOR FINAL SECURITY HUMAN REVIEW.**  
**DO NOT MERGE OR APPLY TO PRODUCTION.**
