# Database Change Policy

**Status:** Active  
**Last updated:** 2026-08-13

This policy governs all schema and migration changes for the Wasla Supabase project.

---

## Immutable Production migration history

All migration versions applied to Production through **`20260813150000`** are **immutable**.

| Rule | Detail |
|------|--------|
| **Protected range** | `20260106000000` → `20260813150000` (287 versions) |
| **Physical location** | All files remain in `supabase/migrations/` — never moved, deleted, or trimmed |
| **Forbidden on Production** | `migration repair`, `db reset --linked`, deleting `supabase_migrations.schema_migrations` rows, editing applied SQL |
| **Remote history** | Supabase CLI compares local `supabase/migrations/` against remote history; every applied version must have a matching file |

After each Production deploy, update `immutableThrough` in `supabase/migration-policy.json` to the newest applied version in the same or immediate follow-up commit.

---

## Baseline history coverage cutoff

**BASELINE HISTORY COVERAGE CUTOFF:** `20260812003000`

The validated baseline under `supabase/baseline/001–008` is **not** a literal byte-for-byte Production snapshot at that timestamp.

It is the **validated canonical fresh-database state** derived from historical migrations through the cutoff, including documented:

- execution-order repairs (`EXECUTION_ORDER_AUDIT.md`)
- fidelity/consistency fixes (`BASELINE_CONSISTENCY_AUDIT.md`, `LOCAL_RUNTIME_VALIDATION.md`)
- security-target RLS in `007_final_rls.sql` (`PRODUCTION_FORWARD_MIGRATION_PLAN.md`)

Manifest: `supabase/baseline/LEGACY_MIGRATION_MANIFEST.md` and `supabase/baseline/legacy-migrations.json`.

---

## Fresh environments (local / CI only)

Fresh databases **must not** replay 284 historical migrations from the repository workdir.

Use the isolated bootstrap:

```bash
npm run db:baseline-reset
```

This runs `scripts/baseline/bootstrap-fresh-db.mjs`, which:

1. Creates a disposable workdir under `.tmp/supabase-baseline-runtime/`
2. Starts local Supabase **without** the full historical migration directory
3. Applies baseline `001→008`
4. Seeds **local-only** migration tracking through the coverage cutoff
5. Applies post-cutoff forward migrations
6. Runs validation and destroys the disposable stack

**Production is never touched by this flow.**

---

## Authoring new changes

1. Confirm Production state with `supabase migration list --linked` (read-only).
2. If the latest migration is unapplied locally and on Production, extend it only when safe.
3. Otherwise create **one forward-only** migration with timestamp **greater than** `20260813150000`.
4. Run `npm run test:migrations` and `npm run audit:migrations`.
5. Deploy to Production only with explicit human approval — never via baseline bootstrap.

---

## Path rules

| Path | Rule |
|------|------|
| `supabase/migrations/` | Forward-only edits; immutable through `immutableThrough` |
| `supabase/baseline/` | Protected SQL (`001–008`); changes require baseline-maintenance workflow |
| `supabase/tests/` | pgTAP tests; allowed |
| `supabase/oneoff/` | Disposable local/validation fixtures; **never** auto-deployed |

SQL changes outside approved paths fail CI.

---

## Baseline maintenance

Editing `supabase/baseline/00*.sql` requires an explicit baseline-maintenance change set and must not be combined with Production migration deploys in the same release without review.

---

## References

- `MIGRATION_CHECKLIST.md`
- `docs/SUPABASE_MIGRATION_WORKFLOW.md`
- `supabase/migration-policy.json`
- `.agents/rules/supabase-migrations.md`
