# Performance improvements — 2026-10-04

Implemented and verified locally; production has not been deployed or measured.

## Retained changes

1. Defer the authenticated dashboard layout and alert badge until an authenticated route needs them. Login no longer imports the sidebar, global search and other dashboard dependencies through that layout. Session validation, permissions and data authorization remain intact.
2. Limit Rollup manual chunk assignment to explicitly matched modules. The previous assignment pulled shared clients and utilities into salary/PDF chunks that the login dependency graph then loaded. The installed Rollup version supports `onlyExplicitManualChunks` ([official configuration reference](https://rollupjs.org/configuration-options/#output-onlyexplicitmanualchunks)).
3. Reserve five API ingress permits atomically against the existing shared 600/minute counter. A warm runtime spends those credits locally rather than requesting a database permit for every call. Refill coalescing, expiration, cancellation and bounded state are tested. The database charges credits before use, so this cannot expand the aggregate quota. See [DOS_PROTECTION.md](DOS_PROTECTION.md) for deployment order and limits.

## Measurements

Five fresh Chromium contexts per build, each with a cold visit followed by a warm visit to `/login`. Median values below use the same local static server, gzip, ETag/304 revalidation, 80 ms network latency, approximately 2 Mbps download and 4× CPU throttling. Public settings use a local empty fixture; external fonts/telemetry are excluded identically. This measures local frontend delivery and execution, not production database or authentication latency.

| Measurement | Before | After | Change |
| --- | ---: | ---: | ---: |
| Compressed JavaScript loaded by cold login | 459,574 B | 378,049 B | 17.7% less |
| Cold asset transfer including response overhead | 508,996 B | 429,871 B | 15.5% less |
| Cold first contentful paint | 2,440 ms | 2,092 ms | 14.3% earlier |
| Warm first contentful paint | 520 ms | 540 ms | No repeatable improvement |
| Warm JavaScript body transfer | 0 B | 0 B | Existing 304 caching preserved |
| Internal limiter RPCs for ten reads in one runtime/window | 10 | 2 | 80% fewer |

The ten-read integration test still executes all ten data reads with the caller's authorization. The 80% figure concerns internal ingress checks; sparse traffic and cold runtimes may achieve less. The frontend build remains within the repository's bundle budgets: 336.7 KiB initial entry graph, 264.9 KiB largest chunk and 1,602.8 KiB total compressed JavaScript. Cold login loads additional lazy modules beyond the initial entry graph. Finer splitting increases asset requests from 13 to 21 and warm revalidation overhead from 3,900 B to 6,300 B; warm-load speed is not claimed as a gain.

Reproduce the browser measurement after building the selected checkout:

```powershell
node scripts/archive/profile-login.mjs before <baseline-dist-folder>
node scripts/archive/profile-login.mjs after frontend/dist
```

The script writes raw samples, medians and a screenshot under `.tmp/performance-speed/`. Chromium must be installed for the project's existing Playwright dependency. Compare on the same machine with other heavy work stopped. In this run, cold FCP samples were consistently lower after the change; a separate run while the frontend suite was running showed a smaller gain, so the final comparison was repeated with the suite complete.

## Discarded attempt

Permanent immutable caching for `/assets/*` failed the existing routing safety test: a missing deployment chunk can otherwise retain an HTML fallback as a cached asset. That change was reverted. The first profiling server lacked ETag/304 responses and overstated warm redownload cost; both final measurements use conditional revalidation. Existing `vercel.json` cache policy and its test are unchanged.

## Verification and deployment

- All 3,508 frontend tests across 363 files pass; typecheck and strict lint pass.
- All 658 server tests pass, including parallel reservations, multiple runtimes, expiry, cancelled waiters and ten gateway reads with two limiter reservations.
- All 26 migration policy tests pass; migration audit passes.
- Disposable database replay of the pending migration passes all 21 pgTAP files and catalog parity. SQL tests verify service-role-only reservation access, accounting shared with older callers, and delayed reservations that must not rewind a newer quota window. The last regression test failed before the monotonic-window correction and passed afterward.
- Frontend production build and bundle audit pass. A Chromium smoke test with local synthetic authentication/data opens dashboard, employees, salaries, finance and settings with no JavaScript page errors. This does not validate real production data or permissions.

The pending database migration must be deployed before the server starts using its reservation RPC. No production migration, gateway activation, load test or application deployment was performed during this work.
