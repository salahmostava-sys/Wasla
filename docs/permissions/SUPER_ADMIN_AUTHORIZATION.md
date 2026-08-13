# Super Admin Authorization Design

**Status:** Design approved — implemented in `20260813150000_profiles_super_admin.sql`  
**Branch:** `feature/user-permissions-ui`  
**Date:** 2026-08-13  

This document satisfies the requirement to define Super Admin **before** any implementing migration. It replaces the interim approach that inferred Super Admin from `user_roles.role = 'admin'`.

---

## Executive summary

| Concept | Definition |
|---------|------------|
| **Super Admin** | Explicit flag on `profiles` — unrestricted access, bypasses per-user DENY |
| **`admin` role** | Operational role template only — **not** Super Admin unless also flagged |
| **Settings delegate** | `settings.can_edit` via `user_permissions` — manages non–Super Admin users only (existing) |
| **Everyone else** | Role template + authoritative per-user overrides |

---

## 1. How Super Admin is represented

### Canonical representation (proposed)

```sql
ALTER TABLE public.profiles
  ADD COLUMN is_super_admin boolean NOT NULL DEFAULT false;
```

**Backend check (single source of truth):**

```sql
CREATE OR REPLACE FUNCTION private.is_super_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_user_id
      AND COALESCE(p.is_active, true)
      AND p.is_super_admin IS TRUE
  );
$$;
```

### Why `admin` role is insufficient today

Existing architecture **does not** intentionally define `admin` as Super Admin for effective permissions:

| Evidence | Implication |
|----------|-------------|
| `user_permissions` is source of truth for `has_permission()` | Admin users can hold explicit DENY rows |
| `has_settings_management_access()` ORs `has_role(admin)` with settings delegate | Admin is used for **user management**, not universal data bypass |
| `20260801200000_close_settings_delegate_privilege_escalation.sql` | Protects **admin role accounts** from delegates — treats admin as privileged account class, not a permission flag |
| Widespread `has_role(..., 'finance'|'hr'|'operations')` in legacy RLS | Role bypasses exist outside admin — must be removed for custom DENY integrity |
| No `is_super_admin` column today | Nothing explicitly identifies break-glass accounts in authorization logic |

**Conclusion:** `role = admin` is a **assignable operational role** with a generous template. Super Admin must be a **separate, explicit, auditable flag**.

### Effective permission precedence (final)

```
inactive user                          → DENY
private.is_super_admin(auth.uid())     → ALLOW (all resources/actions)
explicit user_permissions row exists   → row value (TRUE/FALSE) — authoritative
no row                                 → role template default
```

Super Admin is checked **before** reading `user_permissions`, so explicit DENY rows do not restrict Super Admin (by design).

Non–Super Admin users never receive role-based RLS bypass.

### Frontend alignment (no frontend-only flag)

- UI reads `profiles.is_super_admin` (or an API field derived from it) for display/badge only.
- **Effective checks** use the same merged permission map produced from DB rows + role templates via `mergeEffectivePermissions()`.
- Super Admin bypass in the UI must mirror `private.is_super_admin()` — when the profile flag is true, treat all actions as allowed (or fetch unrestricted effective map from backend RPC).
- **Never** store Super Admin in `localStorage`, React state alone, or a client-only boolean.

---

## 2. Who can grant or revoke Super Admin

| Actor | Grant `is_super_admin = true` | Revoke `is_super_admin = false` |
|-------|------------------------------|--------------------------------|
| **Super Admin** | Yes, for other users | Yes, for other users (subject to minimum-one rule) |
| **Admin role (non–Super Admin)** | **No** | **No** |
| **Settings delegate** | **No** | **No** |
| **Self** | **No** (cannot escalate own flag) | **No** (cannot remove last Super Admin if self) |
| **`service_role` (break-glass)** | Yes — documented recovery only | Yes — documented recovery only |

### RLS on `profiles` (proposed)

```sql
-- UPDATE is_super_admin: super admins only, not on self unless revoking with min-one guard
WITH CHECK (
  private.is_super_admin(auth.uid())
  AND id <> auth.uid()  -- prefer: super admin cannot demote self via UI; service_role for self-demotion
);
```

Alternative: allow self-demotion only when another Super Admin exists (enforced by trigger).

### RLS on `user_roles` / `user_permissions`

- Unchanged delegate rules from `20260801200000_close_settings_delegate_privilege_escalation.sql`.
- Super Admin replaces `has_role(admin)` in management policies:

```sql
private.is_super_admin(auth.uid())
OR (has_settings_management_access() AND …delegate restrictions…)
```

### Server API (`server/lib/domains/admin.js`)

Extend `resolveUserManagementAccess()`:

```javascript
// Pseudocode
if (profile.is_super_admin) return { allowed: true, isSuperAdmin: true };
if (callerRoles.has('admin')) return { allowed: true, isAdmin: true }; // until admin decoupled
if (settings.can_edit) return { allowed: true, isDelegate: true };
```

