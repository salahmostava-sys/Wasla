# 05 — Code quality, performance and security (light pass)

Date: 2026-11-02 · Audit only.

## Skills run
| Skill | Status |
|---|---|
| `clean-code-guard` (review mode) | Ran on the hotspots: `telegramWebhook.js`, `performanceService.ts`, `salaryDomain.ts`, `bulkDeleteService.ts`/`orderService.ts` |
| `agent-skills:code-review-and-quality` | Five-axis review of the same hotspots plus the baseline checks below |
| `agent-skills:review` | **Not run separately.** It is the command wrapper for the same skill (code-review-and-quality), and the audit has no diff to review |
| `agent-skills:webperf` | Ran in **Quick** mode through the `web-performance-auditor` agent (no Lighthouse/CrUX available). The result is in §Performance |
| `agent-skills:security-and-hardening` | Light pass: secrets, headers, webhook, CORS, `npm audit` (read only) |
| `security-review` | **Not run.** It reviews the current branch's diff, and the audit branch has no code changes. The deep audits sit outside the repo |

## Baseline checks (verification)
| Command | Result |
|---|---|
| `npm run test:server` | **733/733 pass** (16.5s) |
| `npm run typecheck -w frontend` | EXIT 0 |
| `npm run lint -w frontend` | EXIT 0 |
| `npx vitest run` (frontend) | **3954/3954 pass, 422 files** (272s), with heavy stderr noise (see below) |
| `npm audit --omit=dev` | 8 moderate, 0 high/critical. All through `exceljs → archiver → archiver-utils/zip-stream/readdir-glob → glob/minimatch` (ReDoS in minimatch). **Do not run `audit fix --force`** (it downgrades exceljs). Reachability: exceljs runs in the browser for Excel export/import and does not take globs from input, so the practical risk is low |

## clean-code-guard + code-review findings (ordered by severity)

### Required (structural)
1. **`processTelegramUpdate` is a god function.** `server/lib/telegramWebhook.js:497` is 419 lines, cyclomatic 111, cognitive 159,
   with 44 `if/else if` at the top level. Breaks imperative 13 (≤10) and imperative 2. Remedy: replace the chain of conditionals
   with an explicit dispatcher (`callback_query` / admin commands / rider menu / documents), each handler in its own file under
   `server/lib/telegram/rider/`. Part of Track T in the plan.
2. **Knowledge duplicated 9 times: month bounds.** The same 4 lines that compute `from`/`to` for a month appear in
   `bulkDeleteService.ts:9,29,50`, `orderService.ts:113?,167,185,347`, `shiftService.ts:113`, while a ready
   `getMonthBounds` sits private in `financeService.ts:54`. Imperative 11 (DRY of knowledge). The input `monthYear` is never
   checked anywhere: `'2026-1'` produces the invalid date `2026-1-01`, which goes straight into a **delete** query
   (`bulkDeleteService.deleteEmployeeMonth`). It most likely fails in Postgres rather than deleting the wrong rows, but the validation belongs at the boundary.
3. **A silent fallback that hides an unclear contract.** `frontend/services/performanceService.ts:228` (`mapRpcToDashboardResponse`,
   cyc 77) takes `raw: any` and reads every field in two spellings (`employeeId ?? employee_id`). If the shape
   changes, it returns `buildEmptyDashboardResponse()` with no error: the dashboard shows zeros where it should fail.
   Imperatives 15 and 16 (this is a trust boundary, so a schema belongs here). Remedy: a zod schema for the RPC response in one casing,
   with a logged error on mismatch. There are 7 `eslint-disable … no-explicit-any` in `frontend/services`.
4. **`buildEmployeeSalaryRow`** (`salaries/lib/salaryDomain.ts:482`, cyc 49, 179 lines) and **`SalaryRowCells`**
   (`salaries/components/SalaryRowCells.tsx:66`, cyc 55, cog 67): business logic plus rendering decisions in one function.
   The file is 1108 lines (code-review: "around 1000 total lines is an inspection signal").

### Optional / Consider
- `orderService.getAll` (`frontend/services/orderService.ts:~158-164`): `.limit(1000)` with no pagination and **no caller**,
  so it is dead code. `violationService.ts:116` has the same `.limit(1000)` and is live: verify that the data cannot exceed 1000 rows.
