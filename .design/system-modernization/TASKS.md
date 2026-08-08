# Build tasks: Wasla system-wide modernization

Generated from: `.design/system-modernization/DESIGN_BRIEF.md`  
Date: 2026-08-08

## Foundation and baselines

- [ ] **Capture measurable UI baselines**: Record desktop/mobile screenshots and accessibility checks for the shell plus one table-heavy page in each major module; document current failures so later visual changes are comparable. _Reuses: Playwright configuration and existing authenticated test setup._
- [ ] **Harden the application shell**: Split profile/sidebar/route state out of `AppLayout`, simplify header density, and verify RTL, mobile navigation, focus order, and sticky scrolling. _Modifies: `AppLayout`, `AppSidebar`, existing buttons/dropdowns._
- [x] **Complete the page scaffold**: Expand `PageScaffold` into the single page-header, breadcrumb, actions, description, and section vocabulary, then migrate two representative pages to validate the API. _Modifies: existing `PageScaffold`; reuses design tokens._
- [ ] **Normalize operational typography and density**: Audit text below the readable threshold, standardize numeric styles outside tables, and replace page-local padding/radius values with the existing token scale. _Modifies: `index.css`, Tailwind theme, affected shared primitives._
- [ ] **Unify table behavior**: Establish shared table surface, sticky header, horizontal-scroll affordance, skeleton, empty/error states, numeric alignment, and mobile behavior without forcing all tables into one rendering library. _Modifies: existing table CSS, `BaseTable`, table helpers._
- [ ] **Unify filter and action toolbars**: Consolidate search, active-filter chips, column visibility, import/export, counts, and responsive actions into one composable toolbar contract. _Modifies: existing table action/filter components._

## Employees — pilot module

- [x] **Use accessible shared view tabs**: Replace the local table/KPI switcher with the keyboard-operable shared tabs. _Reuses: `Tabs` primitives._
- [x] **Separate employee overlay UI**: Move commercial-record, delete, and status-date dialogs out of the page and fix date-field labelling. _Creates: `EmployeePageDialogs`._
- [x] **Separate employee table state**: Move filters, sorting, visible columns, pagination, and derived rows into a tested hook while preserving persisted preferences. _Creates: `useEmployeeTableView`._
- [ ] **Split employee import orchestration**: Isolate upload progress, parsing/report state, and query invalidation from the page; replace substring-based broad cache invalidation with explicit query-key ownership. _Modifies: employee actions/import hooks and query keys._
- [ ] **Modernize employee detail surfaces**: Split the 772-line profile and 529-line add flow by domain section, standardize forms and responsive tabs, and retain permission gates. _Modifies: `EmployeeProfile`, `AddEmployeeModal`; reuses form/tabs/dialog primitives._
- [ ] **Modernize tiers and KPIs**: Separate calculations from rendering, replace repeated cards where lists or comparisons scan better, and verify chart/table accessibility. _Modifies: `EmployeeTiersPage`, `EmployeeKPIs`._

## Vehicles and assignments

- [ ] **Decompose motorcycle inventory**: Split the 879-line page into query/controller hook, inventory toolbar, table, summary, and dialogs; preserve mutations and selection behavior. _Modifies: `MotorcyclesPage`; reuses shared table and toolbar patterns._
- [ ] **Decompose vehicle assignments**: Separate assignment rules and mutation state from the 787-line page, then migrate its filters/table/dialogs to shared patterns. _Modifies: `VehicleAssignmentPage` and vehicle services._
- [ ] **Unify vehicle forms and details**: Share field groups, validation, status presentation, and loading/error states between create/edit/detail flows. _Modifies: existing vehicle modal components._

## Alerts, violations, and attendance

- [ ] **Restructure alerts workflow**: Move filtering/grouping into the existing view-model layer, split the 822-line page into list, summary, and action panels, and remove duplicated status presentation. _Modifies: `AlertsPage`, `alertsViewModel`, alert components._
- [ ] **Harden violation resolution**: Separate the large table hook into query state, filters, and mutations; standardize bulk/import and error feedback. _Modifies: `useViolationTable` and violation components._
- [ ] **Normalize attendance workflows**: Reduce page/modal cognitive complexity, unify date/month controls, and verify keyboard and mobile behavior for bulk attendance. _Modifies: attendance page, monthly record, bulk dialog._

## Salaries and advances

