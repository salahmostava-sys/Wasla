# Soft-surface redesign + rider profile layout — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Softer corners, a light card shadow and tinted summary tiles app-wide (Wasla blue kept), plus the competitor-style rider profile layout built on existing data.

**Architecture:** Token-first. Radius/shadow/tile tokens in `frontend/app/styles/index.css` and the central recipes in `components.css`, `Card`, `SummaryMetricCard` carry the look to every page; contract tests pin the new rules; then the rider profile is restructured and hand-rolled KPI cards move to `SummaryMetricCard`.

**Tech Stack:** React 18 + TypeScript, Tailwind (tokens via CSS variables), Vitest + Testing Library, postcss-based style contract tests, Supabase JS.

**Spec:** `docs/superpowers/specs/2026-12-08-soft-surface-redesign-design.md`

## Global Constraints

- Radius: `--radius-sm` 8px, `--radius-md` 12px, `--radius-lg` 16px, `--radius-xl` 20px, `--radius-2xl` 24px.
- `--shadow-card` light `0 1px 2px rgba(14,24,48,.04), 0 8px 24px rgba(14,24,48,.05)`, dark `none`.
- `--shadow-card-hover` light `0 2px 4px rgba(14,24,48,.05), 0 14px 32px rgba(14,24,48,.08)`, dark `0 0 0 1px var(--ds-border-strong)`.
- Shadows navy-tinted, never black; no transform/scale on hover; animate only `transform`/`opacity`, never `transition-all`.
- Primary, semantic colours, sidebar rail and fonts (Noto Sans Arabic / Noto Kufi Arabic) unchanged.
- Every text-on-tile pair ≥ 4.5:1 in light and dark.
- New UI copy goes through `t()` keys with both `ar` and `en` entries in `frontend/app/i18n/index.ts`; no new Arabic literals in components.
- No new tables/migrations. No "coming soon" tabs.
- Never run PowerShell `-replace` over `.tsx` (UTF-8 mojibake); edit with the Edit tool.
- Run tests from `frontend/`: `npx vitest run <path>`.

## Review Focus

1. Employee with no phone or a malformed one → WhatsApp and Call actions are absent, never a broken `wa.me/` link (Task 4 test).
2. A non-admin whose RLS forbids `audit_log` reads → "latest activity" card shows its empty state, no error toast, rest of the profile loads (Task 4 test).
3. Dark mode tiles → labels and figures stay readable (Task 1 contrast test covers dark tokens).
4. Employee with no salaries and no advances → account statement still prints with an explicit empty line, and names containing `<`/`&` are escaped (Task 5 test).
5. English / LTR mode → profile header actions and the 2/3 + 1/3 grid mirror correctly; checked in Task 8 browser pass.

---

### Task 1: Radius, shadow and tile tokens + contracts

**Files:**
- Modify: `frontend/app/styles/index.css` (`:root` radius block ~L175, shadow block ~L182; `.dark` shadow block ~L258)
- Modify: `frontend/tailwind.config.js:183-190` (`boxShadow`)
- Modify: `frontend/app/styles/contrastContract.test.ts`
- Create: `frontend/app/styles/surfaceTokensContract.test.ts`

**Interfaces:**
- Produces: CSS vars `--shadow-card`, `--shadow-card-hover`, `--ds-tile-primary|success|warning|destructive|info|neutral` (hex) in `:root` and `.dark`; Tailwind `shadow-card` → `var(--shadow-card)`, `shadow-card-hover` → `var(--shadow-card-hover)`.

- [ ] **Step 1: Write failing tests**
  - `surfaceTokensContract.test.ts`: `it('sets the soft radius scale')` asserts `:root` `--radius-md: 0.75rem`, `--radius-lg: 1rem`, `--radius-xl: 1.25rem`, `--radius-2xl: 1.5rem`; `it('defines card shadows navy-tinted')` asserts `--shadow-card` and `--shadow-card-hover` exist in `:root`, contain `rgba(14, 24, 48` or `rgba(14,24,48`, never `rgba(0, 0, 0`; `.dark --shadow-card` is `none`; `it('maps tailwind card shadows to tokens')` asserts the config text contains `'card': 'var(--shadow-card)'`.
  - `contrastContract.test.ts`: `it.each(tones × themes)('keeps text readable on the %s tile')` — for each tone, `--foreground` (HSL) and `--muted-foreground` (HSL) on `--ds-tile-<tone>` (hex) ≥ 4.5 in both `:root` and `.dark`.
