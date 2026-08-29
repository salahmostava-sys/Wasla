# P0 Phase B5 — Payroll consistency and bulk approval hardening

## Audited calculation flow

Before B5, the current flow is:

```text
Payroll inputs / month preview
  -> salaryDomain builds SalaryRow
  -> useSalaryTable.computeSalaryRow derives table totals and raw net
  -> useSalaryPersistence builds approval payload and clamps net to zero
  -> approve_salary_records validates/stores the payload (maximum 500 rows)
  -> capture_salary_month_snapshot stores the approved salary context
  -> PayslipModal and buildBatchSlipHTML independently derive raw net
  -> PDF/Telegram delivery receives the independently derived slip values
```

The database and approval path establish the business rule that net salary
cannot be negative. The table, `netSalaryFromSnapshot`, payslip, and batch slip
paths currently omit that clamp. Dynamic-column storage also uses the visual
tone name as the addition/deduction classifier in several table/slip paths.

Approved rows already merge their immutable `sheet_snapshot` into the display
row. B5 preserves that historical behavior and only makes the shared numeric
calculation consistent for the components being displayed or approved.

## B5 implementation slices

1. Add one domain-level canonical payroll totals function with the established
   zero floor and explicit dynamic-column classification.
2. Route table totals, snapshot-derived net, approval record construction, and
   payslip/batch-slip computed values through that result.
3. Decouple dynamic-column financial grouping from presentation tone while
   preserving all existing colors and visibility behavior.
4. Add the service-contract batch limit and sequential approval batching with
   per-batch version-conflict retry, progress, stop-on-error, refetch, and
   localized partial-success feedback.
5. Add focused regressions for negative net, dynamic/hidden columns, approved
   snapshots, payslip consistency, batch boundaries, sequencing, lock behavior,
   first/later failures, and retry eligibility.
6. Run the required focused and full validation gates; do not touch B6 or the
   database/migrations/RPC/RLS/permissions.

## Explicit non-goals

- No database migration, schema, RPC, RLS, permission, or Telegram schema work.
- No paid-state, payment transaction, installment redesign, or B6 work.
- No SalaryTable virtualization/layout refactor or unrelated cleanup.

# P0 Phase B6 — Durable payment state and atomic settlement

1. Audit the current Mark Paid flow, reversal semantics, permission ownership,
   approved identity, protection trigger, audit framework, and migration workflow.
2. Add one forward-only additive migration with durable paid metadata, the
   payment-field guard, the atomic authorized payment RPC, exact snapshot-based
   installment settlement, and existing audit integration.
3. Extend new approval snapshots with exact installment identity and expose the
   typed RPC contract without changing approved financial values.
4. Replace browser-side payment orchestration with one RPC command, preserve the
   B4 row/month locks, refetch after success or an idempotent retry, and gate the
   UI with the authoritative payroll approval capability.
5. Add focused frontend, SQL/static governance, and disposable local database
   integration coverage for authorization, identity, atomicity, idempotency,
   concurrency, rollback, reload, and B4 regressions.
6. Run the required validation and stop after B6. Never execute a production
   migration or deployment.
