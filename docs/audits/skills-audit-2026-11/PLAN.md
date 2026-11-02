# Wasla Skills-Audit Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Status: draft awaiting the user's approval.** Written by an audit-only side session; nothing here has been executed. Questions only the user can answer are listed under "Open decisions" at the end, and the tasks that depend on them say so.

**Goal:** Close the verified findings of the 2026-11 skills audit (REPORT.md) in small, independently reviewable changes, highest user/security risk first.

**Architecture:** Risk-first ordering (approach A in REPORT.md §6): accessibility and security fixes that touch shared primitives first, then dependency-direction and cycle fixes, then dead-code and duplication cleanup. The Telegram server decomposition is a separate track with its own spec, because it is a multi-PR refactor, not a task.

**Tech Stack:** React + TypeScript + Vite, Tailwind CSS v4, React Aria Components, React Query, Supabase, Node (Express + Vercel functions), Vitest, Playwright, node:test.

**Spec:** [`docs/audits/skills-audit-2026-11/REPORT.md`](REPORT.md) and the raw evidence in [`raw/`](raw/).

## Global Constraints

- Never run `npm audit fix --force`: it downgrades exceljs and breaks the Excel features.
- Never bulk-edit `.tsx` with PowerShell `-replace`: it corrupts the Arabic literals. Use the Edit tool or a Node script that reads and writes UTF-8.
- Colours and fonts are governed by `DESIGN.md` plus the contract tests (`contrastContract.test.ts`, `typographyContract.test.ts`, `interNumerals.test.ts`). No raw Tailwind palette classes. Fonts: Noto Sans Arabic for text, Noto Kufi Arabic for display only.
- UI primitives are React Aria via `frontend/shared/components/ui` (HeroUI is gone; do not reintroduce it).
- Migrations already applied to production are immutable (`supabase/migration-policy.json`).
- Every task ends green on: `npm run test:server`, `npm run typecheck -w frontend`, `npm run lint -w frontend`, `npx vitest run` (in `frontend/`) and `npm run audit:ui`.
- Treat knip and fallow output as candidates. Run `npx --yes fallow dead-code --trace <file>:<export>` before deleting anything.

## Review Focus

1. **Keyboard focus in dark mode.** The new focus ring must clear 3:1 against the dark surfaces too (WCAG 1.4.11). Task 1's spec runs in both themes.
2. **Inputs with a caller override.** 6 call sites pass `focus-within:ring-0` / `focus-within:border-*` to fields. After Task 2 they must still suppress or override the ring. Task 2 greps and migrates them.
3. **Month bounds at year edges.** `getMonthBounds('2028-02')` → `to: '2028-02-29'`, `'2026-12'` → `'2026-12-31'`, malformed `'2026-1'` → throws. Pinned in Task 9.
4. **CSP after narrowing.** Production must still load the Supabase client, Sentry and GA. Task 3 asserts each required origin stays allowed while `*.vercel.app` goes.
5. **Re-export compatibility.** Moving symbols (Tasks 5, 6, 7) must keep the old import paths working until every caller migrates, including `vi.mock` paths in tests.

---

## Phase 1 — Accessibility and security (P1)

### Task 1: Visible focus ring on shared button-like controls

