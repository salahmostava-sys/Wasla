# ROLE MODEL AUDIT — Fifth Pass

## Sources Reviewed
- `20260226083236_*` — initial `app_role` enum + `user_roles.role`
- `20260324193000_erd_foundation_roles_salary_structure.sql` — `public.roles` catalog + `employee_roles`
- `20260324220000_roles_upsert_and_permissions_bootstrap.sql` — expanded `roles.title` CHECK to include `finance`
- `20260324235500_user_roles_role_id_bridge.sql` — `user_roles.role_id` FK + backfill
- `20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql` — seeds both `finance` and `accountant`
- `20260712000000_user_permissions_source_of_truth.sql` — permission keys keyed by `app_role` enum

## Final Proven Architecture

### Layer 1 — Auth (`public.app_role` enum)
Values: `admin`, `hr`, `finance`, `operations`, `viewer`

Used by:
- `public.user_roles.role` (legacy-compatible auth assignment)
- `public.has_role(uuid, app_role)` and RLS policies
- `public.user_permissions` backfill templates (permission_key rows per auth role)

**`finance` is the auth role.** It is not obsolete.

### Layer 2 — Business role catalog (`public.roles` table)
Final allowed titles (migration `20260324220000`):
`admin`, `hr`, `finance`, `accountant`, `operations`, `viewer`

**Both `finance` and `accountant` are intentionally present:**
- `finance` — aligns with auth enum for `user_roles.role_id` bridge (`lower(title) = lower(role::text)`)
- `accountant` — original ERD employee-facing title; retained for employee assignment semantics

Neither title is obsolete. Permission matrix updates in `20260324213000` apply to `WHERE title IN ('finance', 'accountant')` identically.

### Column Purposes

| Column | Table | Purpose |
|--------|-------|---------|
| `role` | `user_roles` | Auth-layer enum assignment; drives `has_role()` and legacy UNIQUE(user_id, role) |
| `role_id` | `user_roles` | Normalized FK to `public.roles`; bridge for permission matrix joins (added `20260324235500`) |
| `role_id` | `employee_roles` | Business/employee role assignment (many-to-many employees ↔ roles catalog) |
| `role_id` | `employees` | Optional single primary role compatibility field |

### Baseline Repairs
- **002**: `roles.title` CHECK now includes `'finance'` (was missing vs migrations).
- **008**: Seed inserts both `finance` and `accountant` rows (was missing `finance`).

## Intentional Asymmetry (not normalized)
Auth enum uses `finance`; employee catalog also keeps `accountant`. This is migration-proven dual naming, not a baseline typo.
