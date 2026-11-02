# Assessment B — technical UI audit

Date: 2026-10-28. Scope: `frontend/app`, `frontend/shared`, and `frontend/modules`. Application code was not changed. This independent pass inspected source and ran the detector; the parent assessment owns the current-browser sweep and focused reproduction. Source-confirmed findings below do not claim a physical-device test, screen-reader run, or production-authentication coverage.

Authority: `DESIGN.md`, installed Impeccable 4.8.0 `reference/audit.md`, and the [current Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md). Audit-only work used the incumbent system; missing PRODUCT.md did not require an interview or block the audit. No visual redesign decision was substituted.

## Implementation integrity verdict

The implementation expresses a coherent, product-specific operations system. The shared form, table, theme, focus, and direction layers are intentional. The important failures are in particular call sites and state transitions, rather than evidence of an interchangeable template. Technical quality still needs fixes before an accessibility-complete release.

## Provisional audit health score

These are source-assessment scores; combine them with the parent runtime results before publishing a whole-product score.

| Dimension | Score | Evidence |
| --- | ---: | --- |
| Accessibility | 2/4 | Several unassociated field labels; keyboard-inoperable required selection; hover-only payroll information. |
| Performance | 3/4 | Payroll virtualization and employee/activity pagination present; no trace or bundle build performed. |
| Theming | 2/4 | Coherent tokens, but dark filled-button foreground pairs fail AA and some opacity-reduced copy fails in both themes. |
| Responsive design | 3/4 | Shared controls have coarse-pointer floors and named scrollable table regions; switches bypass the target floor. Runtime overflow verdict belongs to parent sweep. |
| Implementation integrity | 3/4 | Strong shared system with isolated workflow/state and error-state defects. |
| Total | **13/20** | **Acceptable; significant work needed**, subject to runtime integration. |

## Confirmed findings

Nine grouped findings: P0 **0**, P1 **6**, P2 **3**, P3 **0**. Counts are grouped user-impact issues, not a sum of scanner matches. Wallet and keyboard reproductions are delegated to the parent's fixture browser pass; the state/handler defects are directly demonstrable from source.

### B01 — [P1] Dark filled-button text fails contrast

- Location: `frontend/app/styles/index.css:203` (primary), `:205` (white primary foreground), `:213` (destructive), `:214` (white destructive foreground); consumed by `frontend/shared/components/ui/button.tsx:41` and `:42`. Content primary fill is also routed through `frontend/app/styles/components.css:112` to `--ds-primary`, which is likewise a light blue.
- Category: Theming / accessibility. Two shared foreground/background pairs affect primary actions and destructive confirmation actions across the UI.
- Impact: Small white button labels become difficult to read in dark mode.
- Evidence: Relative-luminance calculations from the actual CSS tokens yield **3.26:1** for white on dark primary and **3.34:1** for white on dark destructive, below **4.5:1**. See `contrast-calculations.json` and reproducible `source-probes.mjs`. `contrastContract.test.ts:95` checks ink on surfaces and the rail, but omits these filled-control pairs.
- Standard: WCAG 1.4.3.
- Recommendation: Give dark filled controls an AA foreground or darker fill, and validate the rendered normal/hover pairs. Suggested command: `$impeccable harden`.

### B02 — [P1] Eight visible field labels are not associated with their controls

- Locations: `frontend/modules/attendance/components/BulkAttendanceDialog.tsx:114`, `:137`, `:141` (date, check-in, check-out); `frontend/modules/attendance/components/MonthlyRecord.tsx:161` (check-in); `frontend/modules/maintenance/components/SparePartsTab.tsx:173`, `:184`, `:215`, `:231` (part name, quantity, price, part number).
- Category: Accessibility. **Eight confirmed Input instances in three components**; not an exhaustive count of every field in the app.
- Impact: The native date/time fields have no programmatic name. The spare-parts controls expose example placeholders without being associated with their visible purpose labels; clicking those labels does not focus the fields.
- Evidence: Each is a sibling `<Label>` without `htmlFor` and an `<Input>` without `id`, `aria-label`, or `aria-labelledby`. `ui/input.tsx:38` renders the native input; it does not infer a sibling label. `ui/label.tsx:31` only creates an association when its caller supplies `htmlFor`.
- Standard: WCAG 1.3.1, 3.3.2, 4.1.2.
- Recommendation: Use the existing BaseInput composition or provide stable id/htmlFor pairs; retain required/error associations. Suggested command: `$impeccable harden`.

### B03 — [P1] Required vehicle suggestion selection cannot be activated by keyboard

