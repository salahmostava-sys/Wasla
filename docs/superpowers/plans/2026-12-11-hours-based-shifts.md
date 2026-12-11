# Hours-based Shifts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a shift app track worked hours per day against a monthly target. The orders page shows hours and eligibility. A new `hours_target` salary scheme pays from those same hours.

**Architecture:** `apps.work_type` stays `shift`. Three new app columns (`track_hours`, `monthly_hours_target`, `default_shift_hours`) switch the shift grid to hours mode. A private SQL routine prices hours, and `calculate_employee_platform_pay` calls it only for hours apps on an `hours_target` scheme. Every other path is byte-for-byte unchanged.

**Tech Stack:** Postgres (Supabase migrations + pgTAP), React 19 + react-aria adapter layer, react-hook-form + zod, TanStack Query, Vitest + Testing Library, decimal.js.

**Spec:** `docs/superpowers/specs/2026-12-11-hours-based-shifts-design.md`

## Global Constraints

- New migrations must be newer than `20261210030000`. Use `20261211160000` (schema, MEDIUM) and `20261211160100` (routine, HIGH); renumbered from 090000/090100 so they sort after the Codex migration `20261211143000`. They deploy as two separate gate batches.
- `track_hours = true` only with `work_type = 'shift'`.
- `monthly_hours_target` must be in (0, 744] when `track_hours`; otherwise it is NULL.
- `default_shift_hours` must be in (0, 24] or NULL, and is NULL when not `track_hours`.
- Cell hours accept 0.5–24. Leave codes stay `-1` (paid leave) and `-2` (sick). Paid and sick leave add **0** hours toward the target.
- Status: صالح when hours ≥ target; قريب when target − hours < 30; بعيد otherwise.
- `hours_target` contract_rule is `{targetSalary>0, extraRate≥0, shortfallMode∈{prorate,deduct,hourly,none}, shortfallRate>0 only for deduct|hourly}`. `monthly_amount`, `target_orders` and `target_bonus` are NULL.
- Pay is rounded to whole riyals, half up, with a floor of 0.
- An app with any `daily_shifts` rows cannot be switched to hours mode from the UI.
- Non-hours shift apps and hybrid apps keep their current UI and pay exactly.
- No raw Tailwind palette classes; use DESIGN.md tokens. No HeroUI. Bulk `.tsx` edits never go through PowerShell `-replace`.
- New UI strings are added to both Arabic and English, through the existing `tl()` literal catalog or `t()` keys, following the file being edited.
- Run Vitest from `frontend/` in PowerShell (`npx vitest run <paths>`). Run pgTAP via `npm run db:baseline-reset`, then the gate's SQL test step (`npm run db:prepush` locally).

## Review Focus

1. **Typing `9,5` (Arabic comma) or Arabic-Indic digits `٩٫٥` in a cell.** It should be read as 9.5, not rejected. The test goes in Task 5.
2. **Switching the grid's app selector with unsaved edits.** It must warn or keep the edits per app; edits must never be silently dropped or saved to the wrong app. The test goes in Task 6.
3. **An Excel import that has "حاضر" for an hours app without `default_shift_hours`.** The cell is skipped with a warning, never stored as 1. The test goes in Task 5.
4. **An hours app linked to a fixed_monthly scheme.** Pay keeps the day-count formula. The test goes in Task 2 (pgTAP regression).
5. **Reopening the work-type card for an hours app.** It must show "دوام بالساعات" selected with the saved target, not plain "دوام". The test goes in Task 4.

---

### Task 1: Schema migration (batch 1)

**Files:**
- Create: `supabase/migrations/20261211160000_hours_based_shifts_schema.sql`
- Create: `supabase/tests/hours_based_shifts_schema.test.sql`
- Modify: regenerate `supabase/baseline/legacy-migrations.json` and `LEGACY_MIGRATION_MANIFEST.md` with `npm run manifest:legacy-migrations`

**Interfaces:**
- Produces columns `public.apps.track_hours BOOLEAN NOT NULL DEFAULT false`, `monthly_hours_target NUMERIC(6,2)` and `default_shift_hours NUMERIC(4,2)`, plus the constraint `apps_hours_tracking_check`.
- Produces `salary_schemes.scheme_type` with `'hours_target'` allowed, and the `hours_target` branch inside `salary_schemes_contract_rule_check`.

