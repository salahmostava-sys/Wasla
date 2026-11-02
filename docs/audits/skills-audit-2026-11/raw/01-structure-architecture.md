# 01 — Structure and architecture (graphify + codebase-design)

Date: 2026-11-02 · Commit: `d8972d44` · Audit only, no code changed.

## Skills run

| Skill | Status | Note |
|---|---|---|
| `graphify` | Ran | `python -m graphify update . --force`, AST only (no LLM, no API key). Graph output lives in the git-ignored `graphify-out/` folder; the excerpt is in `graphify-GRAPH_REPORT-excerpt.md` |
| `improve-codebase-architecture` | **Not run** | Its SKILL.md has `disable-model-invocation: true`, so the Skill tool refuses it. The user has to run `/improve-codebase-architecture` themselves. Its workflow was not reproduced by hand |
| `codebase-design` | Ran | Its vocabulary (module / interface / depth / seam / adapter / locality) and the deletion test were applied to the candidates below |

## Graph summary (graphify)

- 1,810 code files were extracted. 13,802 nodes, 29,128 edges, 1,164 communities.
- **Import cycles: none detected.**
- God nodes (most connected): `useTl()` 199, `getErrorMessage()` 175, `Button` 174, `cn()` 167,
  `logError()` 154, `useLanguage()` 132, `useToast()` 117, `useAuthQueryGate()` 95, `formatCurrency()` 89.
  These are healthy shared utilities: they are deep and widely reused.
- The "Surprising connections" are **false positives**. They are name collisions (`t()`, `el()`,
  `handleKeyDown()`) between `frontend/` and `.agents/skills/impeccable/scripts/live-browser.js`
  and `.design/system-audit/...`. → `.graphifyignore` does not exclude `.agents/`, `.design/`
  or `supabase/migrations/`, so the graph mixes skill tool code into the app (finding S-7).
- A first attempt through the Python API (`extract` + `build_from_json`) produced a broken
  graph (2,975 dangling edges, 67 edges total). The `graphify update` CLI produced the
  correct one. Worth knowing for anyone driving graphify by hand.

## Hot spots by size (non-test, non-generated)

