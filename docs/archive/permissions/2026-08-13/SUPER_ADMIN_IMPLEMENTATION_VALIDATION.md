# Super Admin Implementation Validation

**Branch:** `feature/user-permissions-ui`  
**Date:** 2026-08-13  
**Production touched:** NO  

---

## 1. Bootstrap account

| Field | Value |
|-------|-------|
| Email | `Salah@gmail.com` (case-insensitive match against `auth.users.email`) |
| Migration | `supabase/migrations/20260813150000_profiles_super_admin.sql` |
| Local fixture | `supabase/oneoff/super_admin_local_bootstrap_fixture.sql` (disposable local only) |

Migration fails safely if zero or multiple `auth.users` rows match the bootstrap email.

---

## 2. Resolved user id (local/test)

Local disposable fixture uses deterministic id `a0000000-0000-4000-8000-000000000001` when the bootstrap email is seeded before migration apply. Production resolves the live `auth.users.id` at migration time — no hard-coded Production UUID.

---

## 3. Storage model

```sql
public.profiles.is_super_admin BOOLEAN NOT NULL DEFAULT false
```

Authoritative check: `private.is_super_admin(user_id)` — active profile + flag true.

---

## 4. Precedence (`private.has_permission`)

1. Inactive user → **DENY**
2. `private.is_super_admin(auth.uid())` → **ALLOW**
3. Explicit `user_permissions` row → stored boolean (authoritative)
4. Missing row → `private.role_permission_templates` default

Admin / HR / Finance / Operations / Viewer roles do **not** bypass custom DENY via RLS `has_role` OR branches.

---

## 5. Grant/revoke protections

| Control | Implementation |
|---------|------------------|
| Column writes | `private.guard_profiles_super_admin()` trigger on `profiles` |
| Self-escalation | Trigger + RLS |
| Delegate grant | Trigger + updated `user_permissions` / `user_roles` policies |
| Server API | `server/lib/domains/admin.js` |
| Frontend | Edit user dialog — Super Admin toggle for Super Admin callers only |

---

## 6. Last Super Admin protection

`private.guard_profiles_super_admin()` blocks demoting, deactivating, or deleting the last active Super Admin. Frontend shows `lastSuperAdminWarning`.

---

## 7. RLS policies changed

See migration `20260813150000_profiles_super_admin.sql` — salaries, salary schemes, employees, orders, vehicles, maintenance, settings, user management tables.

---

## 8. Direct role checks retained

| Location | Why retained |
|----------|----------------|
| `public.is_admin_or_hr(uid)` | HR business workflow — not module ACL |
| Salary approval RPC guards | Operational approval chain |
| `system_settings` SELECT `(true)` | Non-sensitive readability |
| Delegate `role <> 'admin'` on `user_roles` | Blocks admin **role** assignment by delegates |

---

## 9. Frontend behavior

- `AuthContext.isSuperAdmin` from profile
- `mergeEffectivePermissions(..., isSuperAdmin)`
- Super Admin badge in Users & Permissions UI
- Permission matrix read-only for Super Admin users

---

## 10. Tests

| Suite | Result |
|-------|--------|
| `supabase/tests/super_admin_authorization.test.sql` | **16/16 PASS** (pgTAP, local disposable DB) |
| `frontend/shared/lib/effectivePermissions.test.ts` | PASS |
| `frontend/modules/settings/lib/usersAndPermissions.test.ts` | PASS |
| `frontend/shared/hooks/usePermissions.test.ts` | PASS |
| `frontend/modules/settings/components/UsersAndPermissions.test.tsx` | PASS |

Coverage includes: bootstrap case-insensitivity, Super Admin `has_permission` + RLS allow, regular admin / finance custom DENY at DB, operations custom ALLOW, inactive Super Admin deny, self-escalation block, delegate block, last Super Admin protection, second Super Admin grant/revoke.

---

## 11. Migration-path validation

Local disposable Supabase (`supabase_db_baseline-runtime-validation`):

1. Baseline/current migrations applied
2. `20260813140000_effective_permission_precedence.sql` applied
3. `supabase/oneoff/super_admin_local_bootstrap_fixture.sql` (Salah@gmail.com seed)
4. `20260813150000_profiles_super_admin.sql` applied — bootstrap sets `is_super_admin = true` for Salah@gmail.com

Verified post-apply: exactly one case-insensitive match; profile active + Super Admin flag set.

---

## 12. Production touched

**NO**