- [ ] **Step 1: Write the pgTAP test.**
  - Wrap the file in BEGIN/ROLLBACK with `plan(9)`.
  - Assertions (`throws_ok` uses SQLSTATE `23514`):
    1. `track_hours=true` on a `work_type='orders'` app → 23514.
    2. `track_hours=true` without `monthly_hours_target` → 23514.
    3. `monthly_hours_target=745` → 23514.
    4. `default_shift_hours=25` → 23514.
    5. A valid hours app (shift, target 260, default 10) inserts (`lives_ok`).
    6. A non-hours app with `monthly_hours_target=260` → 23514.
    7. A valid `hours_target` scheme `{"targetSalary":2100,"extraRate":8,"shortfallMode":"hourly","shortfallRate":6}` inserts.
    8. `hours_target` with `shortfallMode:"deduct"` and no rate → 23514.
    9. `hours_target` with `target_orders=10` → 23514.
- [ ] **Step 2: Write the migration.**
  - `ALTER TABLE public.apps` adds the three columns and `apps_hours_tracking_check`:
    ```
    (NOT track_hours AND monthly_hours_target IS NULL AND default_shift_hours IS NULL)
    OR (track_hours AND work_type='shift' AND monthly_hours_target>0 AND monthly_hours_target<=744
        AND (default_shift_hours IS NULL OR (default_shift_hours>0 AND default_shift_hours<=24)))
    ```
  - Recreate `salary_schemes_scheme_type_check` with five types.
  - Recreate `salary_schemes_contract_rule_check`. Keep the existing `target_salary` and `revenue_share` branches verbatim from `20261209221617` and add a `WHEN 'hours_target'` branch with the same style (jsonb_typeof checks, the key whitelist via `contract_rule - ARRAY[...] = '{}'`, `monthly_amount`/`target_orders`/`target_bonus` IS NULL).
  - The file is one BEGIN/COMMIT with no routines. CONSTRAINT DROP plus ADD COLUMN keep it MEDIUM.
- [ ] **Step 3: Run `npm run db:baseline-reset` and the SQL tests.** Expected: the new test passes 9/9, and `salary_scheme_contract_rules.test.sql` still passes.
- [ ] **Step 4: Regenerate the manifest and commit** with the message `feat(db): hours-tracking columns on apps and hours_target scheme type`.

### Task 2: Hours pay routine (batch 2)

**Files:**
- Create: `supabase/migrations/20261211160100_hours_contract_pay_function.sql`
- Create: `supabase/tests/hours_contract_pay.test.sql`

**Interfaces:**
- Consumes the columns from Task 1.
- Produces `private.calculate_hours_contract_pay(p_hours NUMERIC, p_target NUMERIC, p_rule JSONB) RETURNS NUMERIC`. It is IMMUTABLE, has `search_path=''`, and has all privileges revoked from anon, authenticated and service_role.
- Produces an updated `public.calculate_employee_platform_pay(UUID, TEXT)` with the same signature and grants.

- [ ] **Step 1: Write the pgTAP test.** Guard it with `\if` on `to_regprocedure('private.calculate_hours_contract_pay(numeric,numeric,jsonb)')`, the same pattern as `salary_scheme_contract_rules.test.sql`, so batch 1 can deploy without holding the test back.
  - Routine cases, all with target 260, salary 2100 and extra 8:
    1. 286 h → 2308.
    2. 240 h prorate → 1938.
    3. 240 h deduct, rate 10 → 1900.
    4. 240 h hourly, rate 6 → 1440.
    5. 240 h none → 0.
    6. 0 h hourly → 0.
    7. Deduct floor: 10 h with rate 100 → 0.
    8. Half-up: 260.5 h with extra 1 → 2101 (2100.5 rounded up).
  - No API role can execute the routine.
  - Integration cases build a fixture employee with an hours app, `hours_target` scheme and `daily_shifts`: 20 days × 12 h plus 2 days at −1.
    - Hours app + `hours_target` → `calculate_employee_platform_pay` earnings = 1440.
    - Regression: the same app with `track_hours=false` and a fixed_monthly 2100 scheme → `ROUND(2100/30*20)=1400`. This equals the day formula from `20261210030000`.
    - Regression: an hours app on a fixed_monthly scheme → the same 1400 (Review Focus 4).
