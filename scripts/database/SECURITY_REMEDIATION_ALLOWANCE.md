# Exact security remediation allowance

This temporary governance path exists only to deploy the reviewed Production ACL remediation batch while the vulnerable ACL state is intentionally **not** accepted as historical drift.

It is fail-closed and bound to the Production project, immutable boundary, exact current drift count/hash, exact ordered migration files and content digests, and exact batch digest. The wrapper also requires the reviewed Production conflict evidence to be part of the pinned current drift and replays the dedicated ACL/orphan pgTAP tests before it may suppress the two known governance blockers.

It does **not** suppress unrelated failures, application test failures, unknown drift, project mismatch, migration-history mismatch, lint failures, backup/recovery requirements, HIGH-risk acknowledgement, deployment confirmation, or final batch rediscovery.

After both migrations are applied and post-deploy verification succeeds, remove the temporary `securityRemediationAllowances` policy entry and restore the standard `db:prepush` / `db:deploy:production` package scripts as part of post-deploy governance. Do not convert the vulnerable pre-remediation drift into an approved baseline.
