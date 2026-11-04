# Per-User Permissions — Implementation (current)

**Date:** 2026-08-13  
**Status:** Deployed — frontend + migrations `20260813140000`, `20260813150000` applied in Production
**Super Admin:** See [SUPER_ADMIN_AUTHORIZATION.md](./SUPER_ADMIN_AUTHORIZATION.md) — `profiles.is_super_admin` is explicit; admin role is not Super Admin.

---

## 1. Current DB Permission Architecture

| Component | Purpose |
|-----------|---------|
| `public.profiles` | User identity, `is_active`, `is_super_admin` |
| `public.user_roles` | Base role (`admin`, `hr`, `finance`, `operations`, `viewer`) |
| `public.user_permissions` | Source of truth: `(user_id, permission_key)` → `can_view`, `can_edit`, `can_delete`, `can_approve` |
| `public.has_permission(user_id, resource, action)` | Runtime authorization (RLS, RPC) |
| Role templates | Prefill explicit rows on user create / role change / restore — **not** read at runtime (`private.has_permission` stopped consulting `private.role_permission_templates` in `20261104120000`) |

**Schema (`user_permissions`):**

- Columns: `user_id`, `permission_key`, `can_view`, `can_edit`, `can_delete`, `can_approve`
- Unique: `(user_id, permission_key)`
- No `updated_at` column (last-permission-update not available from DB)

---

## 2. Explicit Allow Supported

**YES.**

Example: Operations role default denies `salaries:view`. Admin sets `user_permissions.can_view = true` for that user → `has_permission` returns **TRUE**.

---

## 3. Explicit Deny Supported

**YES.**

Example: HR role default allows `salaries:view`. Admin sets `user_permissions.can_view = false` → `has_permission` returns **FALSE**.

---

## 4. Effective Permission Precedence

**Product decision (authoritative):**

1. **Inactive user** (`profiles.is_active = false`) → always **DENY**
2. **Super Admin** (`profiles.is_super_admin`) → **ALLOW** (bypasses explicit DENY) — see [SUPER_ADMIN_AUTHORIZATION.md](./SUPER_ADMIN_AUTHORIZATION.md)
3. **Explicit `user_permissions` row** for `(user_id, permission_key)` → authoritative **TRUE or FALSE**
4. **No row** → **DENY**. Since `20261104120000` neither the database (`private.has_permission`), the server (`hasEffectiveWaslaPermission`, user-management API) nor the frontend (`mergeEffectivePermissions`) falls back to a role template. That migration first backfills every active user's template-only grants as explicit rows, so no active user loses database access; `supabase/oneoff/role_template_fallback_precheck.sql` lists them. Two exceptions and one caveat:
   - **Not backfilled:** the UI-only page keys `app_settings` and `vehicle_report` have no database template, so a user who saw those pages only through the old frontend fallback loses them from the menu (precheck section 3). An admin must grant them on the screen. A non-Super-Admin admin cannot re-grant them to **themselves**: the `user_permissions` write policies require `user_id <> auth.uid()`, so another admin or a Super Admin must do it.
   - **Inactive users** are not backfilled; on reactivation they hold only their explicit rows.
   - **Telegram widening:** the Telegram bots and the dashboard's Telegram management actions read explicit rows only (they never read templates), so a backfilled row can give a linked user a Telegram capability they did not have before, although their database access is unchanged. Review precheck sections 7 and 8 before applying.
   - The templates and the helpers that still read them (`private.role_default_permission`, `private.role_default_within_caller_authority`, `private.permission_row_removal_within_caller_authority`) are reference-only and used by no decision.
5. **RLS** — policies use `has_permission()`; role-based bypasses removed on hardened tables

**Example (finance user, custom salaries:view = false):**

| Layer | Result |
|-------|--------|
| `user_permissions.can_view` | `false` |
| `has_permission('salaries','view')` | **FALSE** |
| Frontend `usePermissionMap()` | **FALSE** (via `mergeEffectivePermissions`) |
| RLS on `salary_records` | **DENY** (permission-only policy) |
| Sidebar / PageGuard | Hidden / forbidden |

Roles (HR, Finance, Operations, Viewer, and **admin** role) **never** override an explicit custom row unless the user is an explicit **Super Admin** (`profiles.is_super_admin` — see [SUPER_ADMIN_AUTHORIZATION.md](./SUPER_ADMIN_AUTHORIZATION.md)).

---

## 5. Files Changed

| File | Change |
|------|--------|
| `frontend/services/permissionService.ts` | **New** — consolidated API, `can()`, role defaults, update/reset |
| `frontend/services/userPermissionService.ts` | `getAllUserPermissions()` batch fetch |
| `frontend/shared/hooks/usePermissions.ts` | `useCan()` hook, export `can()` |
| `frontend/modules/settings/lib/usersAndPermissions.ts` | Groups, override state, filters, dirty matrix helpers |
| `frontend/modules/settings/components/UsersAndPermissions.tsx` | Filters, custom flags, dirty save/cancel, unsaved warnings |
| `frontend/modules/settings/components/UsersManagementTab.tsx` | Role/status filters, custom badge, click → permissions |
| `frontend/modules/settings/components/PermissionsMatrixTab.tsx` | Grouped matrix, inherited/custom labels, mobile cards |
| `frontend/modules/settings/components/UserPermissionConfirmDialogs.tsx` | Unsaved-changes dialog, restore defaults label |
| `frontend/app/i18n/index.ts` | AR/EN labels for new UI |
| `frontend/services/permissionService.test.ts` | **New** |
| `frontend/modules/settings/lib/usersAndPermissions.test.ts` | Override/filter/matrix tests |
| `frontend/modules/settings/components/UsersAndPermissions.test.tsx` | Updated for grouped matrix |

