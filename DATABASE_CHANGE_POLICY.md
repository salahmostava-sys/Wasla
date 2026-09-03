# Database Change Policy

**Status:** Active  
**Last updated:** 2026-08-20

This policy governs all schema and migration changes for the Wasla Supabase project.

---

## Immutable Production migration history

All migration versions applied to Production through **`20260819030000`** are **immutable**.

| Rule | Detail |
|------|--------|
| **Protected range** | `20260106000000` → `20260819030000` (296 versions) |
| **Physical location** | All files remain in `supabase/migrations/` — never moved, deleted, or trimmed |
| **Forbidden on Production** | `migration repair`, `db reset --linked`, deleting `supabase_migrations.schema_migrations` rows, editing applied SQL |
| **Remote history** | Supabase CLI compares local `supabase/migrations/` against remote history; every applied version must have a matching file |
| **Enforcement** | `npm run audit:migrations` (`scripts/check-migration-history.mjs`) rejects any edit, delete, or backdated addition at or below `immutableThrough` — this runs in `.husky/pre-push` on every push, not only in CI |

After each Production deploy, update `immutableThrough` in `supabase/migration-policy.json` to the newest applied version in the same or immediate follow-up commit. `npm run db:deploy:production` and `npm run test:deploy-guard` both detect and report when `immutableThrough` has fallen behind Production's actual latest applied migration (`checkImmutableCutoffFreshness` in `scripts/database/deploy-guard.mjs`).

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

## Production pre-push gate (mandatory)

Before any Production `supabase db push --linked`, run:

```bash
npm run db:prepush
```

This executes `scripts/database/prepush-gate.mjs`, which performs read-only linked checks
(migration history, dry-run, ownership-scoped lint, ownership-scoped strict catalog drift),
migration immutability enforcement, SQL risk classification, isolated baseline replay with
pending migrations, and targeted SQL/app tests. Wasla ownership is derived from the validated
baseline registries. Known platform/extension findings are reported separately; unknown
ownership, remote unavailability, or any Wasla-owned semantic drift fails closed.

**The gate never applies a Production push; its only `db push` invocation is `--dry-run`.**
It fails closed on uncertainty.

## Production deployment gate (the only path allowed to push)

```bash
npm run db:deploy:production
```

This is the **single supported command that may run `supabase db push --linked` against
Production**. No other script, npm alias, or CI workflow may invoke a raw, unwrapped
`db push --linked` — `npm run test:deploy-guard` fails if one is ever added anywhere else in
the repository (`scanRepositoryForBlockedCommands`).

`scripts/database/deploy-production.mjs`, in order:

1. Runs the full `db:prepush` gate above (git state, project ref, migration history, dry-run,
   lint, drift, SQL risk, isolated replay, pgTAP/app tests) — stops on any failure.
2. Re-asserts the linked project ref matches `supabase/migration-policy.json`'s
   `productionProjectRef` at the moment of the real push (never relinks).
3. Fails if `immutableThrough` is already stale relative to Production's actual latest applied
   migration.
4. Scans every pending migration for data-destructive SQL (`DELETE`, `TRUNCATE`, `DROP TABLE`,
   `DROP COLUMN`, a type-rewriting `ALTER COLUMN`).
5. If the overall risk is `HIGH`, requires `DEPLOY_HIGH_RISK_ACK=ACKNOWLEDGED`.
6. If data-destructive SQL is found, requires `BACKUP_EVIDENCE_PATH` pointing at a JSON record
   of the backup: SQL/JSON backup paths and their SHA-256 checksums, a row count, a passed
   restore-validation result, and an explicit `humanAcknowledgement.by` / `.statement` — the
   checksums are **recomputed from the actual files on disk**, never trusted from the JSON
   alone. Data-loss approval must be a human record, never assumed or auto-generated.
7. Requires `DEPLOY_CONFIRM_REF=<verified project ref>` as the final confirmation immediately
   before the push — tied to the verified state so a stale approval can't be replayed.
8. Runs the push, then re-reads `supabase migration list --linked` to confirm every previously
   pending version now shows applied.

It never runs `migration repair`, never retries a failed push, and never marks a failed
migration as applied — a failure means stop and get a human to look at Production.

Deployment-specific schema/RLS/storage verification (e.g. the exact columns/constraints one
particular migration batch introduces) remains a targeted, read-only step run per deployment —
it is inherently specific to what that batch changes and is not something a generic gate can
derive on its own.

Workflow:

1. `npm run db:prepush` → **PASS** (or resolve failures)
2. Explicit human approval
3. Only then: `npm run db:deploy:production` with the required env vars above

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

Applied migrations and the validated baseline have deliberately different governance:

| Artifact | Rule |
|----------|------|
| **Applied migrations** | Immutable forever. Baseline-maintenance mode does not waive this check. |
| **Validated baseline** | Editable only during an approved reconciliation on a branch listed in `baselineMaintenance.approvedBranches`. Only the canonical files listed in `baselineSqlFiles` may be edited. |

The normal `npm run audit:migrations` invocation fails when canonical baseline SQL changes.
An approved reconciliation explicitly sets `BASELINE_MAINTENANCE=1`; the guard then verifies
the current branch against `supabase/migration-policy.json` and continues to reject every
applied-migration edit or backdated migration. `db:prepush` supplies the same request signal,
but the branch allowlist remains authoritative.

Approval is conditional on a disposable replay of baseline `001â€“008`, all configured forward
migrations, pgTAP/RLS tests, catalog comparison, migration-history tests, and `db:prepush`.
Baseline reconciliation must not be combined with a Production migration or Production DDL.

If a fresh replay requires an object whose creating migration is missing but later applied DDL
proves the prerequisite, label it `BASELINE_RECOVERY_ARTIFACT` and record the exact later
evidence. This reconstructs fresh-environment state; it must never be presented as invented
migration provenance.

---

## Rules for AI agents (Claude, Gemini, Codex, Copilot, or any other assistant)

The full rule set lives in `.agents/rules/supabase-migrations.md` (loaded automatically for AI
coding agents in this repository). Summary: an AI agent must never edit an applied migration,
run `supabase db push --linked` outside `npm run db:deploy:production`, run
`migration repair` or `db reset --linked` for any reason, silently mark a failed migration as
applied, bypass `db:prepush`/`db:deploy:production`, or accept a data-loss migration's risk on
a human's behalf — `DEPLOY_HIGH_RISK_ACK` and `BACKUP_EVIDENCE_PATH.humanAcknowledgement` must
always be supplied by an actual human, never fabricated by the agent itself.

---

## References

- `MIGRATION_CHECKLIST.md`
- `docs/SUPABASE_MIGRATION_WORKFLOW.md`
- `supabase/migration-policy.json`
- `.agents/rules/supabase-migrations.md`
- `scripts/database/README.md`
