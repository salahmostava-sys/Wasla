# Wasla security audit — incomplete after sequential retry

**Candidate validation and full source coverage are incomplete. This is not a security clearance.** Exact terminal reason: `platform_agent_thread_limit_after_recon1d_blocks_hunters_coordinator_and_independent_verification`. After fresh recon1d finished, two new hunter launches and two coordinator resumptions were rejected with `agent thread limit reached`. No user budget or voluntary time cutoff caused the stop.

Scope: standard whole-repository source audit of D:/Wasla, commit efce3c875f97d117c54fb867eac726247e94bd95 plus current dirty UI/API changes. Four required reconnaissance subjects now have source facts. Two additional fresh focused source reviewers also completed. They do not replace the full hunting, critic, Phase3 or Phase5 contracts.

The resumed ledger plans43units in9hunter assignments. All43 remain deferred: the first assignment was activated and passed the official validator but its actor never launched. No resumed-wave hunter result, post-wave critic or distinct final-clean critic exists. The earlier42-unit partial ledger and reports remain under history/incomplete-before-resume; the pre-closure43-unit state is under history/blocked-after-recon1d. Its previous two source-covered units are historical, not current full coverage.

## Source hypotheses awaiting formal independent disposition

- `profiles.self-reactivation`: own-profile UPDATE/activity boundary; subsystem `supabase/migrations#profiles`. Verify current deployed grants/triggers with a disabled dummy principal in an isolated database.
- `permissions.delegate-self-delete-fallback`: own explicit denial DELETE and role-template fallback; subsystem `role and explicit permission grant lifecycle`. Verify actual DELETE authority and regained effective permission with a dummy delegate.
- `orders/finance-month-lock-client-only`: direct daily-order mutation of a locked month; subsystem `order month locking and historical mutation lifecycle`. Observe only an otherwise authorized dummy write; payroll/payment consequences have not been demonstrated.
- `admin.session-revocation-uuid-as-jwt`: UUID passed into installed SDK's JWT signOut contract; subsystem `admin session revocation lifecycle`. Verify supported target-user revocation behavior; the handler propagates SDK errors, and administrator JWT substitution is not a fix.

Exact canonical coverage IDs for these subsystems are in coverage-ledger.json. Both focused fresh reviews retained these source chains for validation without severity. They are not finalized schema-shaped finding records. `admin.role-bypasses-settings-denial` was rejected as an unintended-bypass claim by focused review because docs/permissions/SUPER_ADMIN_AUTHORIZATION.md:118 documents the transitional API role exception. This does not automatically decide future product policy.

findings.json remains empty because formal candidate classification/final-record verification is missing, not because no vulnerabilities exist. Source traces and focused reviewer summaries are in the main system-audit report and its independent-source-review.md/focused-final-source-review.md addenda.

## Execution and deployment boundary

No target runtime code, network, credentials/environment files, production accounts, database mutation, load attack or scratch-evidence promotion was used in this security audit. Recon1d documented locally available launchers and dependencies but did not establish an audited OS target sandbox, safe descriptor-relative promotion, isolated database extensions or Linux-compatible dependencies. Current catalog/RLS/grants, gateway activation and hook attachment, provider session/storage configuration, Vercel headers/crons, proxy provenance, CI protection and Telegram attachment remain external facts.

Trusted skill JSON validators run in an already-installed Node Linux container with network none, read-only skill/report mounts and CPU/memory/process/file-size limits. Their success proves report format only. Main-project browser/unit/build checks are functional evidence, separate from runtime security validation.

The current PDF admission fix is consistent from focused source review:3MiB decoded PDF,4MiB Base64,16KiB JSON allowance, shared ingress/parser limits, decoded size and PDF header checks before storage. It is not an independently reproduced provider security result.

## Resumption

Use dispatch/manifest.json after delegation capacity changes. Reassign deferred units with fresh owners, run all hunting and required critics, validate each consolidated candidate with a fresh schema-shaped Phase3 reviewer, verify retained records with distinct fresh Phase5 reviewers, and regenerate reports. Runtime evidence first requires every OS isolation and trusted promotion control; do not substitute production or an unrestricted host process.

Root assumed terminal bookkeeping ownership only after the completed coordinator could not be resumed; prior files were preserved before edits. No independent-review requirement was waived.

## Subsequent local remediation (October 4)

The implementation owner added `20261004114426_account_session_and_order_month_guards.sql`, targeted session RPC handling, frontend revoked-session cleanup and Data API retry ownership. A disposable minimized database passed 27 guard cases and one two-connection lock/write case; the isolated server/API suite passed 664 tests. Four actual Auth service/provider cases passed, as did current TypeScript app/config checks and changed frontend lint. Real SDK GET JSON 503/520 requests changed from 8 to 4, and 403 from 2 to 1, in repeated comparisons. This is bounded functional verification by the implementation owner, not independent candidate or final security verification.

Docker now supplies the previously missing process/network/filesystem/environment/resource isolation for those functional checks. No target-created runtime artifact files were promoted. Full frontend Vitest/build requires missing Linux native dependency binaries, and full provider/catalog replay remains unvalidated. Metadata preserves the initial execution blockers as historical and records current blockers separately.

The 43 deferred units and incomplete status remain unchanged. New source must be re-read on resumption; original architecture/hypothesis documents are historical and do not assert that the repaired paths are unchanged. The migration is pending and no shared/production database, deployment, external provider or real identity was changed. See [the remediation report](D:/Wasla/.design/system-audit/REMEDIATION_REPORT.md) for exact scope, limits, replay instructions and rollout requirements.