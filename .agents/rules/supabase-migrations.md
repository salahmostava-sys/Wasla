---
trigger: always_on
description: Rules for creating or editing Supabase migrations in this repository.
---

## Supabase Migrations

Rules:
- Before creating a new migration, inspect recent related files in `supabase/migrations/` for the same feature or table.
- If the current change belongs to an existing unapplied or feature-local migration that can still be edited safely, update that migration instead of adding another one.
- Create a new migration only when the change is genuinely new, independent, already deployed history must not be rewritten, or editing the existing migration would be unsafe.
- Keep related schema changes, constraints, indexes, and defaults together in the same feature migration when they are part of one behavior.
- After migration edits, run the strongest available checks, at minimum `git diff --check`; use `npx supabase` commands when remote/local migration verification is required.

## Immutable Production history

- All migrations through **`20260813150000`** are immutable. Never edit, delete, rename, or move them out of `supabase/migrations/`.
- New migration timestamps must be **greater than** `20260813150000`.
- Read `DATABASE_CHANGE_POLICY.md` and `supabase/migration-policy.json` before any migration work.

## Baseline history coverage cutoff

**BASELINE HISTORY COVERAGE CUTOFF:** `20260812003000`

- `supabase/baseline/001–008` is the validated canonical fresh-database state derived from historical migrations through the cutoff — **not** a literal byte-for-byte Production snapshot.
- Do not move historical migrations out of `supabase/migrations/` to "adopt" the baseline.
- Fresh local/CI databases use `npm run db:baseline-reset` (isolated `.tmp/supabase-baseline-runtime/` workdir).

## Path rules

| Path | Guidance |
|------|----------|
| `supabase/migrations/` | Applied history + forward migrations only |
| `supabase/baseline/` | Protected baseline SQL; baseline-maintenance workflow only |
| `supabase/tests/` | pgTAP tests |
| `supabase/oneoff/` | Disposable fixtures; never auto-deploy |

## Forbidden without explicit human approval

- `supabase db push` / `migration repair` / `db reset --linked` on Production
- Editing applied migration files
- Running baseline bootstrap against `--linked` or remote databases
