# Wasla — Independent design assessment A

Date: 2026-10-28. Mode: Operate. Authority: `DESIGN.md` (Dispatch board). Independent of detector output; no detector was run or its results read. Local browser contexts used only synthetic fixtures and intercepted remote data requests. No production code changed.

## Verdict

Wasla has an authored, coherent dispatch-board identity. The blue rail, restrained status colour, Arabic typography, compact working surfaces and consistent file-action menus suit delivery operations. The largest gap is workflow continuity: safeguards that work for explicit close buttons can be bypassed by global navigation, and some mobile layouts preserve desktop density by hiding task controls.

## Priority findings

1. **P1 — A familiar Save shortcut discards an employee draft.** `frontend/shared/components/KeyboardShortcuts.tsx:153` maps Ctrl/Cmd+S to `/salaries`; line 165 navigates without checking the focused editable control or dirty form. `frontend/modules/employees/components/AddEmployeeModal.tsx:76` protects browser unload, while line 86 protects only its own close path. Reproduction: `/employees` → Add Employee → type a name → Ctrl+S in that input. After 2.5 seconds, URL is `/salaries`, both dialog and discard-dialog counts are zero. Reopen Add Employee: name is empty. This turns a habitual attempt to save into silent data loss. Scope navigation shortcuts away from editable controls and open dialogs; protect dirty SPA navigation as well as beforeunload. Evidence: `focused.json`, `employee-unsaved-before-shortcut.png`, `employee-shortcut-settled.png`. Suggested command: `$impeccable harden`.

2. **P2, high impact on mobile — Payroll hides its primary actions and its mobile-friendly view.** `frontend/modules/salaries/components/SalaryActionsBar.tsx:149` makes the entire desktop toolbar horizontally scrollable; line 157 reserves at least 19rem for search/filter before other controls. At 375px the strip is 853px wide inside a 339px viewport. Approval, Files, zoom and the card-view switch are outside the initial viewport; the initial view shows search, status and a clipped Columns control without a clear scroll cue. `frontend/modules/salaries/pages/SalariesPage.tsx:119` always starts in table view, so the way out of the wide table is itself hidden. Reproduction: load `/salaries` at 375px. Wrap the toolbar into a full-width search/filter row and visible action/view row; default to or expose cards on mobile. Evidence: `salaries-375.png`, `interactions.json` → salary-toolbar. Suggested command: `$impeccable adapt`.

3. **P2 — Dashboard density removes the meaning of the headline numbers.** `frontend/modules/dashboard/components/DashboardPerformanceOverviewTab.tsx:203` uses six columns from xl (1280px overall, with the 248px rail still present); `frontend/modules/dashboard/components/EnrichedStatCard.tsx:58` truncates each metric label. At 1280px, total orders, target attainment, daily rate, active fleet, rider productivity and quality labels are all ellipsized. Operators must infer which number they are reading from its icon/value. The preceding four pulse tiles repeat some of those signals; the growth comparison also runs outside its tile. Use fewer columns until the available content width is sufficient, permit meaningful wrapping, and put the most actionable exception ahead of repeated headline counts. Evidence: `dashboard-1280.png`. Suggested command: `$impeccable layout` / `$impeccable distill`.

4. **P2 — English employee entry still requires reading Arabic controlled choices.** `frontend/modules/employees/components/add-modal/EmployeeBasicInfoStep.tsx:30` and line 31 define Arabic job titles/nationalities. Line 125 displays job-title values verbatim; line 202 uses nationality values as labels. Switching to English translates the form chrome but leaves the quick job choices and nationality choices Arabic. These are product-controlled options, rather than user-entered names. Keep canonical submitted values and localize their display labels. Evidence: `english-employee-form.png`, `english-form.txt`; also `employees-en.png` shows corresponding table values. Suggested command: `$impeccable harden` / `$impeccable clarify`.

5. **P2 — Vehicle search loses the selected vehicle.** `frontend/shared/components/GlobalSearch.tsx:60` gives every vehicle result the same bare `/motorcycles` link, whereas employee results include their ID. Reproduction: search in the header → choose a vehicle plate → arrive at the complete inventory with a blank search field and no selected detail. The operator must find the vehicle again. Pass the vehicle ID and open its detail, or carry the plate into the inventory filter. Evidence: `interactions.json` → global-search / vehicle-result, `global-search-results.png`, `global-search-vehicle-destination.png`. Suggested command: `$impeccable clarify`.

## Nielsen scores