- Location: `frontend/modules/violations/components/ViolationSearchTab.tsx:116`; requirement enforced in `frontend/modules/violations/hooks/useViolationTable.ts:205`.
- Category: Accessibility / interaction.
- Impact: A keyboard user can focus a suggested vehicle but Enter/Space does not choose it, and the search rejects a plate until a suggestion is selected. This blocks the violation search workflow for that input method.
- Evidence: The suggestion is a shared native Button with **only `onMouseDown`**, no onClick/onPress or keyboard selection handler. Native keyboard activation produces click, not mousedown. `handleSearch` explicitly rejects missing `selected_vehicle_id`.
- Standard: WCAG 2.1.1.
- Recommendation: Use click/press semantics and a standard accessible autocomplete selection model. Suggested command: `$impeccable harden`.

### B04 — [P1] Payroll platform cells expose edit and calculation details through pointer-only gestures

- Locations: `frontend/modules/salaries/components/SalaryTableCells.tsx:112` (hover-only explanation), `:235` (double-click edit); `frontend/modules/salaries/components/SalaryTable.tsx:326` (Enter handler searches for a descendant edit trigger).
- Category: Accessibility / interaction.
- Impact: Keyboard users cannot open the platform calculation explanation or start editing that platform's order count. Touch users have no explicit single-tap explanation control.
- Evidence: The explanation opens only on mouseenter and closes on mouseleave; no focus, press, expanded state, or tooltip association exists. The platform td itself handles dblclick, but its nonediting contents contain no button or role=button. The table's Enter handler only dispatches dblclick to a child trigger; it does not dispatch to this td, so its fallback does not rescue this cell.
- Standard: WCAG 2.1.1; tooltip behavior also needs the dismissibility/focus requirements of 1.4.13.
- Recommendation: Provide explicit keyboard/press triggers for editing and explanation, and a focusable/dismissible description or popover. Suggested command: `$impeccable harden`.

### B05 — [P1] Wallet drafts carry across riders and transaction types

- Locations: `frontend/modules/wallet/components/WalletTransactionModal.tsx:28`, `:29`, `:30`; `frontend/modules/wallet/pages/WalletPage.tsx:41` and `:148`.
- Category: Implementation integrity / financial workflow.
- Impact: Enter an amount/notes for rider A, cancel, then open rider B or the other transaction type: the same draft fields are displayed under the new rider/action. A stale amount can be recorded against the wrong person or action.
- Evidence: WalletPage keeps selectedEmployee non-null after closing, renders the same unkeyed modal component for subsequent selections, and updates its employee/type props. The modal initializes useState only once and resets fields only on successful mutation, with no reset on close/open/employee/type. Its payload combines the new employee/type props with the retained draft. Parent browser pass should attach the focused reproduction.
- Recommendation: Scope drafts to employee + transaction type or reset them on a deliberate new transaction; guard dismissal during pending submission. Suggested command: `$impeccable harden`.

### B06 — [P1] Opacity-reduced instructions and missing-data messages fail text contrast

- Locations: `frontend/modules/orders/components/ShiftsTab.tsx:514`, `:515` (instructions); `frontend/modules/leaves/components/LeaveBalanceTable.tsx:62` (missing join-date message).
- Category: Accessibility / theming.
- Impact: Instructions explaining attendance behavior and a relevant missing-data warning are too faint, even though ordinary muted text meets contrast.
- Evidence: These meaningful text nodes use `text-muted-foreground/60`. The composited token color has **2.86:1** contrast on a light card and **3.83:1** on a dark card; neither reaches 4.5:1 for this small text. `contrast-calculations.json` records the math. Similar opacity-reduced zero/empty markers exist, but those are not all counted as separate findings because some are decorative/aria-hidden or have different backgrounds.
- Standard: WCAG 1.4.3.
- Recommendation: Keep readable secondary ink for meaningful text and reserve opacity reduction for decorative marks. Suggested command: `$impeccable harden`.

### B07 — [P2] Permission-loading failures are reported as access denial

- Locations: `frontend/shared/hooks/usePermissions.ts:169`, `:176`; `frontend/shared/components/PageGuard.tsx:25`.
- Category: Implementation integrity / error recovery.
- Impact: After a failed permissions request, an otherwise authorized user sees "Access Denied" and is told to contact an administrator, with no retry control for the actual fetch failure.
- Evidence: usePermissionMap replaces data with `{}` whenever query.isError, discards the error/refetch state, and usePermissions maps the missing page to DENY_ALL. PageGuard can only distinguish loading/denied/allowed. permissionsService throws on request errors. This is an error-presentation defect; fail-closed authorization itself is appropriate.
- Recommendation: Expose error and retry state separately, retain the denied state for a successful permissions response, and show QueryErrorRetry for transport/service failure. Suggested command: `$impeccable harden`.

### B08 — [P2] Three working sections do not preserve selected tabs in their URL

