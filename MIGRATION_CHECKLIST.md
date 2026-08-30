# Migration Checklist

Use this checklist before merging or deploying any database change.

---

## Before writing SQL

- [ ] Read `DATABASE_CHANGE_POLICY.md`
- [ ] Run read-only: `supabase migration list --linked` (do not push)
- [ ] Confirm no pending edit to an already-applied migration file
- [ ] Confirm new timestamp is **greater than** `immutableThrough` in `supabase/migration-policy.json` (currently `20260821142623`)

---

## While authoring

- [ ] One forward migration per logical change (or extend unapplied migration if still safe)
- [ ] Keep function/view/trigger/policy/index definitions for one object in a single migration
- [ ] Do **not** edit files at or below `immutableThrough`
- [ ] Do **not** move migrations out of `supabase/migrations/`
- [ ] Do **not** put oneoff fixtures in `supabase/migrations/`

---

## Local validation

```powershell
npm run test:migrations
npm run test:baseline-tools
npm run test:drift-baseline
npm run audit:migrations
npm run db:baseline-reset
```

- [ ] Migration guard passes
- [ ] Baseline bootstrap passes (isolated workdir)
- [ ] pgTAP tests pass inside bootstrap (when Docker available)
- [ ] Application tests pass if app code depends on schema

For a reviewed historical drift baseline candidate only:

- [ ] Run `npm run db:baseline:review -- --output .tmp/production-drift-baseline.candidate.json`
- [ ] Review project ref, immutable boundary, count, fingerprint, every entry's metadata, and pending attribution
- [ ] Run `npm run db:baseline:approve -- --candidate .tmp/production-drift-baseline.candidate.json --by <operator-id> --reason "<review reason>" --acknowledge APPROVED`
- [ ] Confirm the approved artifact is created once at the policy-referenced path and contains no sensitive data

For an approved baseline reconciliation only:

- [ ] Branch is listed in `baselineMaintenance.approvedBranches`
- [ ] Set `BASELINE_MAINTENANCE=1` for `npm run audit:migrations`
- [ ] Confirm only files listed in `baselineSqlFiles` changed
- [ ] Confirm `git diff --name-only -- supabase/migrations` is empty
- [ ] Label every missing-history prerequisite `BASELINE_RECOVERY_ARTIFACT` with later-DDL evidence
- [ ] Complete replay, forward migrations, pgTAP/RLS, catalog comparison, and `db:prepush`

Baseline-maintenance mode never permits editing an applied migration.

Optional Production dry-run (human-approved, linked project only):

```powershell
npx supabase db push --dry-run --linked
```

**Prefer the full gate instead:**

```powershell
npm run db:prepush
```

This runs migration immutability checks, linked history alignment, dry-run, ownership-scoped
lint, approved-historical-drift fingerprint validation, strict new-drift/conflict detection,
SQL risk classification, isolated baseline replay, and targeted tests — without
applying anything to Production.

---

## Before Production deploy

- [ ] Batch-bound backup evidence under `.backups/` prepared for HIGH risk or data-mutating SQL,
      including bounded/unbounded `UPDATE`, `DELETE`, `TRUNCATE`, destructive `DROP`/`ALTER`
      (canonical paths, recomputed checksums, affected-table row counts, repository-generated
      restore-validation artifact, and human acknowledgement — see `DATABASE_CHANGE_POLICY.md`)
- [ ] If using `high_risk_schema_only`, confirm explicit eligibility: HIGH schema/security risk,
      zero affected relations, no mutation/data loss/destructive ALTER, exact project/batch/
      migration/baseline hashes, application-owned restore PASS, only allowlisted managed gaps,
      isolated pgTAP replay PASS, zero unapproved conflicts, and recorded operator approval for
      any exact pending-conflict allowance. A `PENDING` candidate is not deployable.
- [ ] **`npm run db:prepush` passes**, or reports only a reviewed HIGH classification that will
      be handled by the wrapper's acknowledgement/backup flow
- [ ] Exactly one pending migration (or approved batch) identified
- [ ] Deploy only via **`npm run db:deploy:production`** — the single supported command that may
      run `supabase db push --linked`; never from `db:baseline-reset`, `db:prepush`, or a raw CLI call
- [ ] Type the wrapper's exact current `DEPLOY_CONFIRMATION` (project + HEAD + versions + batch digest)
- [ ] Post-deploy: read-only validation queries documented in deploy report
- [ ] If the wrapper reports `POLICY UPDATE REQUIRED`, update `immutableThrough` in a reviewed
      follow-up change; the wrapper never edits policy automatically

---

## Forbidden without explicit break-glass approval

- [ ] ~~`supabase migration repair`~~
- [ ] ~~`supabase db reset --linked`~~
- [ ] ~~Deleting `supabase_migrations.schema_migrations` rows on Production~~
- [ ] ~~Editing applied migration SQL~~
- [ ] ~~Replaying baseline `001–008` on Production~~
- [ ] ~~Moving historical files out of `supabase/migrations/`~~

---

## Fresh environment (developers / CI)

Use **only**:

```powershell
npm run db:baseline-reset
```

Do **not** use `supabase db reset` from the repository root for fresh schema — historical replay is broken and unnecessary.