- [ ] **Step 2: Run** `npx vitest run app/styles/surfaceTokensContract.test.ts app/styles/contrastContract.test.ts` → FAIL (tokens missing).
- [ ] **Step 3: Implement tokens.** Starting tile values — light: primary `#eaf0fd`, success `#e5f5eb`, warning `#fdf1df`, destructive `#fdeaea`, info `#e3f2fa`, neutral `#eef1f6`; dark: primary `#1b2742`, success `#16302a`, warning `#33281a`, destructive `#3a1d20`, info `#14303f`, neutral `#1f2633`. Adjust until the contrast test passes. Update the radius comments.
- [ ] **Step 4: Run** the two tests + `npx vitest run app/styles` → PASS.
- [ ] **Step 5: Commit** `feat(design): soft radius scale, card shadow and tile tokens`.

### Task 2: Central recipes, Card, SummaryMetricCard, DESIGN.md

**Files:**
- Modify: `frontend/app/styles/components.css` (`.ds-section` L7, `.summary-tone-card` L13-30, neutraliser L51-54, `.stat-card` L85, `.ta-table-wrap` L92)
- Modify: `frontend/shared/components/ui/card.tsx` (+ its test), `frontend/shared/components/SummaryMetricCard.tsx`
- Modify: `DESIGN.md` §1, §2 (tile tokens table), §4 Cards / KPI cards / Floating layers, §7 hover line, §8 shadow + washed-background bullets; `design-system/wasla/MASTER.md` note that card shadow and tinted tiles are now adopted
- Test: `frontend/app/styles/surfaceTokensContract.test.ts` (extend), `frontend/shared/components/SummaryMetricCard.test.tsx` (create if absent)

**Interfaces:**
- Consumes: Task 1 tokens.
- Produces: `.summary-tone-card[data-summary-tone=<tone>]` background `var(--ds-tile-<tone>)`; `SummaryMetricCard` props unchanged (`icon, label, value, description?, tone?, loading?`).

- [ ] **Step 1: Failing tests.** Contract: `.ds-section`, `.stat-card`, `.ta-table-wrap` declare `box-shadow: var(--shadow-card)`; each `.summary-tone-card[data-summary-tone='<tone>']` declares `background-color: var(--ds-tile-<tone>)` (including `primary` and `neutral`); the `.app-content-shell` neutraliser selector no longer lists `.shadow-sm` or `.shadow-card`. `card.test.tsx`: Card root has class `shadow-card`. `SummaryMetricCard.test.tsx`: renders `data-summary-tone="warning"` for `tone="warning"` and the figure inside `.kpi-value`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Summary tile: no border (`border-color: transparent`), `border-radius: var(--radius-lg)`, no shadow; hover on clickable tiles → `box-shadow: var(--shadow-card-hover)`; selected → `box-shadow: inset 0 0 0 2px var(--card-accent-color)`. Icon chip in `SummaryMetricCard` becomes `bg-card/70` + tone text; figure `text-2xl sm:text-[1.75rem]`. Clickable `.ds-section`/cards: `transition: box-shadow 150ms ease-out, border-color 150ms ease-out`. Rewrite the DESIGN.md sections to state these rules (tinted backgrounds allowed **only** on summary tiles, mapped to a semantic tone).
- [ ] **Step 4: Run** `npx vitest run app/styles shared/components` → PASS.
- [ ] **Step 5: Commit** `feat(design): soft card recipe and tinted summary tiles; DESIGN.md`.

### Task 3: Phone link helpers

**Files:**
- Create: `frontend/shared/lib/phoneLinks.ts`, `frontend/shared/lib/phoneLinks.test.ts`

**Interfaces:**
- Produces: `toWhatsAppUrl(phone: string | null | undefined): string | null`, `toTelUrl(phone: string | null | undefined): string | null`.

- [ ] **Step 1: Failing tests** — `toWhatsAppUrl('0597194940')` → `'https://wa.me/966597194940'`; `'597194940'` → `'https://wa.me/966597194940'`; `'+966 59 719 4940'` and `'00966597194940'` → same; `'+20 100 123 4567'` → `'https://wa.me/201001234567'`; `''`, `null`, `'abc'`, `'123'` → `null`. `toTelUrl('059 719 4940')` → `'tel:0597194940'`; `toTelUrl(null)` → `null`.
- [ ] **Step 2: Run** `npx vitest run shared/lib/phoneLinks.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Strip non-digits (keep a leading `+` only to detect international); `00` prefix → drop; `05XXXXXXXX` (10 digits) → `966` + last 9; 9 digits starting `5` → `966` + digits; fewer than 8 digits → `null`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(employees): whatsapp and tel link helpers`.

