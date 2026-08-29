# P0 Phase B6 — Payment integrity audit and design gate

## Scope

Only durable salary payment state, atomic approved-installment settlement, authorization, retry/idempotency, and the minimum frontend contract change are in scope. No payslip delivery, payment reversal, baseline rewrite, or production execution is in scope.

## Audit findings

- Mark Paid currently performs installment updates and advance completion as separate browser mutations, then marks the row paid only in local React state.
- `salaryDomain.ts` currently derives `paid` from live installment counts. That makes a no-advance approved salary look paid and lets unrelated installment lifecycle state change the salary status.
- `salary_records.calc_status` already contains `paid`, but calculation upserts can write that lifecycle field. It is not a safe source of payment truth for B6.
- Approved payroll is protected by `protect_approved_salary_record()` and the `salary_records` trigger. Payment must be the only controlled exception for two new payment metadata fields.
- The existing audit architecture is `audit_log` plus `log_audit_event()`. B6 will use an update trigger on `paid_at` so a successful first transition produces one financial audit event; already-paid retries perform no UPDATE and produce no duplicate event.
- No salary-payment reversal, unpay, refund, or reopen-after-payment operation exists. Existing unapproval is a pre-payment approval transition and remains separate. B6 does not invent reversal semantics.

## Authorization decision

The payment command uses `private.has_permission('salary', 'approve')`, whose canonical permission key is `salaries` and whose action reads `user_permissions.can_approve`. This is the existing payroll financial capability used by the approval RPC, is available to admin/finance defaults, and is not available to HR by default. The current browser Mark Paid gate incorrectly uses `can_edit`; B6 changes it to `can_approve` and keeps the database check authoritative.

## Approved installment identity decision

New approvals extend the existing immutable `sheet_snapshot` JSON with `advanceInstallmentIds`. The payment RPC reads that approved snapshot; it never trusts live browser installment IDs. Historical approved rows without this identity are not backfilled or guessed: if their approved advance deduction is non-zero, payment stops with an explicit identity-unavailable error until a separate product/data decision exists. A zero-deduction historical row can be paid without installment settlement.

## Durable model decision

Add nullable `salary_records.paid_at` and `salary_records.paid_by` with a pair-consistency check. `paid_at IS NULL` means unpaid; `paid_at IS NOT NULL` means paid. Existing rows remain unpaid/unknown with no inferred historical backfill. The existing calculation lifecycle column remains untouched.

## Transaction contract

`mark_salary_paid(p_salary_id)` authenticates and authorizes, locks the salary row, validates approved state and immutable installment identity, locks the exact referenced installments and advances, settles only those installments with database time, completes affected advances only when all of their installments are deducted, writes `paid_at`/`paid_by`, and returns the authoritative final payment state. Any failure rolls the whole transaction back. A paid retry returns the existing state without mutation.
