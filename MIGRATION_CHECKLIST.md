# Migration Checklist

Use this checklist before merging or deploying any database change.

---

## Before writing SQL

- [ ] Read `DATABASE_CHANGE_POLICY.md`
- [ ] Run read-only: `supabase migration list --linked` (do not push)
- [ ] Confirm no pending edit to an already-applied migration file
- [ ] Confirm new timestamp is **greater than** `20260813150000` (see `supabase/migration-policy.json`)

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
npm run audit:migrations
npm run db:baseline-reset
```

- [ ] Migration guard passes
- [ ] Baseline bootstrap passes (isolated workdir)
- [ ] pgTAP tests pass inside bootstrap (when Docker available)
- [ ] Application tests pass if app code depends on schema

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
lint, strict Wasla-owned drift detection, SQL risk classification, isolated baseline replay,
and targeted tests — without
applying anything to Production.

---

## Before Production deploy

- [ ] Manual backup / restore point verified
- [ ] **`npm run db:prepush` passes** (mandatory safety gate — read-only linked checks + local replay)
- [ ] Exactly one pending migration (or approved batch) identified
- [ ] `supabase db push --linked` approved by human — **never** from `db:baseline-reset` or `db:prepush`
- [ ] Post-deploy: read-only validation queries documented in deploy report
- [ ] Update `immutableThrough` in `supabase/migration-policy.json` to newest applied version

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