- [ ] **Finish salary persistence boundaries**: Break the persistence hook into approval, payment, installment settlement, and draft concerns while retaining optimistic-concurrency tests. _Modifies: `useSalaryPersistence`; reuses current salary services._
- [ ] **Decompose the salary table**: Split the 708-line table into header groups, row/cell renderers, editing state, and accessible sticky regions; preserve compact financial alignment. _Modifies: `SalaryTable` and existing salary cells._
- [ ] **Partition salary domain rules**: Divide the 883-line domain module by preparation, calculation, snapshots, and validation only where rules have distinct consumers; keep golden regression tests. _Modifies: `salaryDomain` and its tests._
- [ ] **Modernize advances**: Split the add flow and page state, reuse financial form primitives, and standardize installment loading/empty/error states. _Modifies: `AddAdvanceModal`, advances page/hooks._

## Orders and operations

- [ ] **Decompose shift operations**: Separate the 644-line shift tab into data orchestration, editable grid, summaries, and dialogs; retain optimistic edits and permission behavior. _Modifies: `ShiftsTab` and order hooks._
- [ ] **Harden spreadsheet workflows**: Separate file parsing/export from UI orchestration, reduce the large spreadsheet hook, and ensure heavy XLSX code stays lazy-loaded. _Modifies: spreadsheet hooks/file operations; reuses XLSX loader._
- [ ] **Unify order tabs and reports**: Migrate page tabs, month controls, error/empty states, and report tables to shared shell/table patterns. _Modifies: orders pages and report components._

## Finance and maintenance

- [ ] **Decompose treasury UI**: Split the 667-line tab into query/controller, filters, transaction table, summaries, and forms; keep currency formatting and permission rules centralized. _Modifies: `TreasuryTab` and finance hooks._
- [ ] **Restructure maintenance reports**: Split report pages/tabs, unify vehicle/date filters and tables, and isolate invoice/file I/O from presentation. _Modifies: `VehicleReportPage`, `VehicleReportsTab`, maintenance services._
- [ ] **Normalize maintenance and spare-parts operations**: Share list/form/status patterns and verify responsive dense layouts. _Modifies: maintenance logs, spare parts, add-maintenance modal._

## Settings, administration, and communications

- [ ] **Decompose users and permissions**: Split the 832-line component into users table, role editor, permission matrix, and dialogs while preserving authorization boundaries. _Modifies: `UsersAndPermissions`; reuses shared tabs/table/dialogs._
- [ ] **Normalize settings sections**: Migrate project, profile, salary-scheme, and Telegram settings to the shared scaffold/form vocabulary and remove duplicate save/error patterns. _Modifies: settings pages/components._
- [ ] **Harden Telegram flows**: Separate message composition, recipient selection, delivery state, and API calls; retain lazy loading for large dialogs. _Modifies: Telegram settings/order-send components and service._

## Dashboard and authentication

- [ ] **Refine dashboard information hierarchy**: Separate performance calculations from view models, reduce repeated metric cards, standardize charts and drill-down states, and verify render cost. _Modifies: dashboard pages, performance engine, dashboard components._
- [ ] **Harden login and recovery experience**: Preserve the distinct login identity while verifying labels, errors, keyboard flow, reduced motion, responsive layout, and font/icon loading. _Modifies: `LoginPage` and auth primitives._

## Data access and performance

- [ ] **Audit query-key ownership**: Create module query-key factories, replace broad predicate invalidation, document mutation-to-query relationships, and retain existing cache semantics. _Modifies: hooks/services across modules._
- [ ] **Audit service boundaries**: Split oversized services by API responsibility, remove duplicated Supabase selection/error mapping, and keep external I/O out of UI components. _Modifies: salary, order, performance, and maintenance services._
- [ ] **Measure bundle and render performance**: Verify lazy routes/dialogs, expensive charts/XLSX/PDF imports, table rerenders, and current bundle audit thresholds; fix only measured regressions. _Reuses: existing bundle audit and React tooling._

## System verification and review

- [ ] **Accessibility and responsive sweep**: Verify landmarks, headings, labels, focus, keyboard navigation, contrast, RTL/LTR, 320px mobile layouts, zoom, and touch targets across every route. _Modifies only verified failures._
- [ ] **Full regression gate**: Run focused suites per module followed by complete tests, typecheck, strict lint, build, bundle audit, and migration audit. _Reuses: existing project scripts._
- [ ] **Design review**: Run the structured design review against `DESIGN.md` and this brief, resolve P0/P1 findings, then capture final comparison screenshots. _Reuses: design-review workflow._
- [ ] **Final polish**: Remove dead code, stale suppressions, unused imports, accidental one-off classes, and documentation drift after all migrations land. _Depends on: all module slices._
