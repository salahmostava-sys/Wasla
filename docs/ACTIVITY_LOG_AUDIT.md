# Business activity auditing

The July load-reduction migration removed most business-table audit triggers.
`20261005211219_restore_business_activity_audit.sql` restores row-level capture
for the 72 business tables explicitly listed in the migration. Employee edits,
orders, attendance, payroll, configuration, assignments, imports and automatic
business writes use the same database hook.

Each successful insert, update or delete captures the table, record ID,
authenticated actor and sanitized before/after snapshots in `audit_log`.
The audit insert belongs to the original transaction: a rollback leaves no
successful event. Timestamp-only writes and no-op updates are skipped.
Service-role and background operations have no authenticated actor and appear
as system activity; the hook does not infer a user from an old `updated_by` value.

Credential fields and nested credential values are redacted before persistence.
Secret settings stored as `{ key, value }` are also protected. Update snapshots
include `__audit_changed_fields`, so a protected value change remains visible
even when both values are redacted. The frontend also sanitizes historical
snapshots before summaries, details and Excel export.

Audit tables, rate limits, archived leave records and Telegram transport,
delivery, challenge and staging tables are excluded to prevent recursive logs
and technical noise. Location and application telemetry are not newly audited.
Existing read permissions and two-month retention remain unchanged.

The page shows a bounded summary, an affected-record label and expandable
before/after details. Mobile rows use a stacked layout. Results remain paginated
and refresh on opening the page, window focus or explicit refresh. Scheduled
polling is prohibited by the frontend request-efficiency policy. Excel export
includes readable changes and retains the existing 2,000-row limit.

Historical changes that were never logged cannot be reconstructed by this
migration. Logging begins when the migration is applied.

Validation uses an isolated Supabase baseline replay, pgTAP transaction and RLS
tests, frontend tests, type checking, lint and browser inspection. The pre-push
gate automatically selects the business-audit and reconciliation suites for
activity/audit migrations. Production application requires the existing
database deployment approval and backup/recovery workflow.