- Internal helpers exported for tests: `telegramRiderInternals`, `telegramFuelImportInternals` (testing past the interface).
- The 5 `catch {}` blocks are all justified (`localStorage`, `BroadcastChannel`, iframe), with no error swallowing ✔
- **Test noise:** the frontend Vitest run printed 327 stderr blocks, including 543 `act(...)` warnings
  (`AuthProvider` ×16, `LeaveTicketFields`, `LeaveRequestDialog`, ...). They do not fail the run, but they hide real warnings.

## Security (light)
| Check | Result |
|---|---|
| Secrets in tracked files | None. The only token-shaped strings are clearly fake tokens in `*.test.js`. `.env.local` is git-ignored ✔ |
| Security headers | `vercel.json`: CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy ✔ |
| **CSP** | **Medium:** `script-src` allows `https://*.vercel.app` and `https://*.supabase.co`. Anyone can publish a script on a `*.vercel.app` subdomain, which weakens the CSP's protection against XSS. The same goes for `connect-src`. `style-src 'unsafe-inline'` is a known compromise with Tailwind/React Aria |
| Telegram webhook | `X-Telegram-Bot-Api-Secret-Token` is compared with `timingSafeEqual` after a byte-length check (`server/lib/telegramWebhook.js:154-162`) ✔. The secret is derived from the bot token plus the service-role key (`:146`) |
| CORS | One shared policy in `api/_originPolicy.js` (from CODE_HEALTH) ✔ |
| XSS | `dangerouslySetInnerHTML` = 0. The print templates (`buildSalarySlipHTML.ts:79`, `documentBranding.ts:82`) use `escapeHtml` on the logo URL ✔ |
| Client-side deletes | `bulkDeleteService` deletes `daily_orders` straight from the browser, so it relies entirely on RLS. CODE_HEALTH says there is **no pgTAP test for the `daily_orders` policies** yet: an open risk |
| Dependencies | 8 moderate (above). `express-rate-limit` is used in `api/` without being declared in the root package |
| Session | The Supabase tokens live in `sessionStorage` (the SPA default). FYI: any XSS can read them, which is why the CSP item matters |

## Performance (webperf, Quick mode: potential impact, nothing measured)
Scorecard: LCP/INP/CLS/Lighthouse were **not measured** (no artifacts). Budgets: initial 600KB, largest chunk 270KB, total 1665KB gz (~6KB headroom).
I verified the High findings in the code myself.

| Severity | Finding | Location |
|---|---|---|
| High | The orders-grid memo is defeated: `visibleApps` and `dayArr` are new arrays every render and `toggleExpand` has no `useCallback`, so `React.memo(OrdersGridTable)` never helps | `frontend/modules/orders/hooks/useSpreadsheetGrid.ts:156-159,225` |
| High | Every rider × 31 cells rendered with no virtualization; each cell does `new Date()` and a filter | `frontend/modules/orders/components/OrdersGridTable.tsx:182-296` |
| High | Hashed assets carry `max-age=0, must-revalidate`, and HTML carries `no-store` (which blocks bfcache) | `vercel.json` (`/assets/(.*)`, `/((?!api/\|assets/).*)`) |
| Medium | Fonts come through `@import` from Google inside the CSS (a 4-hop chain); weight 300 is requested and used nowhere (0 uses) | `frontend/app/styles/index.css:12` |
| Medium | The attendance grid has no row memoization or virtualization | `frontend/modules/attendance/components/MonthlyRecord.tsx:432-470` |
| Medium | `.limit(1000)` with no paging, so it truncates silently | `frontend/services/violationService.ts:116` |
| Medium | `select('*')` in 29 places (over-fetching and PII) | e.g. `employeeService.ts:340`, `salaryService.ts:584` |
| Low | Every edit re-renders the visible salary rows | `frontend/modules/salaries/components/SalaryTable.tsx:476-486` |
| Low | The Sentry Replay bundle loads in every session | `frontend/app/main.tsx:52` |

Positives: every route is lazy, exceljs/jspdf/jszip load dynamically, vendor chunks are explicit, the React Query defaults are sensible,
the salary table is virtualized, and large reads page through `fetchAllPages`.