---

## 6. Resource Keys Used

Canonical frontend keys from `permissionPages.ts` (use **`salaries`**, not `salary`):

`employees`, `dashboard`, `attendance`, `leaves`, `ai_analytics`, `orders`, `salaries`, `advances`, `vehicles`, `alerts`, `settings`, `apps`, `app_settings`, `violation_resolver`, `vehicle_assignment`, `fuel`, `maintenance`, `vehicle_report`, `employee_tiers`, `finance`, `salary_schemes`, `wallet`, `treasury`

Grouped in UI as HR / Operations / Finance / Administration.

---

## 7. Role Default Strategy

- **Prefill source:** `DEFAULT_PERMISSIONS` in `shared/constants/permissionDefaults.ts` — used only to prefill explicit rows; it never grants at runtime
- **Restore Role Defaults:** writes role template into `user_permissions` via `getDefaultPermissionUpserts` / `permissionService.resetUserPermissionsToRoleDefaults`
- **Not hard-coded in page components** — single source reused by restore, the editor prefill and override comparison

---

## 8. Override Strategy

- Admin edits matrix → **Save Changes** upserts full matrix to `user_permissions`
- UI shows per-cell: Inherited / Custom allow / Custom deny (vs role default)
- The editor shows the effective state: a page without a saved row is shown unchecked (denied), and is marked Custom deny where the role default would grant it. Role defaults are written only by create user, role change and **Restore Role Defaults**
- User list shows **Custom permissions: Yes/No** via batch comparison of all permission rows

---

## 9. Sidebar Enforcement

Existing: `AppSidebar` uses `usePermissionMap()` → `permissionsByPage[pageKey]?.can_view`. Unchanged; relies on effective DB rows.

---

## 10. Route Enforcement

Existing: `PageGuard` + route manifest use `usePermissions(pageKey).can_view`. Unchanged.

---

## 11. Action Enforcement

Existing modules use `usePermissions(pageKey)` for edit/delete/approve buttons. New `useCan()` / `can(map, resource, action)` available for consolidated checks.

---

## 12. Permission-Admin Security

- **UI gate:** `settings.can_view` / `settings.can_edit` / `settings.can_delete` (not hardcoded admin role)
- **Backend:** RLS on `user_permissions`, `profiles`, `user_roles` — not weakened
- **No frontend-only overrides** — all saves go to `user_permissions`

---

## 13. Database migrations (applied)

- `supabase/migrations/20260813140000_effective_permission_precedence.sql` — role templates, `has_permission()` precedence, RLS hardening
- `supabase/migrations/20260813150000_profiles_super_admin.sql` — explicit Super Admin flag

Pending (written, applied only by the operator: precheck → apply → verify, see the migration header):

- `supabase/migrations/20261104120000_remove_role_template_permission_fallback.sql` — backfills template-only grants of active users as explicit rows, then removes the role-template fallback from `private.has_permission`

These migrations are applied in Production. New database work must follow `DATABASE_CHANGE_POLICY.md` (forward-only after `immutableThrough` in `supabase/migration-policy.json`).

---

## 14. Tests Added / Updated

- `permissionService.test.ts` — `can()` helper
- `usersAndPermissions.test.ts` — override state, custom flags, filters, dirty matrix
- `UsersAndPermissions.test.tsx` — grouped matrix, restore defaults label

---

## 15. Test Results

Run:

```bash
cd frontend && npm test -- --run permissionService.test.ts usersAndPermissions.test.ts UsersAndPermissions.test.tsx
```

All targeted tests pass after grouped-matrix updates.

---

## 16. Remaining Limitations

1. **`user_permissions` has no `updated_at`** — “last permission update” not shown in user list
2. **Some legacy unified RLS policies** on low-traffic tables may still contain `has_role` OR branches until a follow-up sweep migration
3. **`DEFAULT_PERMISSIONS` (frontend) and `role_permission_templates` (DB)** are prefill/reference data only; changing them changes no existing user's access. Users created outside the screen (scripts, direct SQL) hold no rows and are denied until an admin sets their permissions

---

## Manual Scenario Checklist

| User | Role | Override | Expected |
|------|------|----------|----------|
| A | HR | `salaries:view` custom DENY | Employees/Attendance visible; Salaries hidden; `/salaries` denied |
| B | Operations | `salaries:view` custom ALLOW, edit/approve off | Ops modules visible; Salaries view only |

---

## Success Statement

```
PER-USER PERMISSIONS UI IMPLEMENTED.
ROLE DEFAULTS + USER OVERRIDES WORKING.
FRONTEND AND DATABASE AUTHORIZATION REMAIN ALIGNED.
```
