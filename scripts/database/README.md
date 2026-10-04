# Database scripts

## Production pre-push gate

```bash
npm run db:prepush
```

Runs `scripts/database/prepush-gate.mjs` — a **fail-closed** safety gate before any Production
`supabase db push --linked`.

The gate:

- Verifies git state and linked Supabase project ref (`supabase/migration-policy.json`)
- Enforces migration immutability (`npm run audit:migrations`)
  while allowing canonical baseline edits only when the policy-approved maintenance branch
  requests `BASELINE_MAINTENANCE=1`; applied migrations remain immutable
- Derives Wasla-owned schemas and cross-schema policies/triggers from the validated baseline
  registry; unclassified schemas or objects fail closed
- Runs mandatory linked lint only for Wasla-owned schemas and reports extension lint separately
- Runs read-only linked checks: `migration list`, `db push --dry-run`, scoped `db lint`, and a
  `db query` catalog comparison (without a historical-migration shadow replay)
- Strictly compares Wasla-owned relations, columns, constraints, indexes, routines, views,
  triggers, RLS, policies, grants, enums, and publication membership; known platform/extension
  differences are reported separately
- Normalizes only routine line endings and policy display qualification whose stored policy
  parse trees are identical; security semantics remain exact and material
- Classifies SQL risk in pending migrations
- Replays baseline `001–008` + post-cutoff forward migrations + pending migrations in an isolated local stack (`npm run db:baseline-reset` tooling)
- Runs pgTAP / SQL tests and application regression tests when pending migrations exist
- Approves only fingerprint-, project-, boundary-, target-migration-, and exact-batch-bound
  pending conflicts declared in `pendingConflictAllowances`; every other conflict fails closed

The baseline bootstrap treats SQL errors, incomplete TAP execution, and `not ok` assertions as
failures. A partial pgTAP plan is never accepted as a successful replay.

**Never applies `supabase db push` or any Production mutation; the only push command is a
`--dry-run`.**

The ownership implementation is in `prepush-ownership.mjs`. Wasla schemas come from
`supabase/baseline/registry_summary.json`; Wasla-owned policies on `storage` and triggers on
`auth` come from the corresponding registry files. The platform schema allowlist covers known
Supabase and installed-extension namespaces, while platform policies/triggers require an exact
object allowlist. Anything else is `UNKNOWN` and blocks the gate.

Tests: `npm run test:prepush-gate`

## Production deployment gate (the only command that pushes)

```bash
npm run db:deploy:production
```

`scripts/database/deploy-production.mjs` is the single supported path to
`supabase db push --linked`. It runs the full `db:prepush` gate above in classification mode,
then adds: a fresh project-ref check in the final pre-spawn critical section, pre/post
`immutableThrough` checks, comment/string-aware data-mutation detection (including `UPDATE`),
batch- and table-bound backup evidence with real-path containment and recomputed checksums,
an exact batch-bound confirmation, the push itself, and a shared-parser post-push history check.

Required environment variables, set only after a human has reviewed the gate's output:

| Variable | Required when |
|----------|---------------|
| `DEPLOY_HIGH_RISK_ACK=ACKNOWLEDGED` | Overall SQL risk is `HIGH` |
| `BACKUP_EVIDENCE_PATH=<relative .backups/ path>` | Overall risk is `HIGH`, or pending SQL mutates/destructively changes data (`UPDATE`, `DELETE`, `TRUNCATE`, destructive `DROP`/`ALTER`) |
| `DEPLOY_CONFIRMATION=<exact token printed by the gate>` | Always; binds Production ref, full HEAD SHA, exact pending versions, and migration-content batch digest |

Restore evidence is generated with `npm run db:validate-backup-restore -- <manifest> <output>`
from a manifest containing the batch digest, affected relations, and plain-SQL backup artifact
paths under `.backups/`. The repository workflow starts a uniquely named, network-isolated
disposable Postgres container, imports the exact SQL artifacts, and queries each restored
relation itself. It emits row counts and artifact checksums bound by an HMAC whose per-run key
lives only under gitignored `.backups/.restore-validation-keys/`. Caller-supplied restored JSON
is not accepted. The HMAC detects ordinary artifact editing but is not treated as a local trust
anchor: the Production wrapper independently restores the same checksum-bound SQL in a fresh
isolated container and compares its own row counts before it permits confirmation. Every
container is removed after validation and no linked database is contacted.

No other executable surface may run a raw `supabase db push`: the scanner covers npm scripts,
Husky hooks, workflows, root shell/PowerShell scripts, and JS/MJS/CJS/SH/PS1 files under
`scripts/`, including npx, path-qualified binaries, multiline shell, PowerShell, and process
argv forms. Documentation prose is not executable and is not scanned. The same scanner rejects
executable `migration repair` and linked reset commands.

Workflow: `db:prepush` PASS → human approval → `npm run db:deploy:production`

Tests: `npm run test:deploy-guard` and `npm run test:deploy-production`

## Current schema-only evidence candidate

For a high-risk migration that contains only schema/security operations, a fresh backup
manifest can be converted into a current evidence candidate with:

```bash
node scripts/database/create-schema-only-evidence.mjs \
  .backups/<run>/manifest.json \
  .backups/<run>/schema-only-evidence.json
```

The manifest must identify the linked project (`sourceProjectRef`), capture time
(`capturedAt`), capture provenance (`sourceVerification`), and artifact paths under
`.backups/`, including `schema.sql` and `data.sql`. The tool derives the pending batch,
hashes every artifact, verifies the current baseline and linked project, runs the
repository restore validation in an isolated container, and writes `operatorApproval` as
`PENDING`. It never approves evidence or executes a Production migration.

When the current gate contains exactly reviewed `pendingConflictAllowances`, schema-only
evidence retains the total conflict count, the exact approved transition records, and zero
unapproved conflicts. Evidence must match the deployment wrapper's fresh gate approvals;
missing, changed, duplicated or additional transitions block deployment. Actual allowlisted
managed restore gaps are retained as metadata, without SQL error messages or business values.

---

## Historical one-off scripts

These Node scripts are **archived tooling** from earlier RLS and schema consolidation work. They are **not** wired to `package.json`, CI, or the baseline bootstrap.

| Script | Purpose (historical) |
|--------|----------------------|
| `generate_rls.js` / `generate_rls_v2.js` | Query linked Supabase policies and emit consolidation SQL |
| `fix_all_rls.js` | Bulk RLS repair generator |
| `fix_auth_role.js` / `fix_remaining_auth_uid.js` | Auth-role / `auth.uid()` migration helpers |
| `generate_fk_indexes.js` | Suggest FK indexes from schema introspection |

## Safety

- **Do not run casually** against production or linked projects without explicit review.
- **Do not re-run** expecting idempotent results — output was meant to be reviewed and applied as numbered migrations at a point in time.
- Prefer current workflows: `supabase/migrations/`, `npm run db:baseline-reset`, `npm run db:prepush`, and `DATABASE_CHANGE_POLICY.md`.

For disposable local validation SQL, see tracked files under `supabase/oneoff/` (except local-only production-parity fixtures listed in `.gitignore`).
