# Database Change Policy

**Status:** Active  
**Last updated:** 2026-12-13

This policy governs all schema and migration changes for the Wasla Supabase project.

---

## Immutable Production migration history

The repository policy protects migration history through **`20261211201700`** as immutable (`supabase/migration-policy.json`); this document does not independently verify live Production state.

| Rule | Detail |
|------|--------|
| **Protected range** | `20260106000000` → `20261211201700` (check `supabase/migration-policy.json` for the live cutoff) |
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
ownership, remote unavailability, unknown drift, unapproved conflicts, or any new Wasla-owned
semantic drift fails closed. An approved historical drift baseline and an exact pending-conflict
allowance are the only reviewed exceptions, each for its own narrowly bounded purpose.

**The gate never applies a Production push; its only `db push` invocation is `--dry-run`.**
It fails closed on uncertainty.

### Approved historical drift baseline

Reviewed Production differences that predate the current migration batch may be represented
by the artifact referenced in `approvedHistoricalDriftBaseline` in the migration policy. The
artifact is machine-verified against the Production project ref, `immutableThrough` boundary,
drift count, and a SHA-256 fingerprint of canonical metadata-only drift entries. It does not
claim that Production and migrations are synchronized, repair any drift, or include business
row values. New, changed, or missing drift entries produce `DRIFT BASELINE MISMATCH` and block.

The normal deployment command never creates or updates this artifact. To produce a review-only
candidate from the current read-only gate, use:

```powershell
npm run db:baseline:review -- --output .tmp/production-drift-baseline.candidate.json
```

The candidate is not approved. An operator must review the exact project, migration boundary,
count, fingerprint, all entry metadata, and the pending-migration attribution. The explicit
promotion command requires an acknowledgement token and writes the policy-referenced artifact
exactly once; it refuses to overwrite an existing approval:

```powershell
npm run db:baseline:approve -- --candidate .tmp/production-drift-baseline.candidate.json `
  --by <operator-id> `
  --reason "Reviewed pre-T4 production drift baseline required to allow future fail-closed migrations without reconciling historical schema drift." `
  --acknowledge APPROVED