- [ ] **Step 2: Write the migration.**
  - Create the routine with the table in the spec (§الحساب).
  - `CREATE OR REPLACE` `calculate_employee_platform_pay`, starting from the exact body in `20261210030000`.
  - Select `a.track_hours, a.monthly_hours_target, s.contract_rule` in the app loop.
  - In the `c_shift` branch, add this before the day formula:
    ```
    IF v_app.track_hours AND v_app.scheme_type='hours_target' THEN
      SELECT COALESCE(SUM(hours_worked) FILTER (WHERE hours_worked>0),0) … ;
      v_app_earnings := private.calculate_hours_contract_pay(v_hours, v_app.monthly_hours_target, v_app.contract_rule);
      v_app_shift_days := <count of days with hours>0>;
    ELSE <existing code unchanged>
    ```
  - Exclude `hours_target` from the order-grouping guards, the same way `target_salary`/`revenue_share` are excluded.
  - Keep REVOKE/GRANT/COMMENT identical.
- [ ] **Step 3: Run baseline-reset and the SQL tests.** Expected: all pass, including the existing contract-rule and payroll pgTAP files.
- [ ] **Step 4: Regenerate the manifest and commit** with the message `feat(db): hours_target pay routine`.

### Task 3: Types, services, helpers

**Files:**
- Modify: `frontend/services/supabase/types.ts` (the apps Row/Insert/Update gets the 3 columns)
- Modify: `frontend/services/types/salaryScheme.ts`
- Modify: `frontend/services/appService.ts` (lines 14, 31, 42 and the update payload)
- Modify: `frontend/services/types/orders.ts`
- Modify: `frontend/shared/lib/workType.ts` + its test
- Modify: `frontend/services/shiftService.ts`
- Modify: `frontend/modules/salaries/types/scheme.ui.types.ts`

**Interfaces:**
- Produces `SchemeType` with `'hours_target'` added.
- Produces `HoursContractRule = { targetSalary:number; extraRate:number; shortfallMode:'prorate'|'deduct'|'hourly'|'none'; shortfallRate?:number }`, and adds it to the `SchemeContractRule` union.
- Produces `AppHoursSettings = { track_hours:boolean; monthly_hours_target:number|null; default_shift_hours:number|null }`. It is spread into `AppData` and `ActiveApp`.
- Produces `isHoursTrackedApp(app: {work_type?:WorkType|null; track_hours?:boolean|null}): boolean`. It is true only for shift with `track_hours`.
- Produces `getWorkTypeLabel(workType, trackHours?)`, which returns `'دوام بالساعات'` for hours apps.
- Produces `appService.updateHoursSettings(id: string, s: AppHoursSettings): Promise<void>`.
- Produces `shiftService.hasAnyForApp(appId: string): Promise<boolean>`.

- [ ] **Step 1: Write failing tests for `isHoursTrackedApp` and `getWorkTypeLabel`.** Cases: shift+track → true; hybrid+track → false; orders → false; label 'دوام بالساعات'.
- [ ] **Step 2: Implement.** Add the 3 columns to both app select strings; `hasAnyForApp` uses `.select('id',{count:'exact',head:true}).eq('app_id',…)`.
- [ ] **Step 3: Run `npx vitest run shared/lib/workType.test.ts` and `npm run typecheck -w frontend`.** Expected: PASS and no type errors.
- [ ] **Step 4: Commit** with the message `feat: hours tracking types and service helpers`.

### Task 4: Apps page — "دوام بالساعات" option

**Files:**
- Modify: `frontend/modules/settings/components/hybridRuleForm.schema.ts` (rename only if needed; keep the export names)
- Modify: `frontend/modules/settings/components/AppWorkTypeSettings.tsx`
- Modify: `frontend/modules/apps/pages/AppSettingsPage.tsx:41-66,144-177`
- Modify: `frontend/modules/apps/components/AppCard.tsx:40-154`
- Test: `frontend/modules/settings/components/AppWorkTypeSettings.test.tsx` (create, or extend the existing one)

**Interfaces:**
- Consumes `isHoursTrackedApp`, `appService.updateHoursSettings` and `shiftService.hasAnyForApp`.
- The form's `workType` enum becomes `'orders'|'shift'|'shift_hours'|'hybrid'` (UI-only value). It adds `monthly_hours_target?: number` (required for `shift_hours`, range 0–744) and `default_shift_hours?: number` (0–24, optional).
- `AppWorkTypeSettings` props add `trackHours: boolean`, `monthlyHoursTarget: number|null` and `defaultShiftHours: number|null`.

