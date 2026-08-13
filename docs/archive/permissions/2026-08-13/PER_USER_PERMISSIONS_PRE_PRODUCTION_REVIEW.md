# Per-User Permissions + Super Admin — Pre-Production Review

**Branch:** `feature/user-permissions-ui`  
**Date:** 2026-08-13  
**Linked project:** Muhimmat (`plxpehtkabmfkdlgjyin`)  
**Reviewer action:** Read-only Production inspection + logical backup export. **No migrations applied. No app deploy.**

---

## Executive verdict

```
PERMISSIONS PRE-PRODUCTION REVIEW PASSED.
EXACTLY TWO MIGRATIONS READY FOR PRODUCTION.
AWAITING HUMAN APPROVAL TO DEPLOY.
```

---

## 1. Current Production latest migration

| Field | Value |
|-------|-------|
| Latest applied (remote) | `20260813000000_production_security_hardening.sql` |
| Verified via | `supabase migration list --linked` |

---

## 2. Pending migration count

**2** (exactly as expected)

---

## 3. Pending filenames / order

| # | Migration |
|---|-----------|
| 1 | `20260813140000_effective_permission_precedence.sql` |
| 2 | `20260813150000_profiles_super_admin.sql` |

Verified via:

- `supabase migration list --linked` — only these two show `remote` empty
- `supabase db push --linked --dry-run` — would push exactly these two, in order

---

## 4. Backup verified

**YES**

| File | Size | SHA-256 |
|------|------|---------|
| `.backups/pre-permissions-production-2026-08-13/schema.sql` | 561,488 bytes | `ec7117f2ed091722cda0155a0d5a8a5067d0df9afecb397b1917eb5682a952bf` |
| `.backups/pre-permissions-production-2026-08-13/data.sql` | 61,359,051 bytes | `296f6d6d54fa75d918c372c23d8673a18235aecf7b5c74c6dd583b85cd6d3741` |
| `.backups/pre-permissions-production-2026-08-13/roles.sql` | 358 bytes | `4350a72b5ec109888e740c17f3eb4da2fcd95ab73af26499538ed0bf615db543` |

- Created via `supabase db dump --linked` (schema, `--data-only --use-copy`, `--role-only`)
- All commands exited 0; all files non-empty
- `.backups/` confirmed gitignored (`.gitignore:105`)
- **Separate from** earlier `.backups/pre-production-2026-08-13/` security-deployment backup
- Sanity check: Production row counts at backup time — profiles 6, employees 98, user_permissions 135, salary_records 8, daily_orders 6392

Full disposable restore was not run (would disrupt local validation stack). File sizes and Production counts provide cross-check.

---

## 5. Bootstrap user verified

**YES**

| Check | Result |
|-------|--------|
| `auth.users` case-insensitive match for `Salah@gmail.com` | **1** row |
| Corresponding `profiles` row | Present |
| Profile active | `is_active = true` |
| Stored email casing | `salah@gmail.com` (case-insensitive match confirmed) |
| Profile UUID | `55041cb0-d7af-433f-ae98-cae1518ab738` (non-secret identifier for deploy checklist) |

Migration bootstrap will set `profiles.is_super_admin = true` for this account. No auth user creation in migration.

---

## 6. Existing-user permission impact

**6 active Production users.** All have **22–24 explicit `user_permissions` rows** (none rely solely on role-template fallback).

| Masked user | Role | Perm rows | Notes |
|-------------|------|-----------|-------|
| abd*** | admin | 23 | Full allow on sensitive modules |
| f@m*** | admin | 22 | Full allow on sensitive modules |
| sal*** | admin | 24 | Becomes **Super Admin** after 131500 (access gain, not loss) |
| ahm*** | operations | 22 | Explicit DENY: salaries, advances, settings |
| esl*** | operations | 22 | Explicit DENY: salaries, advances, settings |
| tqe*** | operations | 22 | Explicit DENY: salaries, advances, settings; view-only on maintenance/orders |

### Simulation under NEW model