- Locations: `frontend/modules/finance/pages/FinancePage.tsx:222` (uncontrolled monthly/treasury/settings tabs); `frontend/modules/leaves/pages/LeavesPage.tsx:86` (balances/requests); `frontend/modules/fuel/pages/FuelPage.tsx:233` (summary/fuel/km). Associated fuel platform/search state is local at `frontend/modules/fuel/hooks/useFuelPage.ts:52` and `:53`.
- Category: Navigation / implementation integrity.
- Impact: Refresh, copied links, and Back do not restore the section a dispatcher was viewing; the three pages fall back to their default view. Finance treasury filters likewise are not shareable.
- Evidence: Local useState/defaultValue drives the tabs with no URL synchronization. Other modules already have useUrlTab/useUrlParamState, so a consistent implementation exists.
- Recommendation: Reuse the shared URL state hooks for user-visible tabs and relevant filters. Do not flag global selected-month reset: TemporalContext explicitly documents that reset as a prior user requirement. Suggested command: `$impeccable harden`.

### B09 — [P2] Switches bypass the project's 44px touch target floor

- Locations: `frontend/shared/components/ui/switch.tsx:62` (root has no touch floor), `:71` (44×24 visual track); `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:175` further shrinks the visual/hit root to 32×18.
- Category: Responsive / interaction.
- Impact: Toggling the fuel-chip status or settings requires hitting a narrow strip on touch devices. Five production Switch call-site components use this primitive; the shared Button/Input coarse-pointer floor does not apply to it.
- Evidence: The root is an inline-flex React Aria label sized only by its track; there is no padding, minimum height, or expanded hit area. Call-site surrounding text in VehicleFormModal is a sibling span and does not enlarge this label. This is a confirmed DESIGN.md §6 breach; no blanket WCAG 2.5.8 claim is made because the spacing exception must be measured per placement.
- Recommendation: Enlarge the label hit area to at least 44px on coarse pointers while preserving the compact track. Suggested command: `$impeccable adapt`.

## Detector results and false-positive handling

- Impeccable 4.8.0 ships a binary launcher rather than the retired detect.mjs. The successful command was `.agents/skills/impeccable/scripts/impeccable.cmd detect --json frontend/app frontend/shared frontend/modules`.
- Bundled detector returned **0 findings**, exit **0**, output `impeccable-detector.json` = `[]`. No detector false positives existed in that output. This does not establish WCAG compliance; the source findings above are outside what it reported.
- Parent's existing project scanner was read, not modified. It contains **185 pattern records across 579 scanned files**: 88 mobile-collapse, 42 three-equal-cards, 24 raw-palette, 17 focus-outline-removed, 10 pulse-loader, 2 physical-direction, 1 animate-layout-property, 1 arbitrary z-index.
- Do **not** publish 185 as 185 UX defects. Verified false-positive examples: field-chrome's removed outline has a focus ring on the next line; listbox/menu items use focus:bg-accent; noninteractive popup shells remove outlines without suppressing their focused child; sheet left/right classes implement an explicitly physical side API; the skip-link high z-index allows it to stay visible; legacy slate/gray surface/text classes are remapped to semantic tokens by tailwind.config.js.
- Grid records are candidates for DESIGN.md drift, not evidence of horizontal overflow. A 3-column form or a responsive 6-metric row is not automatically a generic 3-card composition. Parent rendered checks determine actual responsive impact.
- The shared switch's margin transition is one genuine design/motion token drift candidate, but no measured performance regression exists, so it was not inflated into a performance finding.
- The global reduced-motion duration collapse follows the explicit current DESIGN.md §7. No evidence found that it destroys a state change or task feedback; it is not reported as a standalone defect.

## Positive findings

- Shared Button and field chrome implement visible focus and coarse-pointer touch floors; BaseInput correctly links label, error, and required semantics when callers use it.
- LanguageContext sets html lang/dir, React Aria receives the locale, most layout uses logical start/end properties, and tokens include a deliberate dark theme/color-scheme.
- Tables use semantic native markup; TableScrollRegion gives keyboard users a named focusable overflow boundary.
- Payroll uses @tanstack/react-virtual; employees/activity use pagination. No full build or broad test suite was run for this read-only assessment.
- Destructive operations sampled in employees, vehicles, violations, orders, finance, and spare-parts use confirmation dialogs. No immediate persisted deletion without confirmation was confirmed.
- Orders, maintenance, settings, advances, and some employee state already use URL-aware hooks. Loading skeletons, error/retry panels, and meaningful empty states are common.

## Recommended sequence

1. `$impeccable harden`: B01–B07, particularly keyboard selection/editing, real field names, financial draft ownership, and contrast.
2. `$impeccable adapt`: B09 and any overflow/tap issues confirmed by the parent's runtime sweep.
3. `$impeccable harden`: B08 URL state and navigation behavior.
4. `$impeccable audit`: repeat focused keyboard, theme contrast, and state transition checks.
5. `$impeccable polish`: final consistency pass after functional accessibility fixes.

You can ask me to run these one at a time, all at once, or in any order you prefer. Re-run `$impeccable audit` after fixes to see your score improve.
