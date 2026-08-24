# Current System Status

Living summary of the **Wasla** production system as of 2026-08-20. For historical audits and deployment snapshots, see `docs/archive/`.

## Product

**Wasla** — delivery-company operations (employees, orders, payroll, vehicles, attendance, alerts) with an integrated Telegram bot platform (rider self-service, operations/executive bot foundations).

## Production

| Item | Status |
|------|--------|
| Application | Deployed |
| Database latest migration | `20260821142623` |
| Repository migrations | Current cutoff is defined in `supabase/migration-policy.json`; the count is derived by audit tooling |
| Baseline history coverage cutoff | `20260812003000` |
| Fresh database strategy | Validated baseline `001–008` + forward migrations |
| Production deployment path | `npm run db:deploy:production` (single supported command; see `DATABASE_CHANGE_POLICY.md`) |

See `DATABASE_CHANGE_POLICY.md`, `MIGRATION_CHECKLIST.md`, and `docs/SUPABASE_MIGRATION_WORKFLOW.md` for database change rules.

## Telegram bot platform

T1 (multi-bot foundation), T2 (management UI + rider experience), and T3 (rider profile/document
requests, data-update campaigns, private salary-slip delivery) are complete and deployed to
Production. T4 has not started. See `docs/TELEGRAM_PLATFORM.md` for the current architecture.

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
| Telegram platform architecture | [docs/TELEGRAM_PLATFORM.md](./TELEGRAM_PLATFORM.md) |

## Historical material (not current status)

- System audit (2026-07-25): `docs/archive/system-audit/2026-07-25/`
- Permission deployment snapshots (2026-08-13): `docs/archive/permissions/2026-08-13/`
- Supabase planning docs (archived): `docs/archive/supabase/`
- Baseline audit snapshots (archived): `supabase/baseline/archive/`
