# API DoS protection

Implemented locally on 2026-10-04. Production has not been deployed or activated.

Automatic Vercel deployments from `main` are held in `vercel.json` while the
database migration gate is blocked. This allows the reviewed branch to merge
without replacing the working Production deployment. After the required database
migrations and verification pass, remove the `git.deploymentEnabled.main: false`
hold in the application release commit. Preview deployments remain enabled.
This setting does not disable GitHub tests or database deployment checks.

## Behavior

- API ingress: 120 requests per IPv4 address or IPv6 /56 subnet per 10-second window in each warm runtime; 600 per minute shared across runtimes through the service-role-only `reserve_api_ingress_permits` RPC. Each reservation charges five admissions atomically against the same counter as the older one-at-a-time limiter. Warm runtimes consume these credits locally until the database window resets; unused credits are never refunded.
- At most 32 admitted requests and 10,000 tracked IP/subnet entries per warm runtime. Extra work returns 503; exceeded traffic limits return 429 with `Retry-After`. A failed or stalled shared limiter returns 503, with a 3-second deadline and short rejection caching.
- Missing/malformed bearer headers on protected routes and oversized bodies are rejected without remote work. Telegram webhook and cron shims also use the ingress guard. Cron shims now accept GET, matching Vercel schedules and the Express routes.
- The existing Express limit of 1,000 requests per IP per 15 minutes now runs before JSON parsing and shared checks. Express parses at most 256 KiB normally, or 2 MiB for AI and data routes. Vercel parses request bodies itself; the function checks their declared and actual sizes before application work.
- The browser sends PostgREST table/RPC requests through `/api/data`. The gateway pins the Supabase host, validates paths, forwards the user's bearer and the public API key, preserves filters, paging/count headers and writes, and injects a server-only gateway header. It never uses the service-role bearer for a user's data request. SQL grants and RLS still apply.
- Gateway reads have a 30-second deadline and a 4 MiB response cap; client disconnects cancel upstream reads. Large exports should continue using paging. The proxy adds a server hop. Reusing a full five-credit reservation reduces internal ingress limiter RPCs by 80%; ten data reads now need two reservations while still executing all ten reads. Sparse traffic or fresh runtimes may leave credits unused and see a smaller reduction. This does not reduce the application's data queries or change their authorization.
- The permit cache tracks at most 10,000 subjects per runtime, coalesces simultaneous refills and rejects invalid/expired grants. A reservation has its own three-second timeout so a disconnected waiter cannot cancel credits needed by another request. Concurrent runtimes still share the 600/minute counter; neither anonymous nor authenticated database roles can reserve credits directly.
- Idle `api_ingress_` counters expire after ten minutes. A minute cron job removes up to 10,000 expired entries per run using a partial index, preserving existing per-user/endpoint limits. Monitor its backlog and `cron.job_run_details` under sustained IP churn.

IP headers are trusted only on Vercel, which overwrites `X-Forwarded-For`; other deployments use the socket address. A reverse proxy in front of Express needs a separately reviewed trusted-proxy configuration. Shared office IPs share limits, so validate normal traffic before tuning these defaults.

## Database staging and activation

Pending migration: `20261003205350_protect_data_api_gateway.sql`. Applied migration history and the production immutability boundary are unchanged. The derived migration manifests include the pending file.

The migration installs `public.check_wasla_data_gateway` as the PostgREST pre-request hook. It refuses to overwrite a different existing hook. The hook is initially inactive. The first gateway request registers a hash of a key derived from the server's existing service-role secret; registration alone does **not** activate enforcement. Preview deployments therefore cannot close the current production frontend's direct access. The key/hash never enter the frontend or response headers.

Rollout order:

1. Apply the migration using the repository's supported production deployment workflow in [DATABASE_CHANGE_POLICY.md](../DATABASE_CHANGE_POLICY.md): `db:prepush`, required evidence/acknowledgements, then `db:deploy:production`. Do not use an unwrapped database push. The reservation RPC must exist before deploying the new server; otherwise ingress fails closed with 503.
2. Deploy server functions and frontend together with the existing Supabase public and service-role environment values. Check login, anonymous public settings, search, payroll, paged exports, imports and cron routes. Check 429/503 behavior only in an isolated test environment.
3. Reload older browser tabs and inventory external integrations that call PostgREST directly. They need the gateway before activation. Use the same server secret across deployments sharing this database. Rotation requires a reviewed operator migration; warm runtimes cannot overwrite another key automatically.
4. After the production checks, an authorized operator enables enforcement through a service-role call to `set_wasla_data_gateway_enabled({ p_enabled: true })`. The database hook then denies direct anon/user PostgREST requests without the server key; verified service-role jobs remain available.

For rollback, disable enforcement first with the service-role RPC and `{ p_enabled: false }`, then restore the previous app deployment. Do not roll back the frontend while enforcement remains enabled.

## Coverage and limits

Auth, Storage, Realtime and Edge Functions retain their existing direct transport and controls. PostgREST's pre-request hook does not cover these products. This does not claim complete DDoS protection or a verified production capacity. Distributed attacks, function invocation costs and flood traffic require platform/edge protection; project-specific Vercel Firewall rules have not been inspected or changed. Untrusted JWTs can reach only the bounded ingress check before Supabase verifies them. No production attack/load test was run.

Official references: [Supabase pre-request checks and product scope](https://supabase.com/docs/guides/api/securing-your-api), [Vercel request headers](https://vercel.com/docs/headers/request-headers), [IPv6 limiter helper](https://express-rate-limit.mintlify.app/reference/helpers), [Vercel DDoS mitigation](https://vercel.com/docs/vercel-firewall/ddos-mitigation).

## Validation

- Server: 658 tests passed, including early rejection, burst recovery, timeout, disconnect, bounded state/concurrency, IPv6 subnet limits, gateway methods/headers, blocked targets, oversized responses and safe reuse of reserved permits.
- Frontend: full run passed all 3,508 tests across 363 files. No tests were disabled.
- Frontend typecheck, strict lint, build and bundle budget passed.
- Migration tests/audit and disposable baseline replay include the pending migration. All 21 pgTAP files pass, including real RLS isolation, service-role-only administration, staged activation/rollback, counter retention, reservation accounting and a read-only gateway check; catalog parity passes. Reservation tests also verify the quota is shared with older one-at-a-time callers.
