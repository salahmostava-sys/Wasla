# Current System Status

Database status verified on **2026-10-11**. The runtime, Telegram and permission summaries below retain their 2026-09-07 review context unless a newer report is linked; this database/UI batch did not revalidate every production subsystem.

## Product

**Wasla** manages delivery-company employees, daily orders, payroll, vehicles, attendance,
finance, alerts, and the integrated Telegram bot platform.

## Production

| Item | Status |
|------|--------|
| Application | Instrumented Preview READY and public login/routes verified; release awaits outstanding quality checks and the dedicated-account login/session check |
| Supabase project | `plxpehtkabmfkdlgjyin` (identity verified by the read-only database gate) |
| Database latest migration | `20261010095904_advance_atomic_workflows` |
| Repository migration count | 316 |
| Production migration count | 316 |
| Pending repository migrations | 0 |
| Baseline history coverage cutoff | `20260812003000` |
| Fresh database strategy | Validated baseline `001–008` + forward migrations |
| Production deployment path | `npm run db:deploy:production` |

The migration boundary and approved forward list are authoritative in
`supabase/migration-policy.json`. Database migrations and baseline governance files are not
cleanup candidates.

The audit/advance database batch is applied; see the [deployment verification](./reviews/2026-10-10-production-advance-audit-deployment.ar.md). The seven-page localization batch and its test limits are described in the [UI verification](./reviews/2026-10-10-page-localization.ar.md). Five High dependency findings remain open under the [dependency triage](./reviews/2026-10-10-dependency-triage.ar.md).

Vehicle/salary forms, archived scheme previews and salary filters were localized on October 11. The branch incorporates the reviewed `main` interface fixes. See [release preparation](./reviews/2026-10-11-release-preparation.ar.md) for verification and the outstanding authenticated release check.

An October 11 read-only production check confirmed the current administrator session loads core pages and survives a reload. It exposed a fleet-commitment display bug: aggregated rider-days were used as elapsed calendar days. The candidate branch corrects that denominator and attendance threshold labels, with regression tests and a synthetic browser check. Production has not received this correction; authenticated candidate testing and outstanding release checks remain open.

## Backend deployment model

The current application runtime uses:

- Supabase Auth, PostgREST, PostgreSQL RPCs, Storage, and RLS.
- Vercel Serverless entry points in `api/*.js`.
- Shared Node handlers in `server/lib/handlers.js`.
- Express in `server/index.js` for local development.
- FastAPI in `ai-backend/` for the optional analytics service.

The repository intentionally contains no `supabase/functions/` directory, and current
application code does not use `supabase.functions.invoke()`. The linked Supabase project still
contains four legacy active Edge Functions (`salary-engine`, `admin-update-user`, `ai-chat`,
and `groq-chat`). They require a separate dependency and traffic audit before any Production
removal; repository cleanup does not modify them.

## Telegram bot platform

T1 through T4 are implemented and deployed. T4 provides the Telegram Control Center, delivery
history/attempt lifecycle, actor mappings, operations alerts, and executive access controls.
See `docs/TELEGRAM_PLATFORM.md` for the current architecture.

## Permissions

Per-user effective permissions and Super Admin are deployed.

Authorization precedence:

1. Inactive user → **DENY**
2. Super Admin (`profiles.is_super_admin`) → **ALLOW**
3. Explicit per-user row in `user_permissions` → **ALLOW** or **DENY**
4. No row → **DENY** (no role-template fallback since `20261104120000`; the Users & Permissions screen prefills explicit rows from role defaults)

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

Historical repository reports removed by cleanup remain recoverable from Git history.
Governed baseline evidence remains under `supabase/baseline/`.
