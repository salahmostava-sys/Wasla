# Supabase migration workflow

This repository treats migrations already applied to the linked project as immutable.
The rule prevents a tidy local folder from silently diverging from production history.

Policy: `DATABASE_CHANGE_POLICY.md` · Checklist: `MIGRATION_CHECKLIST.md` · Config: `supabase/migration-policy.json`

## Daily changes

1. Run `supabase migration list --linked` (read-only) before creating database changes.
2. If the latest owning migration is still unapplied, extend that file instead of adding
   another correction file.
3. If it is already applied, create one forward-only migration containing the complete
   change for that object. Timestamp must be **greater than** `immutableThrough` in
   `supabase/migration-policy.json` (currently `20260819030000`).
4. Keep all definitions of the same function, view, trigger, policy, or index in one new
   migration for the current pull request.
5. Run:

   ```powershell
   npm run test:migrations
   npm run audit:migrations
   npm run db:baseline-reset
   ```

Before any Production database push, also run:

```powershell
npm run db:prepush
```

`db:prepush` is mandatory and read-only against Production. It never applies a Production push;
its only `db push` invocation is `--dry-run`.

The push itself has one supported command: `npm run db:deploy:production`
(`scripts/database/deploy-production.mjs`). No other script may run an unwrapped
`supabase db push --linked` — see `DATABASE_CHANGE_POLICY.md`'s "Production deployment gate"
section for the required environment variables (high-risk acknowledgement, backup evidence for
destructive migrations, and the final confirmation).

The migration guard reads `supabase/migration-policy.json`. It rejects changes to versions
at or below `immutableThrough`, backdated additions, duplicate timestamps, repeated SQL
object definitions across newly added migration files, and unapproved SQL path changes.

### Approved baseline reconciliation

The canonical baseline is maintainable; applied migrations are not. By default,
`npm run audit:migrations` rejects edits to `supabase/baseline/001â€“008`. During an explicitly
approved reconciliation, set `BASELINE_MAINTENANCE=1` and run the same audit. The request is
accepted only on a branch listed in `baselineMaintenance.approvedBranches`, and only for files
listed in `baselineSqlFiles`. Applied migration edits remain fatal in this mode.

An approved baseline edit is complete only after the isolated replay, configured forward
migrations, pgTAP/RLS tests, catalog comparison, migration-history tests, and `db:prepush`.
Do not create or deploy a Production migration in the same reconciliation step.

Missing historical prerequisites may be represented only as a documented
`BASELINE_RECOVERY_ARTIFACT`, citing later applied DDL that requires the object and stating that
the original creation migration is absent. This label is recovery evidence, not fabricated
history.

After a successful production migration, update `immutableThrough` in the same deployment
commit (or an immediate follow-up commit) to the newest applied version.

## Fresh local databases (baseline adoption)

**Do not** use `supabase db reset` from the repository root — full historical replay is
broken (`20260226083236_*.sql`) and unnecessary.

**Do not** move historical migrations out of `supabase/migrations/`. Production and the
Supabase CLI requires all applied files to remain in place. The current cutoff is defined by
`immutableThrough` in `supabase/migration-policy.json`; migration count is derived by the audit
tooling rather than stored in that policy file.

Use the isolated bootstrap instead:

```powershell
npm run db:baseline-reset
```

This creates `.tmp/supabase-baseline-runtime/`, applies baseline `001→008`, runs
local fidelity repairs (`scripts/baseline/fidelity-repairs.sql`), seeds local
migration tracking through the **baseline history coverage cutoff** (`20260812003000`),
applies post-cutoff forward migrations via psql, validates, and destroys the disposable stack.
SQL errors in pgTAP files fail closed even when `psql` would otherwise return a partial TAP plan.

The Production pre-push gate compares this validated local target with the linked project's
read-only catalog. Mandatory lint and material drift are scoped to Wasla-owned objects derived
from the baseline registries; known Supabase/extension objects are reported separately and
unknown ownership fails closed. The drift check uses `db query`, not `db diff`, so it does not
replay the historical migration chain in a shadow database.

See `DATABASE_CHANGE_POLICY.md` for terminology and safety rules.

## Baseline history coverage cutoff

**BASELINE HISTORY COVERAGE CUTOFF:** `20260812003000`

`supabase/baseline/001–008` is the validated canonical fresh-database state derived from
historical migrations through that cutoff, including documented execution, fidelity, and
security repairs. It is **not** claimed to be a literal byte-for-byte Production snapshot.

Manifest (no duplicate SQL archive): `supabase/baseline/LEGACY_MIGRATION_MANIFEST.md`,
`supabase/baseline/legacy-migrations.json`.

## Historical migration audit (optional)

The workflow `.github/workflows/supabase-baseline-historical-audit.yml` (manual dispatch)
runs the legacy full-history replay for audit comparison when needed. It is **not** the
default fresh-database path.

## References

- [docs/archive/supabase/SUPABASE_MIGRATION_BASELINE_ASSESSMENT.md](./archive/supabase/SUPABASE_MIGRATION_BASELINE_ASSESSMENT.md) — prior squash assessment (superseded by validated 001–008 baseline)
- `supabase/baseline/LOCAL_RUNTIME_VALIDATION.md` — baseline replay evidence
- `supabase/baseline/BEHAVIORAL_VALIDATION.md` — behavioral harness results