| Lines | File |
|---:|---|
| 4628 | `frontend/services/supabase/types.ts` (generated; fine) |
| 2047 | `server/lib/telegramRiderSelfService.js` |
| 1885 | `frontend/app/i18n/index.ts` |
| 1659 | `frontend/app/i18n/literalCatalog.ts` (data; fine) |
| 1657 | `server/lib/domains/telegram.js` |
| 1108 | `frontend/modules/salaries/lib/salaryDomain.ts` |
| 1076 | `server/lib/telegramWebhook.js` |
| 1015 | `frontend/services/telegramService.ts` |
| 736 | `frontend/services/salaryService.ts` |
| 699 | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx` |
| 698 | `frontend/modules/violations/hooks/useViolationTable.ts` |
| 696 | `frontend/modules/dashboard/lib/performanceEngine.ts` |
| 685 | `frontend/modules/settings/components/UsersAndPermissions.tsx` |
| 676 | `frontend/modules/advances/pages/AdvancesPage.tsx` |

## Module coupling (frontend/modules, `@modules/<other>/` imports)

| Module | Fan-out | Fan-in |
|---|---:|---:|
| salaries | 0 | **18** |
| settings | **7** | 2 |
| leaves | 1 | 6 |
| advances | 1 | 5 |
| dashboard | 4 | 1 |
| orders | 2 | 4 |
| employees | 1 | 4 |

## Findings (codebase-design vocabulary)

### S-1 — Telegram has no single module: it is spread across three locations (High, locality)
- `server/lib/telegramRiderSelfService.js` (2047 lines), `server/lib/telegramWebhook.js` (1076),
  `server/lib/telegramFuelImport.js`, `server/lib/telegramSettings.js` sit flat in `server/lib/`.
- `server/lib/telegram/*` (router, actors, operations, management, ...) is the newer seam.
- `server/lib/domains/telegram.js` (1657) + `telegramCampaigns.js` + `telegramSalarySlips.js`.
- `frontend/services/telegramService.ts` (1015) is the matching frontend client.
- Fixing a bot behaviour usually touches more than one of these places, so locality is poor. `CODE_HEALTH.md` already
  proposes moving `telegramRiderSelfService.js` to `server/lib/telegram/rider/`.
- **Testing past the interface:** `telegramRiderInternals` (`telegramRiderSelfService.js:1637`)
  exports private helpers so tests can reach them. Per codebase-design, that is a sign the module
  is the wrong shape: the internal seam should become its own small deep module with its own tests.

### S-2 — `salaries` is a god module for the other modules (Medium, coupling)
- 18 imports from other modules. Mostly `salaryQueryKeys` (`@modules/salaries/lib/queryKeys`) used
  for cross-module cache invalidation: `advances/components/ResidencyFinesPanel.tsx:19`,
  `orders/components/ShiftsTabWrapper.tsx:14`, `orders/hooks/useSpreadsheetGrid.ts:22`,
  `settings/pages/SalarySchemesPage.tsx:18`.
- `isAdministrativeJobTitle` from `salaries/lib/salaryUtils` is used in `fuel/types/fuel.types.ts:2`
  and `fuel/hooks/useFuelPage.ts:14`. The concept belongs to employees, not salaries.
- `settings/pages/SalarySchemesPage.tsx` imports 6 things from `salaries` (components, types, lib).
  The page is really part of `salaries`, mounted under settings.
- Suggestion: one seam for invalidation, e.g. `shared/lib/queryKeys` (the folder already exists)
  plus an `invalidatePayroll(queryClient)` that hides which keys are involved. Move
  `isAdministrativeJobTitle` to employees or shared.

### S-3 — Layering inversion: services depend on modules (Medium)
`frontend/services` is supposed to sit under the modules (FRONTEND_ARCHITECTURE.md: "DB access lives in services"), yet:
- `frontend/services/leaveService.ts:14` → `@modules/leaves/types/leave.types`
- `frontend/services/ordersSpreadsheetService.ts:4` → `@modules/orders/types`
- `frontend/services/salaryDraftService.ts:3` → `@modules/salaries/types/salary.types`
- `frontend/services/treasuryService.ts:4` → `@modules/finance/types/treasury`
They are all type imports, so there is no runtime cycle, but the dependency points the wrong way. Fix: move the row/DTO
types to `services/` (or `shared/types`) and have the modules import them from there.

### S-4 — Three shallow permission modules (Low–Medium, shallow)
`services/permissionService.ts` (26 lines), `permissionsService.ts` (45), `userPermissionService.ts` (104).
All three fail the deletion test: their callers would barely change if they were merged. `CODE_HEALTH.md` deferred
merging them because of the `vi.mock` paths. Still open.

### S-5 — Pages and components call services directly (Low, seam)
126 page/component files under `frontend/modules` import `@services/*` directly. The architecture
doc puts the seam in the `modules/*/hooks/use*.ts` hooks. Some of these calls are just types, so
each one needs checking. Hand-written mutations inside pages make it hard to unify
invalidation (see S-2).

### S-6 — The i18n literal module is deep (positive)
`app/i18n/literals.ts`: one small interface (`useTl()` / `tl` / `withLiteralLanguage`) with a whole
catalog behind it, and an Arabic fallback. A good example of a deep module. Keep it as is.
`frontend/app/i18n/index.ts` (1885 lines) is mostly resources and could become data files, but that is low priority.

### S-7 — `.graphifyignore` is incomplete (Low, tooling)
It is missing `.agents/`, `.design/`, `supabase/migrations/` and `graphify-out/`. The graph's
"surprising connections" all come from that noise.