**Files:**
- Modify: `frontend/shared/components/ui/button.tsx`, `checkbox.tsx`, `radio-group.tsx`, `switch.tsx` (the `outline-none … focus-visible:outline-2` class strings)
- Create: `frontend/e2e/focus-visible.spec.ts` (add to the `public` project's `testMatch` in `frontend/playwright.config.ts`)

**Interfaces:**
- Produces: the rule "button-like primitives use `outline-hidden`, never `outline-none`", which Task 4's ui-audit rule enforces.

- [ ] **Step 1: Write the failing test.** `test('login controls show a focus outline when tabbed', …)`: for both `theme` = light and dark (set `localStorage.theme` in an init script), open `/login`, press Tab twice, and assert `getComputedStyle(document.activeElement).outlineStyle !== 'none'` and `outlineWidth === '2px'`.
- [ ] **Step 2: Run** `npx playwright test --project=public focus-visible` in `frontend/` → expect FAIL (outlineStyle `none`).
- [ ] **Step 3: Implement.** In each of the four files, replace `outline-none` with `outline-hidden` (Tailwind v4: keeps `--tw-outline-style` intact, so `focus-visible:outline-2` renders solid).
- [ ] **Step 4: Run** the spec → PASS. Then the full Global Constraints suite.
- [ ] **Step 5: Commit** `fix(ui): restore visible keyboard focus on shared buttons and toggles`.

### Task 2: Focus ring on React Aria text fields

**Files:**
- Modify: `frontend/shared/components/ui/field-chrome.ts:25-35` (NATIVE_FIELD) and the 6 callers found by `grep -rn "focus-within:ring-0\|focus-within:border" frontend/modules frontend/shared --include=*.tsx`
- Test: `frontend/e2e/focus-visible.spec.ts`

- [ ] **Step 1: Failing test.** `test('text fields show a focus ring', …)`: focus `input[name=email]` with the keyboard and assert `getComputedStyle(el).boxShadow` contains a non-transparent colour and `borderColor` is not `rgb(123, 137, 163)` (the resting `--ds-field-border`).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Replace `focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary` with `data-[focused]:` equivalents. React Aria sets `data-focused` on `<Input>`; the custom `focus-within` variant needs `data-focus-within`, which Input never sets. Migrate the 6 caller overrides to `data-[focused]:ring-0` etc. Update the comment at `field-chrome.ts:27`.
- [ ] **Step 4: Run** the spec and `npm run audit:ui` → PASS; the `focus-outline-removed` warnings for `field-chrome.ts:30,54` disappear.
- [ ] **Step 5: Commit** `fix(ui): focus ring on React Aria text fields`.

### Task 3: Narrow the production CSP

**Depends on:** open decision D1 (exact production/preview domains).

**Files:**
- Modify: `vercel.json` (the `Content-Security-Policy` header)
- Test: `server/lib/api-tests/vercelRouting.test.js` (already reads vercel.json)

- [ ] **Step 1: Failing test.** `test('CSP does not allow scripts from any vercel.app subdomain', …)`: parse `script-src` and assert it has no `https://*.vercel.app` and no `https://*.supabase.co`, while `'self'`, `https://*.sentry-cdn.com` and `https://www.googletagmanager.com` stay.
- [ ] **Step 2: Run** `node --test server/lib/api-tests/vercelRouting.test.js` → FAIL.
- [ ] **Step 3: Implement.** Remove the two wildcards from `script-src` (anyone can host a script on `*.vercel.app`). In `connect-src`, replace `*.supabase.co` with the project's own host (`https://<ref>.supabase.co`, `wss://<ref>.supabase.co`) and replace `*.vercel.app` with the explicit preview domain from D1.
- [ ] **Step 4: Run** → PASS. Do one manual preview-deploy smoke: sign in, open the dashboard, and check the console has no CSP violations.
- [ ] **Step 5: Commit** `security(csp): drop wildcard script origins`.

### Task 4: Login placeholders use the placeholder ink, plus a guard rule

**Files:**
- Modify: `frontend/modules/auth/pages/LoginPage.tsx:66,111` (remove `placeholder:text-foreground`)
- Modify: `scripts/ui-audit/rules.mjs` (new rule `placeholder-ink-override`: flags `placeholder:text-foreground` and `placeholder:text-[#…]`, and `outline-none` beside `focus-visible:outline-` in one class string)
- Test: `scripts/ui-audit/ui-audit.test.mjs`

- [ ] **Step 1: Failing tests.** `placeholder-ink-override flags placeholder:text-foreground` and `focus-outline-v4 flags outline-none with focus-visible:outline-2`, each on a one-line fixture string.
- [ ] **Step 2: Run** `npm run test:ui-audit` → FAIL.
- [ ] **Step 3: Implement** both rules (severity `error`) and fix LoginPage.
- [ ] **Step 4: Run** `npm run test:ui-audit` and `npm run audit:ui` → PASS with 0 errors.
- [ ] **Step 5: Commit** `fix(login): placeholder ink; ui-audit guards for v4 focus and placeholder overrides`.

## Phase 2 — Structure: cycles and dependency direction (P2)

### Task 5: Break the static Telegram cycle (fuel import ↔ webhook)

**Files:**
- Modify: `server/lib/telegramFuelImport.js:3`: import `TelegramWebhookError` and `callTelegramBot` from `./telegram/core/client.js`
- Move: `sendTelegramMessage(botToken, chatId, text, options)` from `server/lib/telegramWebhook.js:252` to `server/lib/telegram/core/client.js`. Keep `export { sendTelegramMessage } from './telegram/core/client.js'` in telegramWebhook.js.
- Test: `server/lib/telegramFuelImport.test.js`, `server/lib/telegramWebhook.test.js` (existing)

- [ ] **Step 1:** Run `npx --yes fallow architecture --format json --quiet` and record the cycle `telegramFuelImport.js ↔ telegramWebhook.js`.
- [ ] **Step 2:** Move the function and update the import. Behaviour is unchanged.
- [ ] **Step 3:** `npm run test:server` → 733+ pass. `fallow architecture` shows no cycle containing `telegramFuelImport.js`.
- [ ] **Step 4: Commit** `refactor(telegram): move sendTelegramMessage to core client`.

### Task 6: Break the permissions cycle (hook ↔ lib)

**Files:**
- Create: `frontend/shared/constants/permissionDefaults.ts`, exporting `DEFAULT_PERMISSIONS`, `type AppRole`, `type PagePermission` (moved from `frontend/shared/hooks/usePermissions.ts`)
- Modify: `frontend/shared/lib/effectivePermissions.ts:9` (import from the new file); `usePermissions.ts` re-exports the three for existing callers.

- [ ] **Step 1:** Move the definitions. Keep `export { DEFAULT_PERMISSIONS, type AppRole, type PagePermission } from '@shared/constants/permissionDefaults'` in usePermissions.ts.
- [ ] **Step 2:** Run `npx vitest run shared/hooks shared/lib` plus typecheck → PASS. `fallow architecture` shows no `usePermissions ↔ effectivePermissions` cycle.
- [ ] **Step 3: Commit** `refactor(permissions): move defaults out of the hook to break a cycle`.

### Task 7: Services stop importing from modules

**Files:**
- Move types: `frontend/modules/leaves/types/leave.types.ts` (the parts `leaveService.ts:14` uses), `modules/orders/types` (`App`, `Employee`, `EmployeeAppAssignmentRow`), `modules/salaries/types/salary.types.ts` (`SalaryDraftPatch`), `modules/finance/types/treasury.ts` (the 4 Treasury types) → `frontend/services/types/{leave,orders,salaryDraft,treasury}.ts`. The module files re-export them.
- Modify: `frontend/eslint.config.js`: `no-restricted-imports` for `services/**` with pattern `@modules/*`.

- [ ] **Step 1:** Add the lint rule first. `npm run lint -w frontend` → FAIL on exactly the 4 files.
- [ ] **Step 2:** Move the types and add re-exports.
- [ ] **Step 3:** Lint, typecheck and vitest → PASS.
- [ ] **Step 4: Commit** `refactor(services): own their row types; forbid services→modules imports`.

### Task 8: One seam for payroll cache invalidation

**Files:**
- Create: `frontend/shared/lib/queryKeys/payroll.ts`, exporting `invalidatePayrollQueries(queryClient: QueryClient, monthYear?: string): Promise<void>`, which wraps the `salaryQueryKeys` calls those callers make today
- Modify: `frontend/modules/advances/components/ResidencyFinesPanel.tsx:19`, `orders/components/ShiftsTabWrapper.tsx:14`, `orders/hooks/useSpreadsheetGrid.ts:22`, `settings/pages/SalarySchemesPage.tsx:18`
- Move: `isAdministrativeJobTitle` from `modules/salaries/lib/salaryUtils.ts` to `frontend/shared/lib/employeeVisibility.ts` (next to `isInventoryJobTitle`), with a re-export left in salaryUtils; update `fuel/types/fuel.types.ts:2` and `fuel/hooks/useFuelPage.ts:14`.
- Test: `frontend/shared/lib/queryKeys/payroll.test.ts`

- [ ] **Step 1: Failing test.** `invalidatePayrollQueries invalidates every salary key for the month`: spy on `queryClient.invalidateQueries` and assert it was called with each key the four callers invalidate today (copy the exact keys from those call sites).
- [ ] **Step 2: Implement**, migrate the 4 callers, move `isAdministrativeJobTitle`.
- [ ] **Step 3:** vitest, typecheck → PASS. `grep -rn "@modules/salaries/lib/queryKeys" frontend/modules --include=*.ts* | grep -v "modules/salaries"` returns 0 lines.
- [ ] **Step 4: Commit** `refactor(payroll): single invalidation seam for other modules`.

## Phase 3 — Duplication and dead code (P2/P3)

### Task 9: Shared month bounds helper

**Files:**
- Create: `frontend/shared/lib/monthBounds.ts`, exporting `getMonthBounds(monthYear: string): { from: string; to: string }` (promoted from the private copy at `frontend/services/financeService.ts:54`; it throws `RangeError` when `monthYear` fails `/^\d{4}-(0[1-9]|1[0-2])$/`)
- Modify: `financeService.ts:54`, `bulkDeleteService.ts:9,29,50`, `orderService.ts:79,113,167,185,347`, `shiftService.ts:113`
- Test: `frontend/shared/lib/monthBounds.test.ts`

- [ ] **Step 1: Failing tests.** `'2028-02'` → `{from:'2028-02-01', to:'2028-02-29'}`. `'2026-02'` → `to:'2026-02-28'`. `'2026-12'` → `to:'2026-12-31'`. `'2026-1'` and `'2026-13'` throw `RangeError`.
- [ ] **Step 2: Implement** and replace the 9 inline copies. Re-read each call site; `orderService.ts:79` may be a different normaliser; leave it if so.
- [ ] **Step 3:** vitest → PASS. `npx --yes fallow dupes --format json --quiet` no longer lists the bulkDelete/orderService/shiftService group.
- [ ] **Step 4: Commit** `refactor(services): share month bounds; validate month format`.

### Task 10: Dead-code batch (verified)

**Files** (trace each with `fallow dead-code --trace` first; skip any with a live consumer):
- Delete: `frontend/modules/maintenance/lib/maintenanceStoredLabels.ts`
- Delete: the `orderService.getAll` method (`frontend/services/orderService.ts:~158-164`, no callers) and `resetTimer` (`frontend/shared/lib/session/sessionManager.ts:106`)
- Delete from `frontend/app/styles/components.css`: `.glass-card` (556), `.ambient-glow-orb` (583), `.card-lift` (677), `.bg-noise`, `.metric-card`, `.ds-btn*`, `.ds-card`, `.micro-glass-header`, `.chart-card*`, `.icon-box*`, `.tailcard`, `.stats-grid`, `.cards-grid`. Keep `no-print`/`print-*`, which print templates use as strings.
- Modify: root `package.json`: remove `postcss`, `tailwind-merge`, `tailwindcss` from root devDependencies only if `npm ls` shows the frontend workspace still resolves its own copies, plus the override fallow lists as unused.
- Modify: `.graphifyignore`: add `.agents/`, `.design/`, `supabase/migrations/`, `graphify-out/`.

- [ ] **Step 1:** Trace each item and record the evidence in the commit body.
- [ ] **Step 2:** Delete. Run `npm run build` (bundle audit included) plus the full suite → PASS.
- [ ] **Step 3:** `fallow dead-code` unused_files and unused CSS counts drop by the deleted amount.
- [ ] **Step 4: Commit** `chore: remove verified dead code and legacy CSS`.

### Task 11: Dependency declarations and orphan tests

**Files:**
- Modify: root `package.json`: add `express-rate-limit` (same range as `server/package.json:16`) to `dependencies`, because `api/_requestGuard.js:3` requires it
- Modify: `server/package.json`: add `@tanstack/query-core` to devDependencies (used by `server/lib/api-tests/dataApiRetryBudget.test.js:4`), or drop that import
- Modify: root `package.json` scripts: add `"test:db-scripts": "node --test scripts/database/acl-remediation.test.mjs scripts/database/create-schema-only-evidence.test.mjs scripts/database/prepush-pending-attribution.test.mjs scripts/database/schema-only-recovery.test.mjs scripts/database/validate-backup-restore.test.mjs"`, and call it from `scripts/ci-local.mjs`

- [ ] **Step 1:** `npm run test:db-scripts`. If any test fails, record it as a finding; do not "fix" by skipping.
- [ ] **Step 2:** `npm install` (no `audit fix`). fallow `unlisted_dependencies` no longer lists express-rate-limit or @tanstack/query-core.
- [ ] **Step 3: Commit** `chore(deps): declare what api/ and server tests import; run orphan db-script tests`.

### Task 12: `audit:ui` back to zero, and design tokens for repeated arbitrary values

**Files:**
- Modify: `frontend/shared/components/SummaryMetricCard.tsx:44` (`animate-pulse` → shared `<Skeleton>`)
- Modify: `frontend/modules/settings/pages/SettingsHubPage.tsx:118,130`, `frontend/shared/components/ui/sheet.tsx:48-49` (logical properties)
- Modify: `frontend/shared/components/ui/switch.tsx:78` (thumb moves with `translate-x` and an RTL-aware sign in place of `margin-inline-start`)
- Modify: `frontend/tailwind.config.js`: colours `field: { DEFAULT: 'var(--ds-field-border)', bg: 'var(--ds-field-bg)' }`; then replace the 18 `border-[var(--ds-field-border)]` uses with `border-field` and the 16 `bg-[var(--ds-field-bg)]` uses with `bg-field-bg` (Edit tool or a UTF-8 Node script; never PowerShell `-replace`)

- [ ] **Step 1:** `npm run audit:ui` → note 1 error / 22 warnings as the baseline (Tasks 1–2 already remove most focus warnings).
- [ ] **Step 2:** Fix each item. Run the contract tests: `npx vitest run app/styles`.
- [ ] **Step 3:** `npm run audit:ui` → 0 errors / 0 warnings. `npm run test:ui-review` (when credentials exist) shows no new findings.
- [ ] **Step 4: Commit** `style: clear audit:ui findings; name the field tokens`.

## Phase 4 — Separate tracks (each needs its own brainstorm → spec → plan)

### Track T: Telegram server decomposition
Scope: `server/lib/telegramRiderSelfService.js` (2047 lines), `telegramWebhook.js` (`processTelegramUpdate` cyc 111 / cog 159 at :497), `domains/telegram.js` (1657 lines, `executeTelegramAction` cyc 38 at :1470), plus the 12 dynamic `await import()` cycles. Target shape: `server/lib/telegram/rider/*` with the old files as re-exporting barrels (the plan already in CODE_HEALTH.md). Done when `fallow architecture` reports 0 cycles, no file is over 800 lines, `processTelegramUpdate` is a dispatcher under cyc 15, and the `telegramRiderInternals`/`telegramFuelImportInternals` test-only exports are gone. Gate: `npm run test:server` green before and after every step.

### Track U: Inner-page browser coverage
**Depends on D2.** Run `npm run test:ui-review` against a non-production Supabase project with a test account, at the 3 viewports, in AR/EN and light/dark, and fold the results into a follow-up audit.

### Track P: Performance follow-ups (webperf Quick mode, potential impact)
- **P-1 Orders grid memo:** in `frontend/modules/orders/hooks/useSpreadsheetGrid.ts:156-159`, wrap `visibleApps` and `dayArr` in `useMemo`, and wrap `toggleExpand` (:225) in `useCallback`. Acceptance: a React Profiler test or a render-count spy shows `OrdersGridTable` does not re-render when an unrelated popover opens.
- **P-2 Orders grid rows:** split out a memoized `OrdersGridRow` from `OrdersGridTable.tsx:182-296`, precompute the weekday flags once per month, then virtualize with `@tanstack/react-virtual` (already used by SalaryTable). Acceptance: with 300 riders mounted, fewer than 60 row elements are in the DOM.
- **P-3 Asset caching:** in `vercel.json`, change `/assets/(.*)` to `public, max-age=31536000, immutable` and HTML to `no-cache`. Do this only after `server/lib/api-tests/vercelRouting.test.js` proves `/assets/*` never falls back to `index.html` (the risk noted in PERFORMANCE_IMPROVEMENTS.md).
- **P-4 Fonts:** move the Google Fonts `@import` (`frontend/app/styles/index.css:12`) to a `<link rel="stylesheet">` in `frontend/index.html` (or self-host the woff2 files plus a preload), and drop weight 300 (0 uses). Keep `typographyContract.test.ts` green.
- **P-5 Attendance grid:** memoize the rows in `MonthlyRecord.tsx:432-470` and apply `useDeferredValue(searchQuery)`.
- **P-6 Truncated lists:** page `frontend/services/violationService.ts:116` with `.range()` through the existing `fetchAllPages`. Replace `select('*')` with explicit columns on the list paths (29 sites; start with `employeeService.ts:340`).
- **P-7 Bundle headroom:** run an `ANALYZE=true` build and pick one cut big enough to get the total back under 1655 KB, then lower `totalJavaScriptGzipBytes` in `scripts/check-frontend-bundle.mjs`.

## Open decisions (only the user can answer)

- **D1** Which exact domains must the CSP allow for preview deployments (`<project>-*.vercel.app`?), and what is the Supabase project ref? This blocks Task 3.
- **D2** Is there (or can there be) a non-production Supabase project with a test account for browser review of the inner pages? This blocks Track U.
- **D3** The sticky-column shadow in `OrdersGridTable.tsx:141,203,307`: an exemption in DESIGN.md (scroll affordance), or replace it with a hairline border?
- **D4** Historical scripts `scripts/database/fix_*.js`, `generate_rls*.js`, `scripts/profile-login.mjs`: keep (CODE_HEALTH's stance) or move them to an `archive/` folder?
- **D5** Should "Remember me" stay checked by default on the login page?
- **D6** Run `$impeccable init` to create PRODUCT.md (it needs the user's product answers)?
