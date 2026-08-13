# EFFECTIVE RLS AUDIT — Fifth Pass

## Reconciliation Summary

| Metric | Count | Notes |
|--------|------:|-------|
| Historical `CREATE POLICY` (all migrations) | **1017** | Full-statement scan |
| Historical `DROP POLICY IF EXISTS` | **1291** | Includes storage + public |
| Same-name replacements | **709** | DROP removed prior active name before CREATE |
| Final active policies (public replay) | **260** | Chronological replay, public schema |
| Policies emitted in `007_final_rls.sql` (post-repair) | **260** | Rebuilt from replay + 2 lowercase maintenance_invoice_items policies |
| Fourth-pass reported count | 157 | **Incorrect** — retained superseded policies |

**Math:** Previous `007` had 157 CREATE statements including **94 superseded** policies that migrations had dropped. After fifth-pass rebuild: 260 final public policies, **0** stale names vs replay.

## Supersession Examples Fixed in 007

| Table | Dropped (migration) | Was incorrectly kept in old 007 |
|-------|---------------------|----------------------------------|
| app_hybrid_rules | 4× "Authenticated users can …" (`20260606000007`) | Yes — **removed** |
| daily_shifts | 4× "Authenticated users can …" (`20260606000007`) | Yes — **removed** |
| locked_months | combined_*, legacy manage/select (`20260606000007`) | Yes — **removed** |
| profiles | combined_update, legacy admin/self update (`20260606000007`) | Partial — now unified + `20260725233000` select |

## Confirmed Issue: app_hybrid_rules (FIXED in baseline)

### Before repair (PARALLEL ACTIVE POLICIES)
| Command | Policies | Effective USING/WITH CHECK (OR combined) |
|---------|----------|----------------------------------------|
| DELETE | `Authenticated users can delete…`, `unified_delete_policy` | `is_active_user(uid)` **OR** `(is_active_user AND (has_permission apps write OR salary_schemes write))` |
| INSERT | `Authenticated users can insert…`, `unified_insert_policy` | Same OR pattern — **any active user could insert** |
| UPDATE | `Authenticated users can update…`, `unified_update_policy` | Same bypass |
| SELECT | `Authenticated users can view…`, `unified_select_policy` | Broad OR permission-based |

**Simplified meaning:** Write ops reduced to `is_active_user(auth.uid())` because broad policy OR-ed with restrictive policy.

**Source migrations:** Created `20260405000000`; broad policies dropped `20260606000007`; unified hardened `20260725230000`.

### After repair
Only `unified_*` policies remain — effective write access requires `has_permission('apps','write') OR has_permission('salary_schemes','write')`.

## PARALLEL ACTIVE POLICIES — Production (documented, not silently fixed)

Migration replay shows these groups still have **multiple permissive policies** in final chronology:

### public.vehicle_mileage — SELECT
| Policy | Expression | Source |
|--------|------------|--------|
| Ops/admin can view vehicle_mileage | `is_active_user AND (admin OR operations)` | `20260320100000` — **never dropped** |
| unified_select_policy | `(admin OR operations) OR is_active_user` | `20260606000007`, updated `20260628130500` |

**Effective SELECT:** `(is_active_user AND (admin OR operations)) OR unified_expression` → still broad for any active user via unified branch.

**Classification:** PRODUCTION SECURITY ISSUE — migration never dropped legacy policy when unified policies were added.

### public.vehicle_mileage — ALL (manage)
| Policy | Notes |
|--------|-------|
| Admin/operations can manage vehicle_mileage | Never dropped in `20260606000007` |
| unified_insert/update/delete | Added alongside |

**Effective writes:** OR combines role-restricted ALL policy with unified policies.

### public.locked_months — SELECT (post-migration intent)
`unified_select_policy` (`20260628130500`) includes trailing `OR is_active_user(auth.uid())` making SELECT effectively **any active user**.

**Classification:** PRODUCTION SECURITY ISSUE — intentional migration expression, not baseline invention.

## Security-Sensitive Tables — Effective Summary

| Table | Risk | Effective write (simplified) | Status |
|-------|------|---------------------------|--------|
| app_hybrid_rules | High | Permission-gated (fixed in 007) | **Repaired in baseline** |
| salary_schemes | High | unified_* + role/permission checks | OK in 007 |
| salary_scheme_tiers | High | unified_* + role/permission checks | OK in 007 |
| pricing_rules | High | unified with OR fallback on SELECT | Review SELECT breadth |
| trade_registers | High | unified_select permission-gated; legacy dropped | OK in 007 |
| user_permissions | High | Admin manage + unified policies | OK |
| user_roles | High | Admin/settings delegated policies | OK |
| locked_months | Medium | SELECT broad via OR is_active_user | **PRODUCTION SECURITY ISSUE** |
| vehicle_mileage | Medium | Parallel legacy + unified | **PRODUCTION SECURITY ISSUE** |

## app_hybrid_rules — Final Effective (post-repair)

| Cmd | Role target | Effective |
|-----|-------------|-----------|
| SELECT | authenticated | `is_active_user AND (has_permission apps view OR salaries view)` |
| INSERT | authenticated | `is_active_user AND (has_permission apps write OR salary_schemes write)` |
| UPDATE | authenticated | Same as INSERT |
| DELETE | authenticated | Same as INSERT |

No remaining OR bypass from dropped broad policies.