### Task 4: Profile data — vehicle assignments and recent activity

**Files:**
- Modify: `frontend/services/employeeProfileService.ts` (+ `employeeProfileService.test.ts` if present, else create)
- Modify: `frontend/modules/employees/components/profile/employeeProfile.types.ts`

**Interfaces:**
- Produces: `EmployeeProfileRelatedData.vehicleAssignments: ProfileVehicleAssignment[]` where `ProfileVehicleAssignment = { id: string; start_date: string; end_date: string | null; returned_at: string | null; vehicles: { plate_number: string | null; brand: string | null } | null }` (select from `vehicle_assignments` `.eq('employee_id', id).order('start_date', { ascending: false }).limit(10)`).
- Produces: `employeeProfileService.getRecentActivity(employeeId: string): Promise<ProfileActivity[]>`, `ProfileActivity = { id: string; action: string; created_at: string; user_id: string | null }` — `audit_log` where `table_name = 'employees'` and `record_id = employeeId`, newest first, limit 5. On a permission error (Postgres `42501` or PostgREST `PGRST301`) it resolves `[]`; other errors throw via `handleSupabaseError`.

- [ ] **Step 1: Failing tests** with the mocked supabase client used elsewhere in `services/*.test.ts`: `getRelatedData` returns `vehicleAssignments`; `getRecentActivity` returns rows; `getRecentActivity` resolves `[]` on `{ code: '42501' }`; throws on `{ code: '500' }`.
- [ ] **Step 2: Run** `npx vitest run services/employeeProfileService.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(employees): load vehicle assignments and recent activity for profile`.

### Task 5: Account statement print

**Files:**
- Create: `frontend/modules/employees/lib/accountStatement.ts`, `frontend/modules/employees/lib/accountStatement.test.ts`

**Interfaces:**
- Consumes: `SalaryRecord`, `Advance`, `Employee` from `profile/employeeProfile.types.ts`; `escapeHtml` from `@shared/lib/security`; `printHtmlDocument` from `@shared/lib/printing`; `formatCurrency` from `@shared/lib/formatters`.
- Produces: `buildAccountStatementHtml(input: { employee: Employee; salaries: SalaryRecord[]; advances: Advance[]; labels: AccountStatementLabels; dir: 'rtl' | 'ltr' }): string` and `printAccountStatement(input): void`. `AccountStatementLabels` holds the translated headings/empty texts (passed from `t()`), so the builder has no i18n dependency.