| Heuristic | Score /4 | Reason |
|---|---:|---|
| Visibility of system status | 3 | Clear active rail, period, loaders and operation feedback; mobile actions can disappear from the visible working area. |
| Match with real world | 3 | Good delivery/payroll/leave terminology; English controlled vocabulary incomplete. |
| User control and freedom | 2 | Cancel/close patterns exist, but global navigation bypasses draft protection. |
| Consistency and standards | 3 | Strong shared shell and file menus; responsive action patterns diverge. |
| Error prevention | 2 | Confirmations, typed constraints and balance context help; shortcut data loss is a significant hole. |
| Recognition rather than recall | 2 | Labels and groups generally strong; truncated KPI names and lost vehicle selection require inference/repetition. |
| Flexibility and efficiency | 3 | Excel, columns, inline editing, keyboard navigation and view modes support expert use. |
| Aesthetic and minimalist design | 2 | Cohesive visual identity, but dashboard and Telegram settings expose too many same-weight choices. |
| Error recovery | 3 | Query retry components and inline/toast errors are widespread. |
| Help and documentation | 2 | Useful local hints, empty-state guidance and shortcut help; dense new-employee and integration workflows need more contextual guidance. |
| **Total** | **25/40** | Solid system with consequential workflow and mobile gaps. |

## Cognitive load and emotional journey

The shell groups navigation well. Operational tables generally have one clear working region, and Employees gives a visible horizontal-scroll instruction. Dashboard fails chunking/hierarchy/minimal-choice/progressive-disclosure checks: four pulse cards plus six KPIs precede the target-pacing story; several labels lose their meaning. Telegram exposes ten peer tabs inside eight settings sections, and on a phone those tabs occupy most of a viewport before the bot content. New employee entry is split into three clear steps, but its first step still includes identity, Telegram, banking, contract amounts, cities and dates together.

The emotional starting point is calm and capable. Leave balances, pending reservations, tenure, ticket eligibility and policy explanations provide reassurance before a consequential action. The low point is losing an employee draft through a common shortcut. Payroll has a second valley on mobile: the user sees financial totals but must discover a sideways toolbar to reach the next action. Vehicle search ends in a broad list rather than the promised item, weakening confidence in search.

## Keep

- Blue rail, page titles, thin dividers and restrained status tones create a recognizable, appropriate operations identity without decorative noise.
- ResponsiveTabBar converts top-level Orders and Maintenance tabs into an understandable mobile section selector. Employees explicitly explains horizontal table scrolling.
- Employee step progress/discard confirmation, leave context summaries, query retry states and consistent file-action menus are good foundations; extend those patterns consistently.

## Persona red flags

- **Dispatch supervisor on a phone:** Payroll approval/files/card view are offscreen; Communications places five summary cards before its first actual record; Telegram navigation consumes most of the first viewport.
- **Payroll/HR power user:** Ctrl+S in an employee field routes away and loses their work. Vehicle search forces a second search.
- **English-speaking coordinator:** Chrome translates, but employee job/nationality options remain Arabic. Truncated dashboard labels amplify the translation burden.

## Minor observations

- Wallet remains beneath a Daily Orders page title, even when the mobile selector says Wallet. That weakens location recognition for a distinct cash workflow.
- Communications uses five full-width KPI cards on mobile, placing search near the bottom of a 900px viewport and records below it. A compact summary would preserve the required one-column rule while bringing work closer.
- Telegram's ten tabs should be grouped by task (setup/access, operations, communication/history), with a mobile selector analogous to the existing shared ResponsiveTabBar.
- The expanded Apps panel was specifically tested for a suspected implicit-grid overflow. It stayed within 375px; this was excluded as a finding.

## Coverage and limitations

Source coverage: route manifest and app routing; shell/sidebar/global search/keyboard/locale/shared tabs; Dashboard; Employees and new-employee form; Attendance; Leaves/request flow; Alerts; Platforms/settings; Orders; Wallet; Fuel; Communications; Payroll; Advances; Finance/treasury sections; Vehicles; Assignment; Maintenance; Vehicle Report; Settings hub/Telegram; Profile. Own captures cover login plus all 22 module-level destinations at 1280×900 and 375×900, with focused mobile/English interactions. Parent owns the broader tablet/dark/subtab sweep. Synthetic attendance results were empty, so populated attendance editing was assessed from source, not claimed as an exercised runtime workflow. No real financial approval, messaging or external mutation was performed.

Questions for synthesis: Which exception should dispatch act on first from the dashboard? Can every mobile financial task be completed without discovering lateral scrolling? Could operational setup and advanced employee details appear only when needed?

Questions skipped: independent assessment delivered to parent; parent owns the user-facing close and combined report.