| Scenario | Outcome |
|----------|---------|
| Admin users (3) | **No loss** — explicit rows already grant sensitive modules; Salah gains Super Admin bypass |
| Operations users (3) | **No unexpected view loss** — explicit `can_view=true` rows match current UI intent for employees, attendance, orders, vehicles, maintenance |
| Operations salaries/advances | **Remain denied** — explicit DENY; Production salary RLS bypass was admin/finance only (not operations) |
| Custom edit DENY (e.g. tqe maintenance/orders `can_edit=false`) | **Possible write restriction** if role bypass previously allowed edits despite stored DENY — **intentional enforcement**, not a regression bug |

### Users who would lose access vs current Production

**None identified for critical read workflows.**

The only behavioral tightening is **write paths** where stored permission rows already deny edit but legacy RLS `has_role(...)` OR branches may have allowed writes. That aligns with the approved design: explicit user rows are authoritative.

---

## 7. Unexpected access losses

**None requiring STOP.**

Document for deploy comms: operations users with view-only custom rows may see edit actions blocked at DB level if they were previously editing via role bypass.

---

## 8. RLS changes reviewed

Migrations replace **role OR bypass** policies with **`has_permission(resource, action)`** (Super Admin short-circuit inside `private.has_permission` after 131500).

### 131400 — core module ACL

| Table | Old effective access (Production) | New effective access | Resource | Actions | App impact |
|-------|-----------------------------------|----------------------|----------|---------|------------|
| `salary_records` | admin/finance role OR `has_permission('salary')` | `has_permission('salary')` only | salary → salaries | view/write/delete | Custom DENY now enforced for admin/finance |
| `advances`, installments, deductions | admin/finance/hr role OR `has_permission('financials')` | `has_permission('financials')` → finance key | financials → finance | view/write/delete | Ops/hr deny preserved |
| `pl_records` | role/finance bypass | `has_permission('financials')` | finance | view/write/delete | Finance module gated by permission |
| `employees`, `employee_apps` | admin/hr role OR permission | `has_permission('employees'/'apps')` | employees, apps | edit/delete | HR custom rows authoritative |
| `attendance` | admin/hr/ops/finance role OR permission | `has_permission('attendance')` | attendance | view/write/delete | Ops keep view where row allows |
| `daily_orders` | role OR permission | `has_permission('work_orders')` → orders | orders | view/write/delete | Order ACL from rows |
| `locked_months` | role-only (131000 hardening) | `has_permission('finance')` | finance | view | Finance page guard |
| `maintenance_logs`, invoices, items | role-only SELECT | `has_permission('maintenance')` | maintenance | view (+ write in 131500) | Maintenance module |
| `vehicle_mileage_daily` | role-only SELECT | `has_permission('fuel')` | fuel | view | Fuel/mileage reads |
| Salary scheme tables (tiers, rules, snapshots) | role-only SELECT | `has_permission('salary_schemes')` | salary_schemes | view | Scheme reads follow rows |
| `employee_roles` | role-only SELECT | `has_permission('employees')` | employees | view | Employee role reads |

### 131500 — Super Admin + extended sweep

| Table | Change | Resource | Notes |
|-------|--------|----------|-------|
| `profiles` | Settings management via `has_settings_management_access()` (Super Admin OR settings edit) | settings | Super Admin trigger protects `is_super_admin` |
| `user_permissions`, `user_roles` | Delegate/admin role bypass removed; Super Admin path | settings | Matches server `admin.js` |
| `system_settings` | Write via settings management helper | settings | |
| Salary artifacts (snapshots, templates, schemes, tiers, rules) | Full CRUD → `has_permission('salary'/'salary_schemes')` | salaries, salary_schemes | |
| `order_import_batches` | CRUD → `has_permission('work_orders')` | orders | |
| `vehicles`, assignments, mileage, rental | CRUD → vehicles / vehicle_assignment / fuel keys | vehicles, vehicle_assignment, fuel | |
| `maintenance_logs`, parts, invoices, mileage_daily | Write policies added/aligned | maintenance, fuel | |

**Highlight:** Salary and finance tables are the highest-impact change (admin/finance role bypass removed). All Production admin accounts have explicit `salaries`/`finance` allow rows — **no admin read loss expected**.