- [ ] **Step 1: Failing tests** — salaries render one row per record with month and formatted net; advances render amount + remaining; with both lists empty the HTML contains `labels.empty` and no `<tbody>` rows; `employee.name = 'A <b>&'` appears as `A &lt;b&gt;&amp;`; `dir` attribute matches input.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** (remaining advance = amount − deducted installments, same rule as `activeAdvanceRemaining` in `EmployeeProfileOverview.tsx` — move that function to `modules/employees/lib/advanceRemaining.ts` and import it in both places).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(employees): printable account statement`.

### Task 6: Profile header, identity card, grouped tabs

**Files:**
- Create: `frontend/modules/employees/components/profile/EmployeeProfileHeader.tsx`
- Modify: `frontend/modules/employees/components/EmployeeProfile.tsx`
- Modify: `frontend/app/i18n/index.ts` (new keys)
- Test: `frontend/modules/employees/components/profile/EmployeeProfileSections.test.tsx` (extend) or new `EmployeeProfileHeader.test.tsx`

**Interfaces:**
- Consumes: Task 3 helpers, Task 5 `printAccountStatement`, existing `OverflowMenu` (`items: MenuItem[]`).
- Produces: `EmployeeProfileHeader({ employee, photoUrl, apps, onBack, onEdit?, onPrintStatement, onTestTelegram?, testingTelegram })`.
- New i18n keys (ar/en): `riderProfileTitle` (ملف المندوب / Rider profile), `whatsapp` (واتساب / WhatsApp), `call` (اتصال / Call), `accountStatement` (كشف حساب / Account statement), `moreActions` (المزيد / More), `profileTabPerformance` (الأداء / Performance), `profileTabDues` (المستحقات / Dues), `profileTabVehicle` (المركبة / Vehicle), `profileTabDetails` (البيانات / Details); reuse existing keys where they already exist.

- [ ] **Step 1: Failing tests** — header shows title + breadcrumb (`employees` › name) and breadcrumb click calls `onBack`; WhatsApp link `href` equals `toWhatsAppUrl(phone)`, absent when phone is null; Call lives in the overflow menu items and is absent when phone is null; Edit absent when `onEdit` undefined; profile renders exactly 6 tabs in order overview, performance, dues, documents, vehicle, details; no attendance tab.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Identity card: `ds-section` padding 20–24px, 72px avatar (photo or first letter on `--ds-tile-primary`), name in `font-display text-2xl`, status badge, meta line `app · national id · phone (dir=ltr)`. Tabs: existing `Tabs` segmented style; Performance tab = `EmployeeOrdersSection` above `EmployeePerformanceTab`; Dues = `EmployeeSalaryHistorySection` + `EmployeeAdvancesSection`; Vehicle = list of `vehicleAssignments`; Details = `EmployeeBasicDetails` + `EmployeeAppsSection`. Remove `EmployeeOperationsNav` from the tab bar; keep its links inside the matching tabs' card headers. Mobile select fallback keeps the 6 tabs.
- [ ] **Step 4: Run** `npx vitest run modules/employees` → PASS.
- [ ] **Step 5: Commit** `feat(employees): rider profile header and grouped tabs`.

### Task 7: Overview grid

**Files:**
- Modify: `frontend/modules/employees/components/profile/EmployeeProfileOverview.tsx`
- Modify: `frontend/modules/employees/components/EmployeeProfile.tsx` (recent-activity query: `useQuery(['employee-activity', uid, employee.id], () => employeeProfileService.getRecentActivity(employee.id))`)
- Test: `EmployeeProfileSections.test.tsx`

**Interfaces:**
- Consumes: Task 4 data, `advanceRemaining` from Task 5.
- Props add: `vehicleAssignments: ProfileVehicleAssignment[]`, `activity: ProfileActivity[]`, `activityLoading: boolean`, `onOpenTab(tab: string): void`.

- [ ] **Step 1: Failing tests** — renders 5 card headings (month performance, documents, month dues, vehicle and custody, latest activity); performance card shows this month's order total and previous month's total from `dailyOrders`; documents card lists residency/insurance/licence with status badge; vehicle card shows the open assignment's plate (no `end_date`/`returned_at`) or the empty text; activity card shows empty text when `activity` is `[]`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Grid `grid gap-4 lg:grid-cols-3`: performance `lg:col-span-2`, documents 1 col; second row three cards. Each card is a `ds-section` with a header row (title + optional link button calling `onOpenTab`). Drop the four `SummaryMetric` boxes (their data moves into the cards).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(employees): two-row overview grid on rider profile`.

### Task 8: Employees list tiles + KPI-card sweep + verification

**Files:**
- Modify: `frontend/modules/employees/pages/EmployeesPage.tsx` (tile row above the table tab: active, inactive, residency expiring ≤30 days, residency expired — from `buildEmployeeKpiStats(allEmployees)`, tones success / neutral / warning / destructive)
- Modify (move onto `SummaryMetricCard` or the tile tokens): `modules/advances/components/AdvanceTransactionSummary.tsx`, `modules/alerts/components/AlertsSummaryCards.tsx`, `modules/alerts/pages/AlertsPage.tsx`, `modules/dashboard/components/DashboardPerformanceOverviewTab.tsx`, `modules/dashboard/components/EnrichedStatCard.tsx`, `modules/employees/components/EmployeeKPIs.tsx`, `modules/fuel/components/FuelStats.tsx`, `modules/leaves/pages/LeavesPage.tsx`, `modules/maintenance/pages/VehicleReportPage.tsx`, `modules/salaries/components/SalaryMonthSelector.tsx`, `modules/salaries/pages/SalariesPage.tsx`, `modules/vehicles/components/MotorcycleInventorySummary.tsx`, `modules/vehicles/pages/VehicleAssignmentPage.tsx`

