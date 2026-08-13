# Supabase migration workflow

This repository treats migrations already applied to the linked project as immutable.
The rule prevents a tidy local folder from silently diverging from production history.

Policy: `DATABASE_CHANGE_POLICY.md` · Checklist: `MIGRATION_CHECKLIST.md` · Config: `supabase/migration-policy.json`

## Daily changes

1. Run `supabase migration list --linked` (read-only) before creating database changes.
2. If the latest owning migration is still unapplied, extend that file instead of adding
   another correction file.
3. If it is already applied, create one forward-only migration containing the complete
   change for that object. Timestamp must be **greater than** `20260813150000`.
4. Keep all definitions of the same function, view, trigger, policy, or index in one new
   migration for the current pull request.
5. Run:

   ```powershell
   npm run test:migrations
   npm run audit:migrations
   npm run db:baseline-reset
   ```

The migration guard reads `supabase/migration-policy.json`. It rejects changes to versions
at or below `immutableThrough`, backdated additions, duplicate timestamps, repeated SQL
object definitions across newly added migration files, and unapproved SQL path changes.

After a successful production migration, update `immutableThrough` in the same deployment
commit (or an immediate follow-up commit) to the newest applied version.

## Fresh local databases (baseline adoption)

**Do not** use `supabase db reset` from the repository root — full historical replay is
broken (`20260226083236_*.sql`) and unnecessary.

**Do not** move historical migrations out of `supabase/migrations/`. Production and the
Supabase CLI require all 287 applied files to remain in place.

Use the isolated bootstrap instead:

```powershell
npm run db:baseline-reset
```

This creates `.tmp/supabase-baseline-runtime/`, applies baseline `001→008`, runs
local fidelity repairs (`scripts/baseline/fidelity-repairs.sql`), seeds local
migration tracking through the **baseline history coverage cutoff** (`20260812003000`),
applies post-cutoff forward migrations via psql, validates, and destroys the disposable stack.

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
