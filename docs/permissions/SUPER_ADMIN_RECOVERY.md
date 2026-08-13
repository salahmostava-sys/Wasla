# Super Admin Recovery Runbook

**Owner:** System owner / Salah  
**Scope:** Break-glass recovery when no active Super Admin can sign in  
**Production access:** Supabase project owner / DBA with `service_role` only  

---

## When to use

Use this runbook only when:

1. All active Super Admin accounts are locked, deactivated, or misconfigured.
2. No Super Admin can authenticate to grant a replacement account.
3. Normal admin-role users cannot restore Super Admin (by design).

Do **not** use this runbook for routine Super Admin grants — use the Settings → Users & Permissions UI while signed in as an existing Super Admin.

---

## Prerequisites

- Supabase Dashboard access for the Wasla project (project owner).
- SQL Editor or controlled ops script runner with **service role** credentials.
- Incident record: who ran recovery, when, and why.

---

## Recovery procedure

1. **Verify the gap** — confirm no active profile has `is_super_admin = true` and `is_active = true`:

```sql
SELECT id, email, is_active, is_super_admin
FROM public.profiles
WHERE is_super_admin IS TRUE;
```

2. **Identify the trusted break-glass account** by email (case-insensitive match against `auth.users.email`):

```sql
SELECT u.id, u.email, p.is_active, p.is_super_admin
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE lower(u.email) = lower('Salah@gmail.com');
```

3. **Restore Super Admin** (service role / SQL editor as postgres — bypasses RLS):

```sql
UPDATE public.profiles p
SET
  is_super_admin = true,
  is_active = true,
  updated_at = now()
FROM auth.users u
WHERE p.id = u.id
  AND lower(u.email) = lower('Salah@gmail.com');
```

4. **Verify**:

```sql
SELECT private.is_super_admin(u.id) AS is_super_admin, u.email, p.is_active
FROM auth.users u
JOIN public.profiles p ON p.id = u.id
WHERE lower(u.email) = lower('Salah@gmail.com');
```

5. **Sign in** as the recovered account and confirm unrestricted module access in the app.

6. **Post-recovery**
   - Review audit entries around the incident window.
   - Rotate credentials if compromise is suspected.
   - Document the incident and close the recovery ticket.

---

## What regular Admin users cannot do

- Admin **role** without `profiles.is_super_admin = true` cannot run this recovery through the app.
- Settings delegates cannot grant Super Admin (RLS + triggers block it).
- This runbook is intentionally limited to project owner / `service_role` break-glass access.