- [ ] **Step 1: Write the failing tests.**
  1. The 4th radio "دوام بالساعات" shows the two fields.
  2. Saving with target empty shows the error "تارجت الساعات مطلوب".
  3. Saving 260/10 calls `onWorkTypeChange('shift')`, then `updateHoursSettings(id,{track_hours:true,monthly_hours_target:260,default_shift_hours:10})`.
  4. When `hasAnyForApp` resolves true, saving shows "المنصة عليها دوام مسجّل…" and calls neither.
  5. Rendering with `currentWorkType='shift', trackHours=true, monthlyHoursTarget=260` pre-selects "دوام بالساعات" with 260 (Review Focus 5).
  6. Switching from hours to "دوام" saves `{track_hours:false, null, null}`.
- [ ] **Step 2: Implement.**
  - The `AppCard` select offers the same 4 values. Choosing hours from the card opens the settings card instead of saving, because a target is required.
  - The badge reads `دوام بالساعات · 260 س`.
- [ ] **Step 3: Run the tests and typecheck.** Expected: PASS.
- [ ] **Step 4: Commit** with the message `feat(apps): hours-based shift option with monthly target`.

### Task 5: Hours grid model

**Files:**
- Create: `frontend/modules/orders/lib/hoursGrid.ts`
- Create: `frontend/modules/orders/lib/hoursGrid.test.ts`
- Modify: `frontend/modules/orders/lib/shiftsGrid.ts` (`processImportRows` gets a mode parameter)

**Interfaces:**
- `parseHoursInput(raw: string): number | null` normalizes Arabic-Indic digits and `٫`/`,` to `.`, accepts 0.5–24, rounds to 2 dp, and returns null when the input is invalid.
- `monthHours(grid: ShiftGrid, empId: string, days: number): number` sums the values > 0 only.
- `hoursStatus(hours: number, target: number): { kind: 'ok'|'near'|'far'; remaining: number }`.
- `HOURS_NEAR_THRESHOLD = 30`
- `parseImportCell(value: string, mode: 'attendance'|'hours', defaultHours: number|null): number | null | 'skip-present'`.
- `processImportRows(matrix, dayArr, nameMap, setGrid, mode = 'attendance', defaultHours = null)` returns `{imported, skipped, errors, warnings}`.

- [ ] **Step 1: Write the failing tests.**
  - `parseHoursInput('9.5')` → 9.5, `('٩٫٥')` → 9.5, `('9,5')` → 9.5 (Review Focus 1), `('0')` → null, `('25')` → null, `('abc')` → null.
  - `monthHours` ignores −1/−2.
  - `hoursStatus(260,260)` → ok; `(240,260)` → near with remaining 20; `(229,260)` → far.
  - In hours mode, an import of "حاضر" with defaultHours 10 → 10. With defaultHours null → skipped, plus a warning containing the employee name (Review Focus 3).
  - "إجازة براتب" → −1; a numeric cell "9.5" → 9.5.
  - The existing attendance-mode import tests stay green.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run `npx vitest run modules/orders/lib`.** Expected: PASS.
- [ ] **Step 4: Commit** with the message `feat(orders): hours grid model and import parsing`.

### Task 6: Shifts tab — app selector, hours cell menu, summary

**Files:**
- Create: `frontend/modules/orders/components/HoursCellMenu.tsx`
- Modify: `frontend/modules/orders/components/ShiftsTab.tsx`
- Modify: `frontend/modules/orders/components/ShiftsTabWrapper.tsx`
- Test: `frontend/modules/orders/components/ShiftsTab.hours.test.tsx`
- Test: extend the existing ShiftsTab tests so attendance mode stays unchanged

**Interfaces:**
- Consumes everything in Task 5 and `isHoursTrackedApp`.
- `ShiftsTab` props add `selectedAppId: string` and `onSelectApp(id: string): void`. `apps` is already passed.
- `onSave(rows)` stays the same; the wrapper uses `selectedAppId` instead of the first app.
- The wrapper filters `shifts` by `app_id === selectedAppId` before passing them down. Today the grid mixes all shift apps.
- `HoursCellMenu` props: `{ open, anchor, employeeName, day, value:number|undefined, defaultHours:number|null, onCommit(v:number|null), onClose() }`.
  - Commits use the existing grid semantics: hours > 0, 0 = absent, −1, −2, null = clear.
  - It is built on the existing react-aria Popover/Menu adapter, not a hand-rolled fixed div.

