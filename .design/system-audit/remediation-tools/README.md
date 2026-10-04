# Bounded functional checks for the October 4 repairs

These are functional regression checks authored by the implementation owner. They
do not replace independent security hunters, critics, or candidate/final verifiers.
The SQL fixtures belong here, outside the standard pgTAP test directory: they need
the minimized schema below and must never run against a shared or linked database.

Use existing local `node:24-bookworm` and `postgres:17-bookworm` images only, with
`--pull never`. Do not install dependencies. A trusted launcher makes a disposable
source copy under an externally assigned agent scratch directory. Exclude `.env`,
credentials, auth state, backups, build output and dependency caches from that copy.
Mount source and the existing Node dependencies read-only. Never mount the Docker
socket or the retained audit directory into a target process.

All checks used `--network none --read-only --cap-drop ALL
--security-opt no-new-privileges`, a non-root user, and `/usr/bin/env -i`. Write
access was restricted to a size-limited `/scratch` tmpfs, with `HOME` and `TMPDIR`
set there. No result files from the target sandbox were promoted or retained.
The report contains the parent's summary of tool output, not independently retained
runtime security evidence.

| Check | Command inside the isolated container | Resource limits |
|---|---|---|
| Server/API suite | `node --test --test-concurrency=2 server/lib/*.test.js server/lib/api-tests/*.test.js server/lib/domains/*.test.js server/lib/telegram/*.test.js server/lib/telegram/core/*.test.js` | 2 CPU, 1 GiB RAM, 96 PIDs, 10 MiB file, 128 MiB scratch, 120 s |
| Real SDK retry comparison | `node --test server/lib/api-tests/dataApiRetryBudget.test.js` | 1 CPU, 512 MiB RAM, 64 PIDs, 10 MiB file, 64 MiB scratch, 75 s |
| Actual AuthProvider and auth service | `node --loader ./.design/system-audit/remediation-tools/frontend-loader.mjs --test .design/system-audit/remediation-tools/auth-session.test.mjs` | 1 CPU, 512 MiB RAM, 64 PIDs, 10 MiB file, 64 MiB scratch, 60 s |
| Large order transforms | same loader, `--test .design/system-audit/remediation-tools/orders-large-fixture.test.mjs` | same limits as Auth |
| TypeScript | `node --max-old-space-size=2048 node_modules/typescript/bin/tsc -p frontend/tsconfig.app.json --incremental false`; also `tsconfig.node.json` | 2 CPU, 2.5 GiB RAM, 64 PIDs, 10 MiB file, 64 MiB scratch, 180 s |
| Changed frontend lint | `node --max-old-space-size=2048 ../node_modules/eslint/bin/eslint.js services/authService.ts services/authService.test.ts app/providers/AuthContext.tsx app/providers/AuthContext.test.tsx services/supabase/dataGatewayFetch.ts services/supabase/dataGatewayFetch.test.ts shared/lib/reactQuerySafety.ts shared/lib/reactQuerySafety.test.ts --max-warnings=0` from `frontend` | 2 CPU, 2.5 GiB RAM, 64 PIDs, 10 MiB file, 64 MiB scratch, 120 s |
| Migration guard regression tests | `node --test scripts/check-migration-history.test.mjs` | 1 CPU, 512 MiB RAM, 64 PIDs, 10 MiB file, 64 MiB scratch, 60 s |
| Current manifest hashes and forward-only repair | `node --test .design/system-audit/remediation-tools/migration-current.test.mjs` | same limits as migration guard tests |
| SQL guards and two-connection race | `/bin/sh /source/run.sh` | 1 CPU, 256 MiB RAM, 64 PIDs, 32 MiB file, 256 MiB scratch, 60 s, 256 open files |

Node environment allowlist: `PATH=/usr/local/bin:/usr/bin:/bin`, `HOME=/scratch`,
`TMPDIR=/scratch`. Server checks additionally use
`SUPABASE_URL=https://fixture.invalid` and `SUPABASE_ANON_KEY=fixture-public-key`.
Every remote dependency in those tests is mocked; the OS network barrier remains
mandatory. Mount nested `frontend/node_modules` read-only for lint because that
directory contains the installed React Hooks plugin. This loader substitutes the
Auth provider's service/logger/inactivity-hook boundaries, and the standalone auth
service's client/server-function boundaries. React, React Query, Router and jsdom
are real installed libraries; the inactive-session cleanup code is actual source.

Postgres environment allowlist:
`PATH=/usr/lib/postgresql/17/bin:/usr/bin:/bin`, `HOME=/scratch`, `TMPDIR=/scratch`,
`LANG=C.UTF-8`. The race launcher additionally sets the safe per-process
`PGAPPNAME=fixture_lock`. The server exposes loopback only inside the isolated
namespace and has no published host port.

Prepare SQL fixture input with the trusted parent-authored generator:

```powershell
python .design/system-audit/remediation-tools/minimal_database_fixture.py D:/Wasla <assigned-scratch-source-directory>
```

Copy `run-database-fixture.sh` to that directory as `run.sh`, the new migration as
`repair.sql`, `sql/account_and_month_guards.sql` as `assertions.sql`, and the two
race files as `concurrent-lock.sql` and `concurrent-write.sql`. Mount only this
source directory read-only at `/source`, then run the SQL command in the table.
The minimized Auth tables and source-selected policies are not a full Supabase
catalog or a running GoTrue provider. Provider schema/privileges, all forward
migrations and all pgTAP regressions still need a separate isolated replay before
deployment.

The baseline retry comparison used the two standalone transport/retry modules
from commit `efce3c875f97d117c54fb867eac726247e94bd95`, identical installed SDK,
dummy response bodies and a query retry delay of zero. Baseline budgets were
8/8/2/2 for 503/520/403/500; repaired budgets are 4/4/1/2. The existing SDK's
1/2/4-second backoff stays enabled. Do not use these numbers as production latency.

The full frontend Vitest suite and Vite build were not rerun for the final repairs:
the installed toolchain has Windows native binaries, with Linux esbuild/Rollup/
Rolldown binaries absent. No dependencies were downloaded to bypass this limit.
Prior full frontend/build results in the main report belong to the earlier UI
checkpoint; the isolated Auth checks, lint and TypeScript results cover these
later edits.
