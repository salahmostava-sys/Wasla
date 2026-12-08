# Soft-surface redesign + rider profile layout — design

Date: 2026-12-08 · Branch: `feat/soft-surface-redesign` · Status: approved in chat

## Intent

The owner reviewed a competing delivery-ops product (onedashi) and wants Wasla to adopt
its softer visual language — rounder corners, a light card shadow, tinted summary
tiles — **app-wide**, while keeping Wasla's own identity (royal-blue primary and rail,
Noto Sans Arabic / Noto Kufi Arabic). Alongside it, the rider profile
(`EmployeeProfile`) takes the competitor's page structure: action header, identity
card, fewer grouped tabs, and a two-row overview grid.

## Goals

- Corners, card shadow and summary-tile tint change everywhere from a handful of
  tokens, not per-file edits.
- `DESIGN.md` and the style contract tests describe and enforce the new rules.
- The rider profile uses the new layout with data Wasla already has.
- Hand-rolled KPI cards move onto the shared `SummaryMetricCard`, so they pick up the
  tile style.

## Non-goals

- No new data or features: custody items, traffic accidents, warnings, clearance
  letters and the other competitor sections are separate later projects. No
  "coming soon" tabs.
- No palette change: primary, semantic colours, sidebar rail, fonts stay.
- No table restyle beyond what the radius/shadow tokens carry (table density contract
  stays as it is).

## Anti-goals

- Wasla must not read as a copy of onedashi: no green brand, no Alexandria/Poppins,
  no copied wordmark or exact token values.
- No contrast regression: every text-on-tile pair clears WCAG AA 4.5:1 in both themes.
- No motion regression: shadows deepen on hover; surfaces still never lift or scale.

## Approaches considered

1. **Token-first, then sweep (chosen).** Change the radius/shadow/tile tokens and the
   few central recipes (`.ds-section`, `.stat-card`, `Card`, `.summary-tone-card`,
   `.ta-table-wrap`), rewrite `DESIGN.md` + contract tests, then migrate pages that
   hand-roll cards. The whole app moves at once and stays consistent.
2. Page-by-page rewrite. Rejected: the app would be half old, half new for weeks, and
   it repeats work the tokens already do.
3. Restyle only the employees pages. Rejected by the owner: one page would differ
   from the rest of the app.

## Tokens (light / dark)

| Token | Now | New |
|---|---|---|
| `--radius-sm` (chips) | 8px | 8px |
| `--radius-md` (controls, `rounded-lg`) | 10px | **12px** |
| `--radius-lg` (cards, `rounded-xl`) | 12px | **16px** |
| `--radius-xl` (large panels, `rounded-2xl`) | 14px | **20px** |
| `--radius-2xl` (dialogs, `rounded-3xl`) | 16px | **24px** |
| `--shadow-card` | — | light: `0 1px 2px rgba(14,24,48,.04), 0 8px 24px rgba(14,24,48,.05)`; dark: `none` |
| `--shadow-card-hover` | — | light: `0 2px 4px rgba(14,24,48,.05), 0 14px 32px rgba(14,24,48,.08)`; dark: `0 0 0 1px var(--ds-border-strong)` |
| `--ds-tile-{primary,success,warning,destructive,info,neutral}` | — | pale tints of each semantic colour (light) and deep low-chroma tints (dark); exact hex chosen so `--foreground` and the `-text` shade clear 4.5:1 on them |

Shadows stay navy-tinted, never black (existing §8 rule). Dark mode separates surfaces
by hairline, not shadow.

## Recipes

- **Card / `.ds-section` / `.stat-card` / `.ta-table-wrap` / `Card`**: white, 1px
  hairline, `--radius-lg`, `box-shadow: var(--shadow-card)`. Clickable cards swap to
  `--shadow-card-hover` and `--ds-border-strong` on hover; no transform.
- **Shadow utilities**: Tailwind `shadow-card` / `shadow-card-hover` resolve to the
  tokens. The `.app-content-shell` neutraliser keeps flattening ad-hoc
  `shadow`, `shadow-md|lg|xl` (and their hover variants) so stray utilities do not
  reintroduce heavy shadows; `shadow-sm` and `shadow-card` map to `--shadow-card`.
- **Summary tile (`.summary-tone-card`)**: background `--ds-tile-<tone>`, no border,
  no shadow, `--radius-lg`. Label in `--muted-foreground`-equivalent ink checked on the
  tile; figure in `.kpi-value`, one step larger than today. Icon chip stays but sits on
  white (`bg-card/70`). Selected (filter) state: 2px inset ring in the tone colour.
- **Floating layers** keep `--shadow-float`.

## Rider profile layout (`EmployeeProfile.tsx`)

```
ملف المندوب                          [واتساب] [تعديل] [كشف حساب] [⋯]
الموظفين › <name>                                  ⋯ = اتصال · تجربة تليجرام
┌ identity card: avatar/photo · name · status badge · app · id · phone ┐
[نظرة عامة | الأداء | المستحقات | الوثائق | المركبة | البيانات]   (segmented)
Overview:
┌ أداء الشهر (lg: 2/3) ───────────────┐ ┌ الوثائق (1/3) ───┐
└─────────────────────────────────────┘ └──────────────────┘
┌ مستحقات الشهر ┐ ┌ المركبة والعهدة ┐ ┌ آخر النشاط ┐
```

- **Header actions**: WhatsApp → `https://wa.me/<normalised phone>`; Call →
  `tel:` (both hidden without a phone). Edit → existing editor (permission-gated).
  Account statement → printable page of salary history + advances, built on the
  existing salary-slip print pipeline. Telegram test moves into the ⋯ menu.
- **Tabs (6)**: Overview; Performance = orders + performance tabs; Dues = salaries +
  advances; Documents; Vehicle = assignment history; Details = basic details + apps.
  The placeholder Attendance tab is removed. Mobile keeps the select fallback.
- **Overview cards**: month performance (orders this month vs last, working days),
  documents (residency / health insurance / licence with status badge + upload link),
  month dues (latest net salary + outstanding advances), vehicle (current assignment),
  latest activity (from the existing activity log for this employee). Each card has an
  empty state.
- Breadcrumb replaces the "back to employees" ghost button; `?employee=` routing stays.

## Rollout order

1. Tokens + recipes + `DESIGN.md` + contract tests (contrast pairs for every tile in
   both themes; typography contract unchanged).
2. Employees list page header/KPI tiles + rider profile layout.
3. Migrate the 14 hand-rolled KPI card sites to `SummaryMetricCard`
   (advances, alerts ×2, dashboard ×2, employees KPIs, fuel, leaves, vehicle report,
   salaries ×2, motorcycle inventory, vehicle assignment).
4. Browser check of each touched page, light and dark; full `vitest` run.

## Left to the builder

- Exact tile hex values (bounded by the contrast tests).
- Whether a hand-rolled KPI site that does not fit `SummaryMetricCard` gets a variant
  or stays bespoke with the tile tokens.
- Activity-log query shape for "latest activity" (reuse `auditService`).
