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

- All migrations through **`20260819030000`** are immutable. Never edit, delete, rename, or move them out of `supabase/migrations/`.
- New migration timestamps must be **greater than** `20260819030000`.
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

## Rules for AI agents specifically

An AI agent (Claude, Gemini, Codex, Copilot, or any other assistant) working in this
repository must not, under any circumstance, including when a user asks for it directly:

- Edit, delete, rename, or reorder an applied migration file.
- Change `immutableThrough` merely to silence an audit or governance failure.
- Run `supabase db push --linked` other than through `npm run db:deploy:production`.
- Run `supabase migration repair` for any reason.
- Treat migration repair as a routine reconciliation technique.
- Run `supabase db reset --linked` for any reason.
- Silently update or hand-edit remote migration history (`supabase_migrations.schema_migrations`).
- Mark a failed migration as applied, or retry a failed push automatically.
- Bypass `npm run db:prepush` or `npm run db:deploy:production` to push faster.
- Use `git push --no-verify` (or any test-skipping flag) to get a migration deployed.
- Expose, print, commit, or otherwise disclose database credentials or secrets.
- Assume the local migration directory represents the remote migration state.
- Proceed when local/remote migration state is missing, mismatched, or ambiguous.
- Bypass verified-backup requirements for destructive or data-mutating migrations.
- Accept a data-loss migration's risk on the user's behalf. `DEPLOY_HIGH_RISK_ACK` and
  `BACKUP_EVIDENCE_PATH`'s `humanAcknowledgement` field must always come from an actual human
  decision reported back to the agent, never be fabricated or assumed by the agent itself.

Before migration deployment work, an AI agent must:

- Inspect both local and read-only remote migration history.
- Classify every relevant version as applied, pending, local-only, or remote-only.
- Stop on any mismatch or ambiguity instead of guessing or repairing state.
- Preserve Production data and require a verified backup for destructive/data-mutating SQL.
- Use only `npm run db:deploy:production` for an authorized Production deployment.

Data-loss approval must be human. If a pending migration deletes or overwrites existing rows,
stop and get explicit backup evidence and human sign-off before deploying — see
`DATABASE_CHANGE_POLICY.md`'s "Production deployment gate" section.