Add `assertSuperAdminOnly(action)` for grant/revoke of `is_super_admin`.

---

## 3. Protection against self-escalation

| Attack path | Mitigation |
|-------------|------------|
| Delegate sets own `user_permissions` | Blocked: `user_id <> auth.uid()` on INSERT/UPDATE (existing) |
| Delegate assigns `admin` role to self | Blocked: `role <> 'admin'` on INSERT/UPDATE (existing) |
| Delegate modifies admin user's rows | Blocked: `NOT EXISTS (target is admin)` (existing) |
| User sets own `profiles.is_super_admin` via client | Blocked: RLS — only Super Admin can update column; not on self |
| User inserts Super Admin flag via direct Supabase | Blocked: column not writable without Super Admin RLS |
| Non–Super Admin uses `has_role(admin)` RLS bypass | **Remove** role bypass policies; use `has_permission` or `is_super_admin` only |

### Minimum-one Super Admin invariant

Database trigger (proposed):

```sql
-- Before UPDATE/DELETE on profiles setting is_super_admin = false
-- or before DELETE of last super admin profile
-- RAISE EXCEPTION if count(active super admins) would reach 0
```

Application layer should also refuse revoking the last Super Admin.

---

## 4. Recovery if no Super Admin remains

### Prevention (primary)

1. Trigger preventing `is_super_admin` count from reaching zero among active users.
2. UI confirmation when revoking Super Admin from the penultimate account.
3. Audit log entry on every grant/revoke (`admin_action_log`).

### Break-glass recovery (secondary)

**Only via `service_role`** (Supabase dashboard SQL or controlled ops script):

```sql
-- docs/permissions/scripts/recover_super_admin.sql (to be added with migration)
UPDATE public.profiles
SET is_super_admin = true, is_active = true
WHERE email = '<trusted-break-glass-email>';
```

Requirements:

- Runbook stored in repo (`docs/permissions/SUPER_ADMIN_RECOVERY.md` — create with migration).
- Requires Supabase project owner / DBA access.
- Post-recovery: rotate credentials, audit log review, document incident.

### Bootstrap (initial deploy)

1. First migration adds column default `false`.
2. One-time seed sets `is_super_admin = true` for designated bootstrap account(s) by email or known UUID.
3. Never auto-grant Super Admin to all `admin` role holders without explicit approval list.

---

## 5. RLS policy review requirement

Any policy containing:

```sql
has_role(auth.uid(), 'admin' | 'finance' | 'hr' | 'operations' | 'viewer')
```

as an **access grant** (not merely metadata) must be reviewed.

| Policy intent | Approved pattern |
|---------------|------------------|
| Unrestricted break-glass | `private.is_super_admin(auth.uid())` |
| Normal authorized access | `is_internal_user() AND has_permission('<resource>', '<action>')` |
| Tenant/company scope | `AND employee_in_my_company(...)` etc. |
| **Rejected** | `has_role(finance) OR has_permission(...)` — finance role bypasses custom DENY |

### Migration status on feature branch

| Migration | Super Admin handling |
|-----------|---------------------|
| `20260813140000_effective_permission_precedence.sql` | **Interim removed** — no `role=admin` inference; break-glass disabled until column exists |
| `20260813150000_profiles_super_admin.sql` | Adds column, real `is_super_admin()`, bootstrap, triggers, RLS sweep |

---

## Implementation checklist (after this document)

- [x] Add `profiles.is_super_admin` + trigger + RLS
- [x] Replace `private.is_super_admin()` to read column (not role)
- [x] Update `private.has_permission()` Super Admin short-circuit
- [x] Replace `has_role(admin)` management bypass with `is_super_admin()` / `has_settings_management_access()`
- [x] Complete RLS sweep (sensitive modules)
- [x] Expose `is_super_admin` in auth/profile for UI badge
- [x] Update `mergeEffectivePermissions()` to accept `isSuperAdmin` from profile
- [x] Update `admin.js` grant/revoke guards
- [x] Bootstrap + recovery runbook
- [x] Behavioral tests (SQL + frontend)

---

## 7. Relationship to existing roles

```
Super Admin (profiles.is_super_admin)
    └── unrestricted; manages all users/permissions; only deliberate bypass

admin / hr / finance / operations / viewer (user_roles.role)
    └── templates for seeding user_permissions only
    └── NOT authoritative for effective access (except via template fallback)

user_permissions (per user, per permission_key)
    └── authoritative TRUE/FALSE for non–Super Admin users

settings.can_edit delegate
    └── manages non–Super Admin users; cannot grant admin role or Super Admin flag
```

---

## Approval gate

**Do not deploy Super Admin implementation until:**

1. Bootstrap account list is agreed (who receives initial `is_super_admin = true`).
2. Recovery runbook owner is assigned.
3. RLS sweep scope is signed off (table list from baseline audit).

**Until then:** feature branch enforces custom DENY for all users including `admin` role; no break-glass bypass in `has_permission()`.
