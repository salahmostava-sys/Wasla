# Wasla Database Security & RLS Review

This report provides a static security review of the final RLS policies and security features.

## 1. Authorization Architecture
- **Role & Permission Model**: Authorization relies on `public.user_roles`, `public.roles`, `public.permissions`, `public.role_permissions`, and `public.user_permissions`.
- **Canonical Helper Functions**:
  - `get_my_role()`: Returns the active user's role from `user_roles`. Defined as `SECURITY DEFINER` with fixed `search_path = public`.
  - `has_permission(p_permission text)`: Checks whether the current `auth.uid()` possesses a specific permission.
  - `check_user_permission(p_user_id uuid, p_permission text)`: Validates specific permission for a user.

## 2. Hardened Security Features & Fixes
- **Function `search_path` Security**: In migrations `20260410050000_`, `20260606000003_`, and `20260718000000_`, all `SECURITY DEFINER` functions were updated to explicitly set `SET search_path = public, pg_temp;` to prevent search_path escalation attacks.
- **PII & Sensitive Tables Protection**:
  - `public.profiles`: Restricted select policies (`20260320100000_` and `20260725233000_`) prevent directory scraping. Users can read their own profile; admins/supervisors can read all.
  - `public.salary_records` & `public.wallets`: Enforced strict financial RLS (`20260705000000_` and `20260725230000_`) blocking unprivileged access.
  - **IBAN & Trade Register Protection**: Access restricted to finance/admin roles.

## 3. Row Level Security Coverage
All 82 database tables in the baseline candidate have `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` asserted.

## 4. Potential Vulnerabilities & Items for Review
- **Settings Delegate Permission Escalation**: Addressed in `20260801200000_` by restricting delegate settings modification to super-admins.
- **Public / Anon Access**: Public and anon roles have 0 access to sensitive operational and financial tables.
