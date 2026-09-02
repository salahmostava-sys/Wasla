# API traffic and denial-of-service hardening audit

Date: 2026-09-02

Scope: frontend, Node/Vercel APIs, AI backend, Supabase clients, Realtime and Telegram
Safety boundary: repository inspection and local/mock tests only. No Production request, load test, migration, schema change or data mutation was performed.

## Method and baseline

The audit combined a full-repository lexical inventory (651 runtime TypeScript, TSX, JavaScript and Python files), call-site review of the highest-volume services, and focused local tests. Lexical totals are discovery bounds rather than runtime totals: 686 `.from`/`.rpc`-shaped calls (including non-Supabase `from` methods), 10 direct `fetch` calls, 73 React Query hook sites, 160 effects, four polling configurations, six Realtime sites and 60 `select('*')` sites. Exact Production latency and payload percentiles are intentionally not invented; those require existing sanitized telemetry or a separately approved staging load test.

The meaningful before/after baseline for this change is deterministic:

| Scenario | Before | After | Evidence |
| --- | ---: | ---: | --- |
| Equivalent Realtime table-array rerender | 2 subscriptions, 1 teardown | 1 subscription, 0 teardown | hook regression test |
| Employee query unmount | HTTP request continues | Supabase request receives an aborted signal | hook regression test |
| HTTP 4xx query failure | up to 2 client retries except 401/403 | 0 retries for every 4xx, including 429 | retry regression tests |
| HTTP 5xx/query transport failure | up to 2 client retries | at most 1 client retry | retry regression tests |
| Stalled Telegram JSON/photo request | unbounded application wait | abort at 15 seconds | server regression test |
| Stalled Telegram salary PDF upload | unbounded application wait | abort at 30 seconds | shared bounded transport |

## Request inventory and recommendations

| Location / feature | Request and trigger | Frequency / duplicate risk | Payload / impact | Recommendation | Risk |
| --- | --- | --- | --- | --- | --- |
| App bootstrap / auth | Supabase session, profile and role reads on mount/auth events | Low; `INITIAL_SESSION` is already de-duplicated and role is cached per user | Small; authentication-critical | Keep | Low |
| Global QueryClient | All React Query reads | Five-minute default stale time; focus/reconnect refetch disabled; one retry after this change | Varies | Keep conservative retry policy | Low |
| Dashboard | `performance_dashboard_rpc` on mount/month change, five-minute polling and debounced Realtime invalidation | One feature request per cold refresh; burst invalidations already coalesce for two seconds | Aggregated response; replaces historical fan-out | Keep | Low |
| Employees | `employees` plus nested app assignments on mount; client pagination | `ceil(N/1000)` pages, plus one empty terminal page when `N` is an exact multiple of 1000; Realtime invalidation | Full employee rows; grows with company size | Cancellation fixed now; move screen to existing server-paged API in a separate UX-reviewed change | Medium |
| Employee profile/modal | Employee and related operational data on open | Four parallel feature reads; cached for 60 seconds | Bounded to one employee | Keep lazy modal loading; consider one read RPC only after measuring | Medium |
| Orders spreadsheet | Employees, apps and assignments (3 parallel), monthly orders, month lock | Five cold requests; 60-second base cache and 15-second month cache | Monthly rows may be large | Existing month bounds and caching are appropriate; measure before consolidation | Medium |
| Attendance month | Employees, orders, apps and employee-app links in parallel | Four feature reads plus pagination where applicable; 60-second cache | Monthly orders dominate | Keep month bounds; candidate for one read RPC only if telemetry proves latency | Medium |
| Payroll | Monthly context fan-out, then one preview RPC; Realtime invalidates both phases | Two phases, 20-second cache; CPU-only preparation is separately cached | Sensitive and potentially large | Preserve calculations; later propagate AbortSignal through every phase-1 source | High |
| Finance / treasury | Accounts, apps, categories, balances and transactions | Up to five parallel reads per cold tab; 30–60 second caches | Financial data | Preserve separation/RLS; add server pagination only where list growth is measured | High |
| Settings hub | Active-tab components fetch their own data | Lazy by tab; most 60-second cache | Usually small | Keep; do not prefetch all tabs | Low |
| Activity log search | Server query after search/filter/page change | Search is already debounced by 400 ms | Paged audit rows | Keep | Low |
| Other list searches | Mostly local filtering of already loaded data | No request per keypress | Existing payload | Keep; server-search only with server pagination migration | Low |
| Alerts | Alert queries on mount and five-minute polling | Bounded; focus refetch disabled | Small/medium | Keep five-minute interval; avoid adding Realtime plus polling for the same source | Low |
| Realtime | Six subscription sites, shared two-second invalidation debounce | Equivalent-array resubscribe fixed; cleanup exists | Low traffic but reconnect churn was possible | Stable table-key subscription | Low |
| Salary-slip Telegram | Multipart `sendDocument` on explicit/batch send | Concurrency capped at five; claim-before-send gives idempotency | PDF, validated and size-bounded | 30-second transport deadline; no automatic retry | High |
| Other Telegram sends/downloads | Telegram Bot API on explicit, webhook or scheduled actions | Per-user/webhook limits; batches capped at five | Small JSON/images | 15-second deadline; no automatic send retry | High |
| Frontend server functions | Central authenticated POST to `/api/*` | One request per explicit feature action/query; no automatic transport retry | Varies by endpoint | Do not apply a blanket client timeout to side effects; design per-endpoint cancellation/idempotency first | High |
| Groq / AI API | Authenticated chat and analytics actions | 15/min chat, 30/min analytics per user | Expensive external calls | Existing timeout, request ID, response validation and circuit breaker; keep | High |
| Python AI service | Model endpoints | Default 60 requests/60 seconds per client IP; Redis with two-second socket/connect timeout and bounded in-memory fallback | CPU/model-sensitive | Keep 429 + `Retry-After`; configure Redis for multi-instance deployments | High |
| Node API shell | All Express routes | Coarse 1000 requests/15 minutes per IP plus endpoint-specific database-backed limits | General | Keep defense in depth; endpoint limits are authoritative | Medium |