```

When the governance files themselves are the only uncommitted changes, the review may explicitly
allow that reviewed state with `--allow-governance-changes` (the command still rejects any other
working-tree path). The candidate remains metadata-only and is never auto-promoted by deployment.
Historical drift cleanup remains a separate project; baseline approval never reconciles it.

Historical drift baseline entries and pending-migration conflicts are mutually exclusive. When a
pending migration touches an object for which Production does not hold the pre-migration value,
the gate reports that difference as a pending-migration conflict rather than historical drift.
Such a conflict must not be added to the historical baseline. It remains blocking unless one
exact `pendingConflictAllowances` entry matches all of the following: the linked Production
project ref, the immutable boundary, the section/object/property identity, the historical-boundary
fingerprint, the observed Production fingerprint, the future target fingerprint, the named target
migration and its content digest, and the complete ordered migration batch with every filename,
content digest, and batch digest. No wildcard, pattern, object-wide, function-wide, or permanent
allowance is supported. The entry is dormant after the conflict disappears and cannot authorize a
different batch or a second conflict; all other conflicts remain deployment-blocking.

### Applied-state metadata exceptions

The policy may contain exact, fingerprint-bound `appliedStateExceptions` for metadata
created by an applied migration whose Production ACL representation differs from the
disposable replay's owner-default representation. These entries are classified
`EXPECTED_T4_APPLIED_STATE`, are bounded by `throughMigration`, and are matched on section,
identifier, field, and both canonical local/remote fingerprints. They are not historical
drift, do not change the approved historical baseline, and any different or new metadata
difference remains a blocking drift failure.

## Production deployment gate (the only path allowed to push)

```bash
npm run db:deploy:production
```

This is the **single supported command that may run `supabase db push --linked`** against
Production. No other script, npm alias, or CI workflow may invoke a raw, unwrapped
`db push --linked` — `npm run test:deploy-guard` fails if one is ever added anywhere else in
the repository (`scanRepositoryForBlockedCommands`).

`scripts/database/deploy-production.mjs`, in order:

1. Runs the full `db:prepush` gate above (git state, project ref, migration history, dry-run,
   lint, drift, SQL risk, isolated replay, pgTAP/app tests). HIGH risk is reported for the
   wrapper's controlled acknowledgement/backup flow; every other prerequisite still stops.
2. Re-reads `supabase/.temp/project-ref` in the final pre-spawn critical section and asserts it
   matches `productionProjectRef` (never relinks and never trusts only the earlier gate result).
3. Fails if `immutableThrough` is already stale relative to Production's actual latest applied
   migration.
4. Masks SQL comments/string/dollar-quoted literal bodies, then scans every pending migration
   for data mutation/destruction (`UPDATE`, `DELETE`, `TRUNCATE`, `DROP TABLE`, `DROP COLUMN`,
   and a type-rewriting `ALTER COLUMN`). Bounded and unbounded updates are both data-mutating.
5. If the overall risk is `HIGH`, requires `DEPLOY_HIGH_RISK_ACK=ACKNOWLEDGED`.
6. For HIGH risk or data-mutating SQL, requires `BACKUP_EVIDENCE_PATH` to be a relative path
   under gitignored `.backups/`. Evidence and artifact paths are canonicalized; traversal,
   outside absolute paths, missing files, and symlink escapes fail. The wrapper recomputes all
   SHA-256 values. Recovery evidence uses one of two explicit modes:
   - `data_mutating_or_destructive` retains the existing relation-level workflow and binds the
     exact pending versions, migration content batch digest, affected relations, per-relation
     row counts, backup artifacts, a separate restore-validation artifact, and human approval.
   - `high_risk_schema_only` is allowed only when the batch is HIGH solely because of reviewed
     schema/security operations, has zero affected relations, and the executable SQL scan finds
     no mutation, data loss, or destructive ALTER. Its evidence is bound to the Production ref,
     immutable boundary, approved drift fingerprint, exact migration hashes, backup source and
     hashes, application-owned restore result, explicitly allowlisted Supabase-managed gaps,
     isolated migration/pgTAP replay, migration audit, zero unapproved pending conflicts, and operator
     approval. Before confirmation the wrapper repeats the application-owned restore in a new,
     network-isolated disposable Supabase-compatible Postgres environment. Unknown restore
     failures and any Wasla-owned schema or data failure always block.
   Approved pending transitions retain their total count and exact approval records in the
   recovery evidence. The wrapper compares those records with its freshly computed pre-push
   gate and rechecks the same approval context immediately before push. An approval from a
   different observed state, target, project, boundary, or migration batch is rejected.
   The schema-only candidate for the reviewed T4 batch is generated with
   `npm run db:backup:evidence:t4`; generation leaves approval `PENDING` and never deploys.
   For the relation-level mode, a caller-written `pass: true` value or restored-result JSON is
   not restore evidence. Generate
   the artifact from one or more plain-SQL backup files with
   `npm run db:validate-backup-restore -- <.backups/manifest.json> <.backups/output.json>`;
   the repository workflow imports the exact files into a network-isolated disposable Postgres
   container, queries every affected relation itself, and HMAC-signs the result with a per-run
   secret stored only under gitignored `.backups/.restore-validation-keys/`. The signature is a
   tamper marker, not a local trust anchor: before allowing confirmation, the deployment wrapper
   independently imports the checksum-bound SQL again into a new isolated Postgres container and
   requires its own relation row counts to exactly match the evidence.
7. Requires the exact `DEPLOY_CONFIRMATION` printed by the wrapper. It binds the Production
   project ref, full repository HEAD, exact pending migration versions, and full batch digest;
   changing any component invalidates an earlier confirmation.
8. Immediately before spawn, recomputes HEAD and the migration batch and freshly checks the
   linked project identity. Any change suppresses the push.
9. Runs the push, then parses `supabase migration list --linked` using the shared table/JSON
   parser and confirms every previously pending version is applied.
10. Compares the latest remote version to `immutableThrough`. If it is newer, deployment may
    be complete but the wrapper exits with `POLICY UPDATE REQUIRED` and does not claim fully
    synchronized governance. It never edits the policy automatically.

It never runs `migration repair`, never retries a failed push, and never marks a failed
migration as applied — a failure means stop and get a human to look at Production.

Deployment-specific schema/RLS/storage verification (e.g. the exact columns/constraints one
particular migration batch introduces) remains a targeted, read-only step run per deployment —
it is inherently specific to what that batch changes and is not something a generic gate can
derive on its own.

Workflow:

1. `npm run db:prepush` → **PASS**, or a reviewed HIGH classification with no other failures
2. Prepare bound backup/restore evidence when required and obtain explicit human approval
3. Run `npm run db:deploy:production`, copy its exact current confirmation, then rerun with the
   required environment variables

---

## Authoring new changes

1. Confirm Production state with `supabase migration list --linked` (read-only).
2. If the latest migration is unapplied locally and on Production, extend it only when safe.
3. Otherwise create **one forward-only** migration with timestamp **greater than**
   `immutableThrough` in `supabase/migration-policy.json`.
4. Run `npm run test:migrations` and `npm run audit:migrations`.
5. Deploy to Production only with explicit human approval, via `npm run db:deploy:production` —
   never via baseline bootstrap or a raw CLI push.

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
