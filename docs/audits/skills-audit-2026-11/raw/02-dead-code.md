# 02 — Dead code (knip + fallow)

Date: 2026-11-02 · Report mode only. No `--fix` or `fix` was run.

## Tool notes

- **knip 6 did not run.** Windows Application Control blocked its native binding
  (`@oxc-parser/binding-win32-x64-msvc/parser.win32-x64-msvc.node`: "An Application Control policy
  has blocked this file"). knip **5** was used instead with the same config, `docs/audits/knip.audit.json`.
  Its schema targets v6, so some of the "unused files" and devDependency hits are false positives (see below).
- **fallow 3.38.1** ran through `npx`. Commands: `dead-code`, `dupes`, `architecture`,
  `health --hotspots --targets`, `health --complexity`, and `audit --base <root-commit>` to pull
  the full-tree styling analysis. The repo has no fallow config, so it ran on defaults.
- Raw files: `knip-default.txt`, `knip-production.txt`, `fallow-styling-summary.txt`.
  The full fallow JSON (~4MB) was not committed.

## Totals

| Metric | knip (default) | knip (--production) | fallow dead-code |
|---|---:|---:|---:|
| Unused files | 17 | 6 | 14 |
| Unused exports | 166 | 391 | 164 |
| Unused types | 3 | 4 | 75 |
| Circular deps | — | — | **14** |
| Duplicate exports | 2 | 2 | 4 |

fallow health: maintainability avg **89.2**, dead exports 8.9%, dead files 1.1%, duplication **2.96%**
(4,128 duplicated lines in 159 clone groups), 29.5 functions over 60 lines per 1k.
Styling health **78.4 (B)**.

## Findings with high confidence

### D-1 — 14 circular dependencies, 13 of them in Telegram (High)
fallow `architecture`. graphify said "none detected" because it does not follow `await import()`.
- **Static (a real cycle):** `server/lib/telegramFuelImport.js:3` ↔ `server/lib/telegramWebhook.js:22`.
- Dynamic cycles broken with `await import()` as a workaround: `server/lib/domains/telegram.js:1491,1568,1572`
  → `telegram/controlCenter.js` → `telegram/simulator.js` → `telegramRiderSelfService.js` →
  `domains/telegramCampaigns.js` → back to `domains/telegram.js`; `telegramRiderSelfService.js:1749`
  ↔ `telegramWebhook.js:7`; `telegram/operations.js:70` → `telegramRiderSelfService.js`.
- Frontend: `shared/hooks/usePermissions.ts:9` ↔ `shared/lib/effectivePermissions.ts:9`. The lib imports
  `DEFAULT_PERMISSIONS` and the `AppRole` type from the hook. Move those constants and types into `shared/constants` or `shared/lib`.
→ The same root cause as S-1 (Telegram has no single module): shared helpers (`riyadhDate`, `callTelegramBotEnvelope`)
  sit inside large files that import each other.

### D-2 — Orphan files (Medium; check before deleting)
- `frontend/modules/maintenance/lib/maintenanceStoredLabels.ts`: no imports at all, not even from tests (all three tools agree).
- `frontend/shared/components/ui/bento-grid.tsx`: used only by tests (`--production`). Already noted in CODE_HEALTH.
- `frontend/app/styles/testHelpers.ts`, `frontend/shared/test/authedQuerySetup.tsx`: test helpers; not a problem.
- `scripts/profile-login.mjs` and `scripts/database/fix_*.js` / `generate_rls*.js`: historical tools.
  CODE_HEALTH.md says "do not delete automatically". Leave them.
- `scripts/database/*.test.mjs` (5 files) are reported unused because `npm run test:*` does not include them
  (`acl-remediation.test.mjs`, `create-schema-only-evidence.test.mjs`, `prepush-pending-attribution.test.mjs`,
  `schema-only-recovery.test.mjs`, `validate-backup-restore.test.mjs`) → **tests that never run**. Confirm whether CI runs them.

### D-3 — Dependencies (Medium)
- `express-rate-limit` is used in `api/_requestGuard.js:3` but declared only in `server/package.json`.
  It works through workspace hoisting, but the Vercel function in the root depends on a package the root never declares.
- `@tanstack/query-core` is used in `server/lib/api-tests/dataApiRetryBudget.test.js:4` and is not declared.
- `exceljs` is unlisted per fallow (the root declares it in `dependencies` and the frontend uses it). Check which workspace imports it.
- Root `package.json:14-16`: `postcss`, `tailwind-merge`, `tailwindcss` as devDependencies in the root, duplicating
  the frontend. Not used from the root.
- False positives: `tailwindcss-animate` and `tailwindcss-react-aria-components` are used in `frontend/tailwind.config.js:1-2`.
  `@supabase/supabase-js` in server is a known open item in CODE_HEALTH.
- fallow: `unused_dependency_overrides: 1`, an override in `package.json` that no longer applies.

### D-4 — Unused exports in production (Low–Medium)
These are the targets fallow ranks highest, by "dead surface" share per file:
- `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:22-49`: 11 exports, 92% dead.
- `frontend/modules/employees/components/table/EmployeeTableFilters.tsx:21-188`: 7 exports, 88% dead.
- `server/lib/telegram/controlCenter.js:194-246` (5), `server/lib/telegram/operations.js:61-139` (3),
  `server/lib/telegram/executive.js:54,119` (2).
- `frontend/shared/components/ui/date-picker-range.tsx:32-61`: 5 date helpers exported only for tests.
- Internals exported for tests: `telegramRiderInternals` (`server/lib/telegramRiderSelfService.js:1637`),
  `telegramFuelImportInternals` (`server/lib/telegramFuelImport.js:438`).
- Duplicate exports: `ErrorBoundary|default` (`shared/components/ErrorBoundary.tsx`),
  `loadExcelJS|loadXlsx` (`shared/lib/xlsx.ts`), plus `AppRole`, `BestEmployeeResponse`, `employeeCitySummary`, `getDaysInMonth`.
- Unused class member: `resetTimer` (`frontend/shared/lib/session/sessionManager.ts:106`).

### D-5 — Duplication (Low–Medium)
- The bulk-delete pattern is repeated 8 times: `frontend/services/bulkDeleteService.ts:8-60` (3×),
  `orderService.ts:113-358` (4×), `shiftService.ts:113-124`. A strong candidate for one helper.
- The same normalisation function appears in 7 files: `employees/lib/employeeArabicTemplateImport.ts:52`,
  `employees/lib/employeeUtils.ts:21`, `services/orderService.ts:79`, `shared/lib/chunkLoadRecovery.ts:5`,
  `shared/lib/employeeTierExcel.ts:77`, `shared/lib/salaryValidation.ts:4`, `shared/lib/text.ts:9`.
- `orders/lib/riderBatchReport.ts:86-107` ≈ `violations/lib/violationNoticeReport.ts:80-101`.
- `salaries/components/SalaryTableFooter.tsx:34-50` ≈ `SalaryTableHeader.tsx:40-51`.
- `supabase/types.ts` is generated; ignore it.

### D-6 — Complexity hotspots (High for the first, Medium for the rest)
| Function | cyc | cog | LOC |
|---|---:|---:|---:|
| `processTelegramUpdate` — `server/lib/telegramWebhook.js:497` | **111** | **159** | 419 |
| `mapRpcToDashboardResponse` — `frontend/services/performanceService.ts:228` | 77 | 48 | 182 |
| `buildEmployeeDefaultValues` — `employees/components/add-modal/addEmployee.utils.tsx:209` | 59 | 31 | 40 |
| `SalaryRowCells` — `salaries/components/SalaryRowCells.tsx:66` | 55 | 67 | 219 |
| `buildEmployeeSalaryRow` — `salaries/lib/salaryDomain.ts:482` | 49 | 31 | 179 |
| `executeTelegramAction` — `server/lib/domains/telegram.js:1470` | 38 | 39 | 107 |
| `VehicleFormModal` — `vehicles/components/VehicleFormModal.tsx:71` | 35 | 34 | 284 |
| `SalaryTableHeader` — `salaries/components/SalaryTableHeader.tsx:21` | 34 | 37 | 116 |

Hotspots by churn × complexity: `salaries/components/SalaryTable.tsx` (46 commits),
`maintenance/components/VehicleReportsTab.tsx` (49), `alerts/pages/AlertsPage.tsx` (42),
`finance/pages/FinancePage.tsx`, `employees/components/table/EmployeeTableRenderers.tsx`, `salaries/lib/salaryDomain.ts`.

### D-7 — Styling and design-token drift (fallow styling, Medium)
328 findings: 215 one-off Tailwind arbitrary values, 43 complex selectors, 22 `!important` density hits,
41 unreferenced CSS classes, 5 raw values.
- **Arbitrary values that should become tokens**, by use count: `border-[var(--ds-field-border)]` ×18,
  `bg-[var(--ds-field-bg)]` ×16, `min-h-[22px]` ×13, `max-h-[90vh]` ×12, `h-[38px]` ×10.
  The first two already exist as CSS variables, so they only need mapping in `tailwind.config.js`
  (e.g. `border-field` / `bg-field`).
- **Shadows on surfaces:** `frontend/modules/orders/components/OrdersGridTable.tsx:141,203,307`
  `shadow-[4px_0_12px_-2px_rgba(...)]` on the sticky columns. DESIGN.md §4/§8: "Floating layers are the only things with a shadow".
  This is arguably a scroll affordance, but it needs an explicit exemption in DESIGN.md or a hairline in its place.
- **Dead CSS** in `frontend/app/styles/components.css`: `.glass-card` (556), `.ambient-glow-orb` (583),
  `.card-lift` (677), `bg-noise`, `metric-card`, `ds-btn*` and ~35 more classes with no reference in the code.
  Remnants of the old design (glass/glow are banned by §8). Excluding `no-print`/`print-*`, which the print templates use as strings.
- `components.css` holds 44 `!important` declarations out of 344, plus 28 empty rules.
- 57 of the 109 CSS custom properties are never referenced, and 2 are referenced but never defined.
- Font sizes are written in rem + pt + px (pt in the print template).