## Existing server protections

- Request bodies: 256 KiB globally in Express and 2 MiB for the AI route. Endpoint schemas and PDF validation impose additional field/list/file bounds. Vercel platform limits still apply to serverless wrappers.
- Rate limits: salary 30/min/user; Groq and AI chat 15/min/user; AI analytics 30/min/user; admin update 30/min/user; Telegram API actions 300/min/user; rider menu 20/min/chat; Telegram linking 5/5 min/sender.
- Concurrency and idempotency: Telegram batches use concurrency 5. Notifications and salary slips claim a unique pending record before sending. No retry was added to side-effecting Telegram sends.
- Timeouts: Groq already aborts and opens a circuit breaker; Redis has two-second socket/connect limits; this change bounds every reviewed Telegram HTTP path.
- Observability: request IDs and sanitized error logging exist for AI and server routes. Telegram logging redacts bot credentials. Rate-limit responses use HTTP 429; the Python service includes `Retry-After`.

## Caching, polling, cancellation and retry conclusions

React Query already supplies shared in-flight de-duplication by query key. Global focus/reconnect refetch is disabled and the common stale window is five minutes. Feature-specific shorter windows correspond to mutable month grids or operational status. Adding another cache layer would increase stale-data and invalidation risk, so none was added.

Polling is limited to four reviewed sites; dashboard and alerts poll at five minutes. Realtime invalidation is debounced for two seconds. The fixed Realtime dependency prevents connection churn without delaying real table-list changes. Employee reads now terminate at unmount/staleness and at their 12-second deadline. All 4xx failures, especially 429, are final at the React Query layer; transient failures get one retry at most. Supabase client-internal behavior remains unchanged.

## Index candidates — proposal only

No index or migration is included. Candidate review should use `EXPLAIN (ANALYZE, BUFFERS)` against sanitized staging-scale data and first confirm equivalent indexes are absent:

- `daily_orders (date, employee_id, app_id)` for month grids and payroll context.
- `attendance (date, employee_id)` for monthly attendance/payroll joins.
- `finance_transactions (transaction_date, account_id)` for paged treasury history.
- `telegram_notification_logs (employee_id, notification_date, status)` for delivery history, excluding uniqueness already provided by claim indexes.
- Search across employee name/national ID/phone may need purpose-built trigram indexes only if measured server-side search latency justifies the write/storage cost.

Because any accepted candidate requires a forward migration and database review, implementation stops at this proposal boundary.

## Abuse scenarios reviewed

- Rapid search typing: only the server-backed activity log can create traffic and is already debounced; other reviewed searches are local.
- Double click / repeated submit: mutations use pending UI state or server idempotency where financial/Telegram impact is material. No blanket client-only lock is treated as authorization.
- Refresh loops and tab focus: global focus/reconnect refetch is disabled; explicit polling is bounded.
- 429 storms: clients no longer retry 429. Server limits remain fail-closed.
- Slow upstreams: Telegram, Groq and Redis paths are bounded. No automatic retry was added to message sends.
- Large payloads: Express limits, schema validation and PDF validation remain intact. Limits were not raised.
- Multi-instance AI deployment: Redis is the durable shared limiter; in-memory fallback is per-process and must not be considered globally authoritative.

## Deferred work

1. Convert the Employees screen from full-data client pagination to its existing `getPaged` service after confirming filter/export UX parity.
2. Add sanitized request-count, duration and response-size telemetry by route/query family; never log tokens, prompts, payroll fields or message bodies.
3. Run approved staging-scale tests for p50/p95/p99 latency, payload bytes, query count and rate-limit recovery. Never direct this workload at Production.
4. Evaluate the index candidates from real staging query plans. Any accepted index requires a separate reviewed forward migration.
5. Define per-endpoint execution deadlines and cancellation status for internal POST actions. A blanket browser timeout is unsafe because payroll or Telegram work may continue server-side after the client aborts.
