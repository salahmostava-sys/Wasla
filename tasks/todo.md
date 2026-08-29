# B5 checklist

- [x] Implement canonical payroll totals and route all financial consumers through it.
- [x] Decouple financial column grouping from visual tone metadata.
- [x] Implement sequential approval batching at the existing 500-record RPC limit.
- [x] Preserve the B4 period lock and row-operation isolation.
- [x] Implement partial failure refetch/feedback/retry behavior.
- [x] Add canonical, negative-net, dynamic-column, hidden-column, snapshot, and payslip regressions.
- [x] Add 500/501/1000/1001 boundary and deferred sequencing/failure/lock/retry tests.
- [x] Run TypeScript, strict ESLint, focused tests, full frontend tests/coverage, server/API tests, build, bundle audit, and `git diff --check`.
- [x] Confirm `Migration: NO`, `Schema changed: NO`, `RLS changed: NO`, `RPC changed: NO`.
- [x] Stop after B5; report B6 only as remaining work.

# B6 checklist

- [ ] Complete the B6 audit/design gate and record permission, reversal, identity, and historical-backfill decisions.
- [ ] Create exactly one additive forward migration through the Supabase CLI; do not edit historical migrations or baseline files.
- [ ] Add durable `paid_at`/`paid_by`, protected payment transition, atomic authorized RPC, exact installment settlement, completion rule, and audit event.
- [ ] Include approved installment identity in new immutable approval snapshots; reject unsafe historical inference.
- [ ] Replace frontend multi-step Mark Paid orchestration with one RPC and preserve B4 locks/refetch/retry behavior.
- [ ] Add and run focused frontend, SQL/governance, and disposable local integration tests.
- [ ] Run full validation, review the diff, and confirm production DB/migration/deployment were not touched.
- [ ] Stop after B6 and recommend the P0 Final Audit.