- [ ] **Step 1:** Employees page test: four tiles render with counts from a fixture (2 active, 1 inactive, 1 expiring in 10 days, 1 expired). Run → FAIL, implement, PASS.
- [ ] **Step 2:** Sweep each listed file; where a card is a filter button keep `aria-pressed`. Run that module's tests after each file.
- [ ] **Step 3:** `npx vitest run`, `npm run lint`, `npx tsc --noEmit -p .` from `frontend/` → all green.
- [ ] **Step 4:** Browser pass (preview `wasla-frontend`, user signs in): dashboard, employees list, rider profile (each tab), salaries, alerts, vehicles — light + dark, Arabic + English; screenshots for the PR.
- [ ] **Step 5: Commit** `feat(design): move KPI cards onto tinted summary tiles`.

---

## Revision 2 tasks (supersede Task 7–8 order; spec "Revision 2" values are binding)

### Task 9: Palette, radius and fonts
**Files:** `frontend/app/styles/index.css` (`:root`, `.dark`), `frontend/index.html` (font link), `frontend/tailwind.config.js` (`fontFamily`), tests `app/styles/{surfaceTokensContract,contrastContract,typographyContract,colorSemanticsContract}.test.ts`.
- [ ] RED: surface contract asserts `--radius-lg: 1.25rem`, `--ds-canvas: #f2f4f7`, tile hexes from the spec; typography contract asserts the Google link has `family=Alexandria` and `family=Inter+Tight`, `--font-sans`/`--font-display` lead with `'Alexandria'`, `--font-numeric` and `.kpi-value` with `'Inter Tight'`, and Noto is gone; contrast contract unchanged in intent (ink/ink-2 on surface, canvas, every tile ≥ 4.5 both themes).
- [ ] GREEN: set HSL + hex tokens per spec; replace font link; update tailwind `fontFamily`.
- [ ] Run `npx vitest run app/styles` → PASS. Commit `feat(design): blue palette, 20px cards, Alexandria + Inter Tight`.

### Task 10: White sidebar, header, buttons, segmented, chips
**Files:** `index.css` sidebar tokens (+ new `--sidebar-active-foreground`), `shared/components/sidebar/SidebarNav.tsx`, `shared/components/AppSidebar.tsx` (drop `colorScheme: 'dark'`, width 250px), `modules/auth/components/LoginVisual.tsx`, `shared/components/ui/button.tsx` (default `h-[42px]`), `shared/components/ui/tabs.tsx`, create `shared/components/ui/filter-chips.tsx` (`FilterChips({ items: { value: string; label: string; count: number }[]; value: string; onChange(value: string): void; label: string })`, `role="group"`, `aria-pressed`).
- [ ] RED: contrast contract — sidebar fg/muted on rail ≥ 4.5, `--sidebar-active-foreground` on `--sidebar-active` and `--sidebar-accent` ≥ 4.5 (replaces the WHITE assertions); `navLinkClassName({active:true})` contains `text-sidebar-active-foreground` and not `text-white`; Button default has `h-[42px]`; FilterChips renders `label count`, marks the selected chip `aria-pressed="true"`, calls `onChange`.
- [ ] GREEN, run `npx vitest run app/styles shared`, commit `feat(design): white sidebar, 42px buttons, filter chips`.

### Task 11: Tables, KPI tiles, empty states
**Files:** `index.css` table tokens (`--table-row-height: 3.25rem`, `--table-header-height: 3rem`, header bg `#ffffff`, header text ink-2, rule hairline, stripe transparent), `components.css` (dense grids keep 2.25–2.5rem), `tableDensityContract.test.ts`, `SummaryMetricCard.tsx` (icon not rendered, label → figure → caption, figure `text-[2.375rem] font-extrabold`), `.kpi-value`, `shared/components/ui/table-status-panel.tsx` (56px round icon on `--ds-tile-primary`).
- [ ] RED → GREEN → `npx vitest run app/styles shared` → commit `feat(design): airy tables, big-figure tiles, round empty states`.

### Task 12: Profile overview grid + employees list
Task 7 as written, plus on `EmployeesPage.tsx`: four tiles (active success, inactive neutral, residency ≤ 30 days warning, expired destructive) and a `FilterChips` row (all / active / inactive / documents) filtering the table. Tests in `EmployeeProfileSections.test.tsx` and an EmployeesPage test. Commit per part.

### Task 13: Sweep + verification
Task 8 steps 2–4 (LeavesPage excluded — leaves session owns it), plus a check that no component still hard-codes `text-white` on sidebar fills or `font-['Noto…` classes.
