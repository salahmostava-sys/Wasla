# Current System Status

Living summary of the **Wasla** production system as of 2026-08-13. For historical audits and deployment snapshots, see `docs/archive/`.

## Product

**Wasla** — delivery-company operations (employees, orders, payroll, vehicles, attendance, alerts).

## Production

| Item | Status |
|------|--------|
| Application | Deployed |
| Database latest migration | `20260813150000` |
| Repository migration count | 287 |
| Baseline history coverage cutoff | `20260812003000` |
| Fresh database strategy | Validated baseline `001–008` + forward migrations |

See `DATABASE_CHANGE_POLICY.md`, `MIGRATION_CHECKLIST.md`, and `docs/SUPABASE_MIGRATION_WORKFLOW.md` for database change rules.

## Permissions

Per-user effective permissions are **deployed** in Production.

**Authorization precedence** (effective permission evaluation):

1. Inactive user → **DENY**
2. Super Admin (`profiles.is_super_admin`) → **ALLOW**
3. Explicit per-user row in `user_permissions` → **ALLOW** or **DENY**
4. No row → role-template fallback

Super Admin is implemented and Production-validated.

## Current documentation index

| Topic | Document |
|-------|----------|
| Permissions overview | [docs/PERMISSIONS.md](./PERMISSIONS.md) |
| Per-user permissions implementation | [docs/permissions/PER_USER_PERMISSIONS_IMPLEMENTATION.md](./permissions/PER_USER_PERMISSIONS_IMPLEMENTATION.md) |
| Super Admin authorization | [docs/permissions/SUPER_ADMIN_AUTHORIZATION.md](./permissions/SUPER_ADMIN_AUTHORIZATION.md) |
| Super Admin recovery | [docs/permissions/SUPER_ADMIN_RECOVERY.md](./permissions/SUPER_ADMIN_RECOVERY.md) |
| Database change policy | [DATABASE_CHANGE_POLICY.md](../DATABASE_CHANGE_POLICY.md) |
| Migration checklist | [MIGRATION_CHECKLIST.md](../MIGRATION_CHECKLIST.md) |
| Migration workflow | [docs/SUPABASE_MIGRATION_WORKFLOW.md](./SUPABASE_MIGRATION_WORKFLOW.md) |
| Legacy migration manifest | [supabase/baseline/LEGACY_MIGRATION_MANIFEST.md](../supabase/baseline/LEGACY_MIGRATION_MANIFEST.md) |

## Historical material (not current status)

- System audit (2026-07-25): `docs/archive/system-audit/2026-07-25/`
- Permission deployment snapshots (2026-08-13): `docs/archive/permissions/2026-08-13/`
- Supabase planning docs (archived): `docs/archive/supabase/`
- Baseline audit snapshots (archived): `supabase/baseline/archive/`