---

## 9. Destructive SQL present

**NO**

Verified in both pending migrations:

- No `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, or business `DELETE FROM`
- `DROP POLICY` / `CREATE POLICY` only (authorization replacement)
- `ALTER TABLE profiles ADD COLUMN is_super_admin` (additive)
- Bootstrap uses single targeted `UPDATE profiles` for bootstrap user only
- No payroll calculation, employee/order data rewrites, or unrelated schema

---

## 10. Authorization precedence (post-deploy target)

1. Inactive user → **DENY**
2. Super Admin (`profiles.is_super_admin`) → **ALLOW** (via `private.is_super_admin` / `has_permission` short-circuit)
3. Explicit `user_permissions` row → **authoritative TRUE/FALSE**
4. Missing row → **`private.role_permission_templates` default**

Admin / finance / hr / operations / viewer roles **do not** bypass explicit custom DENY in RLS.

---

## 11. Super Admin safety (post-deploy)

| Control | Status |
|---------|--------|
| Bootstrap `Salah@gmail.com` → initial Super Admin | Precondition verified |
| Self-escalation blocked | Trigger `private.guard_profiles_super_admin()` |
| Non–Super-Admin grant blocked | Trigger + RLS + `server/lib/domains/admin.js` |
| Last active Super Admin protected | Trigger |
| Inactive Super Admin denied | `private.is_super_admin` requires active profile |
| service_role recovery | Documented in `docs/permissions/SUPER_ADMIN_RECOVERY.md` |

---

## 12. Application compatibility (read-only code review)

| Surface | Alignment |
|---------|-----------|
| Sidebar (`AppSidebar.tsx`) | `usePermissionMap` → `mergeEffectivePermissions(..., isSuperAdmin)` |
| PageGuard / routes | `usePermissions(pageKey)` — Super Admin unrestricted in merge |
| Users & Permissions UI | Super Admin badge, matrix read-only, toggle gated to Super Admin callers |
| Salaries / employees / attendance / orders / vehicles / maintenance / settings | Page keys match DB permission keys; RLS uses mapped resources (`salary`→`salaries`, `work_orders`→`orders`, etc.) |
| Server admin endpoints | `resolveUserManagementAccess()` checks `is_super_admin` first; `assertSuperAdminTargetProtected()` |

Frontend on branch is **not deployed** — deploy app code together with migrations after approval.

---

## 13. Git / branch state

| Check | Result |
|-------|--------|
| Branch | `feature/user-permissions-ui` ✓ |
| Working tree | Expected feature changes (migrations, frontend, docs) — not committed |
| database-baseline | Not used for this review |

---

## 14. Production drift

**NO** — local pending migrations match linked remote gap exactly (two files, correct order).

---

## 15. Production writes performed

**NO**

- Read-only SQL via `supabase db query --linked`
- Read-only logical export via `supabase db dump --linked`
- **No** `supabase db push`, migration repair, merge, or app deploy

---

## 16. Deploy checklist (human approval required)

1. Confirm Docker/CLI session available for `supabase db push --linked`
2. Deploy **both** migrations in order (131400 then 131500)
3. Deploy matching frontend + server from `feature/user-permissions-ui`
4. Post-deploy: verify Salah account shows Super Admin; spot-check operations user cannot read salaries
5. Keep `.backups/pre-permissions-production-2026-08-13/` until deploy validated

---

## 17. Summary table (required fields)

| # | Item | Result |
|---|------|--------|
| 1 | Current Production latest migration | `20260813000000` |
| 2 | Pending migration count | **2** |
| 3 | Pending filenames/order | 131400 → 131500 |
| 4 | Backup verified | **YES** |
| 5 | Bootstrap user verified | **YES** |
| 6 | Existing-user permission impact | All users have explicit rows; Salah gains Super Admin; ops deny preserved |
| 7 | Unexpected access losses | **None critical** |
| 8 | RLS changes reviewed | **YES** (see §8) |
| 9 | Destructive SQL present | **NO** |
| 10 | Production drift | **NO** |
| 11 | Production writes performed | **NO** |
