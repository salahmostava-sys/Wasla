# Supabase Migration Baseline Assessment

First assessed 2026-07-14. Reviewed 2026-07-27.

## Current state (2026-07-27)

- Local migration files: 253.
- Linked Supabase migration entries: 253. `supabase migration list --linked` shows
  every local version matched to a remote one, and `db push --dry-run` reports
  "Remote database is up to date".
- There is no pending migration to merge into an existing unapplied file.

## Decision

Do not squash the applied migration history.

The original reasoning still holds — reducing the file count does not reduce
production query load, storage reads, Realtime traffic, or audit writes — and it
is now measured rather than asserted. From the CI baseline run, replaying all
migrations takes **83 s** against **47 s** from a baseline: a **36 s** saving, in a
workflow triggered manually a handful of times a year. Neither Docker nor the
Supabase CLI is installed on the maintainer's machine, so no local `db reset` pays
that cost either.

## What blocked the squash, diagnosed 2026-07-27

`supabase-baseline.yml` has run 14 times and failed 14 times, most recently at the
`Compare catalogs` step — so the equivalence proof has never passed and the squash
was never justified. Comparing the two catalogs from that run's artifact by set
rather than by position:

- Columns, constraints, enums, indexes, policies, relations, routines, schemas,
  triggers, views and publication tables are **identical**. Nothing is lost.
- The baseline grants **21 privileges that production does not have**, and grants
  nothing less. Fifteen are `REFERENCES`/`TRIGGER`/`TRUNCATE` on views. Six are on
  `edge_rate_limits`, a real RLS table where `anon` and `authenticated` currently
  hold no privilege at all — and `TRUNCATE` bypasses RLS entirely, so an anonymous
  caller could clear the rate-limit table.
- The remaining differences are `ordinal_position` only, which is cosmetic: no
  positional `INSERT` exists anywhere in the repo, and production is never rebuilt
  from the baseline.

**Production is not affected today** — the over-grant exists only in the generated
baseline, which has never been applied. It is a trap for whoever squashes next.

Two defects in the tooling made this hard to see and should be fixed before any
future attempt:

- `scripts/baseline/compare-catalog.mjs` compares arrays positionally and caps the
  report at 50 differences, so 50 lines of `ordinal_position` noise hid the 21
  grants entirely. Compare by set.
- `scripts/baseline/prepare-history.mjs` names 13 migration files literally and
  crashes on a missing one, so the tool that proves a squash is the thing most
  tightly coupled to the pre-squash filenames.

## Historical blockers (2026-07-14, now resolved or removed)

- Docker was unavailable locally. The CI workflow now provides it.
- The regex-based squash scripts (`build_final_squash.py`, `extract_tables_for_squash.py`,
  `squasher.py`) selected intermediate function and policy definitions from history
  and were never safe for rewriting an applied baseline. **Deleted 2026-07-27** —
  CI uses the official `supabase migration squash` instead.

## Safe baseline gate

A future squash is allowed only when all of these checks pass:

1. Export the canonical remote schema with the official Supabase CLI.
2. Generate a baseline from that schema, not by concatenating or regex-parsing historical migrations.
3. Start a disposable local Supabase database from the baseline.
4. Start a second disposable database from the full migration history.
5. Diff schemas, functions, triggers, RLS policies, grants, indexes, publications, and generated TypeScript types.
6. Run frontend typecheck, strict lint, tests, build, and a smoke test against the baseline database.
7. Archive old migrations only after the clean-room comparison is identical and a restore point exists.

## Rule for future changes

- Extend the latest owning migration only while it is still unapplied.
- After a migration is applied remotely, add a new forward-only migration for a genuinely new database change.
- Never edit remote migration history merely to reduce the number of files.