- [ ] **Step 1: Write the failing tests** (hours app fixture, target 260, default 10).
  1. Clicking a cell opens the menu with an hours input.
  2. Typing 7.5 then Enter shows "7.5" in the cell, and the summary reads `…/260`.
  3. Quick button 12 → the cell shows 12.
  4. "حاضر (= 10 س)" → 10. The item is hidden when `defaultShiftHours` is null.
  5. "إجازة براتب" → the cell shows إجازة, and the summary hours are unchanged.
  6. Typing 30 keeps the menu open with an error.
  7. A focused cell plus typing "9" opens the menu prefilled with 9.
  8. Delete clears the cell.
  9. The summary chip reads صالح at ≥260 and "−20" at 240. The counter chips show the counts.
  10. With two shift apps, the selector shows both. Saving after selecting the second calls `replaceMonthForApp(…, secondId, …)`.
  11. Changing the app with unsaved edits shows a confirm dialog (Review Focus 2). Cancel keeps the app and the edits; confirm discards.
  12. A plain shift app renders the old select options (حاضر (1) …) with no hours UI.
- [ ] **Step 2: Implement.**
  - Hours-mode cell display is the number in `text-success`.
  - The summary column is about 178px wide: `hours/target`, a token-coloured bar and a chip.
  - The totals row shows hours.
  - The export header becomes `الساعات` / `الإجازة`, and number cells are exported as numbers.
  - The legend text comes from the mockup.
- [ ] **Step 3: Run the orders component tests and typecheck.** Expected: PASS. Keep the jsdom `press()` gotchas from memory in mind.
- [ ] **Step 4: Commit** with the message `feat(orders): hours entry, per-app save and target summary in shifts tab`.

### Task 7: Salary scheme — hours_target

**Files:**
- Modify: `frontend/modules/salaries/lib/schemeContractPay.ts` + its test
- Modify: `frontend/modules/salaries/components/schemes/schemeForm.schema.ts` + `schemeForm.schema.test.ts`
- Modify: `SchemeFormModal.tsx`, `SchemeContractFields.tsx`, `SchemeContractSummary.tsx`, `ArchivedSchemePreviewDialog.tsx`
- Modify: `frontend/modules/salaries/pages/SalarySchemesPage.tsx` (label and badge for the new type)

**Interfaces:**
- Consumes `HoursContractRule` (Task 3).
- `calculateHoursContractPay(rule: HoursContractRule, hours: number, targetHours: number): number` mirrors the SQL exactly.
- `getSchemeContractRule` returns `HoursContractRule` for `schemeType==='hours_target'`.
- The form `shortfallMode` enum becomes `'prorate'|'deduct'|'hourly'|'none'`. `hourly` and `none` are valid for `hours_target` only.

- [ ] **Step 1: Write the failing tests.**
  - `calculateHoursContractPay` cases are identical to Task 2 Step 1 (286→2308, 240 prorate→1938, deduct10→1900, hourly6→1440, none→0, 260.5/extra1→2101).
  - Schema: `hours_target` without targetSalary → error; `hourly` without shortfallRate → error; `target_salary` with `hourly` → error.
  - Form:
    - Choosing "راتب مقابل ساعات الدوام" shows "سعر الساعة بعد التارجت" and the 4 shortfall options.
    - The preview with 240 hours and the linked app's target 260 under hourly 6 reads 1,440 ر.س.
    - The saved payload has `scheme_type:'hours_target'`, the rule JSON, and `target_orders: null`.
- [ ] **Step 2: Implement.**
  - The preview label is "عدد الساعات للمعاينة". The target comes from the linked app's `monthly_hours_target`, or 260 when there is no link, with a note saying so.
- [ ] **Step 3: Run `npx vitest run modules/salaries` and typecheck.** Expected: PASS.
- [ ] **Step 4: Commit** with the message `feat(salaries): hours_target contract scheme`.

### Task 8: Full verification and PR

- [ ] **Step 1:** Run `npm run lint`, `npm run typecheck -w frontend` and the full `npm run test -w frontend`. Expected: all green.
- [ ] **Step 2:** Run `npm run db:prepush` locally. Expected: LOCAL REPLAY PASS and SQL/RLS PASS, with 2 pending migrations (batch split as above).
- [ ] **Step 3:** Run the app locally (wasla-api + wasla-frontend) and screenshot the apps page option, the shifts tab in hours mode and the scheme dialog. The local app uses the **production DB**: view only, and do not save.
- [ ] **Step 4:** Push the branch and open a PR that describes the 2-batch deploy order. The DB deploys **before** the PR merges, because the frontend selects the new columns.
- [ ] **Step 5 (after user approval): production deploy.**
  1. Batch 1 (MEDIUM, no evidence).
  2. Batch 2 (HIGH, schema-only evidence plus an operatorApproval script the user runs).
  3. Policy, baseline candidate and user approval for each batch, then a final `db:prepush`.
  4. Merge the PR.
