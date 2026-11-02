# Graph Report - skills-audit-52753a  (2026-11-02)

## Corpus Check
- 1810 files · ~2,406,280 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 13802 nodes · 29128 edges · 1164 communities (903 shown, 261 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 385 edges (avg confidence: 0.66)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `d8972d44`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## God Nodes (most connected - your core abstractions)
1. `useTl()` - 199 edges
2. `getErrorMessage()` - 175 edges
3. `Button` - 174 edges
4. `cn()` - 167 edges
5. `logError()` - 154 edges
6. `useLanguage()` - 132 edges
7. `useToast()` - 117 edges
8. `useAuthQueryGate()` - 95 edges
9. `formatCurrency()` - 89 edges
10. `Tl` - 85 edges

## Surprising Connections (you probably didn't know these)
- `inPageAudit()` --indirect_call--> `el()`  [INFERRED]
  frontend/e2e/ui-review/inPageAudit.ts → .agents/skills/impeccable/scripts/live-browser.js
- `buildSveltePropValuesV2()` --indirect_call--> `t()`  [INFERRED]
  .agents/skills/impeccable/scripts/live-browser.js → frontend/modules/settings/components/ProjectSettings.tsx
- `UndoProvider()` --indirect_call--> `handleKeyDown()`  [INFERRED]
  frontend/shared/context/UndoContext.tsx → .agents/skills/impeccable/scripts/live-browser.js
- `hideCaptureChromeForShaderProxy()` --indirect_call--> `resolve()`  [INFERRED]
  .agents/skills/impeccable/scripts/live-browser.js → .design/system-audit/remediation-tools/frontend-loader.mjs
- `renderTypeTiles()` --indirect_call--> `t()`  [INFERRED]
  .agents/skills/impeccable/scripts/live-browser.js → frontend/modules/settings/components/ProjectSettings.tsx

## Import Cycles
- None detected.

## Knowledge Gaps
- **5052 isolated node(s):** `deploy-codex.sh script`, `deploy.sh script`, `idea-refine.sh script`, `fs`, `path` (+5047 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **261 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `t()` connect `ProjectSettings.tsx` to `lib/render-report.mjs`, `resolveLiveInjectionAnchor`, `live-browser.js`, `SalarySchemesPage.tsx`, `modern-screenshot.umd.js`, `useAuthQueryGate`, `useViolationTable.ts`, `formatCurrency`, `SalarySlipTelegramSendPanel.tsx`, `support-topics.mjs`, `useMonthSummaryTab.ts`, `sanitizers/index.mjs`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **Why does `k()` connect `modern-screenshot.umd.js` to `vercel.mjs`, `live-browser.js`, `cn`, `v`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **Why does `main()` connect `vercel.mjs` to `modern-screenshot.umd.js`, `framework-support.mjs`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **What connects `deploy-codex.sh script`, `deploy.sh script`, `idea-refine.sh script` to the rest of the system?**
  _5052 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `button.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.041407035175879396 - nodes in this community are weakly interconnected._
- **Should `telegramService.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.02324234904880066 - nodes in this community are weakly interconnected._
- **Should `domains/telegram.js` be split into smaller, more focused modules?**
  _Cohesion score 0.030686517783291976 - nodes in this community are weakly interconnected._