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

---

## Revision 2 (2026-12-08): the competitor's system, in blue

The owner widened the scope: adopt the competitor's whole design system, swapping its
green brand for Wasla blue. This **supersedes** the anti-goal "must not read as a copy"
(the owner accepted the resemblance), the "fonts unchanged" and "sidebar unchanged"
non-goals, and the token values above where they differ. Still excluded: the
competitor's wordmark/logo and Poppins (their logo face), and any feature work.

| Area | Value |
|---|---|
| Primary | Wasla blue `#1e40af`, white label (dark-on-green does not carry to deep blue) |
| Pale primary / primary ink | `#e6eefc` / `#1e3a8a` (their green-50 / green-ink roles) |
| Canvas · surface | `#f2f4f7` · `#ffffff` (their `#F2F5F3` without the green cast) |
| Ink · ink-2 · ink-3 | `#0e1116` · `#5c6470` · `#98a0ab` (ink-3 for non-text only: < 4.5:1) |
| Hairline · soft fill | `#e8ebf0` · `#f0f2f5` |
| Tiles | primary `#e6eefc`, success `#e6f6ea`, warning `#fff1d0`, destructive `#ffe6e6`, info `#e4effc`, neutral `#f0f2f5` |
| Dark | canvas `#0d0f13`, surface `#161a20`, ink `#eef1f5`, ink-2 `#a3aab4`, hairline `#252a32`; tiles: primary `#172447`, success `#16301a`, warning `#2d2512`, destructive `#34191a`, info `#15243a`, neutral `#1e2229` |
| Radius | chip 8 (`--radius-sm`), control 12 (`--radius-md`), card 20 (`--radius-lg`), panel 20 (`--radius-xl`), dialog 24 (`--radius-2xl`) |
| Shadow | unchanged card/hover tokens (already the competitor's two-layer recipe, navy-tinted) |
| Fonts | **Alexandria** (text + headings, `--font-sans`, `--font-display`), **Inter Tight** (figures, `--font-numeric`, `.kpi-value` 800) from Google Fonts; Noto retired |
| Sidebar | white rail 250px, hairline edge; items 38px, radius 12, ink-2 500; active = pale primary fill + primary ink 600; group labels ink-2 12px; collapsed 64px stays |
| Header | white-less (canvas), 56px; search pill white, hairline, radius 999, `Ctrl K` hint |
| Buttons | 42px, radius 12, 600; primary blue; outline white + hairline + card shadow |
| Segmented control | soft-fill track, white active pill radius 9 + 1px shadow |
| Filter chips | radius 8, soft fill, ink-2 500; active pale primary + primary ink 700; label + count |
| KPI tiles | tinted by tone, no icon, label 13px ink-2, figure 38px/800 Inter Tight, caption 12px |
| Tables (standard) | white header, ink-2 12.5px/500, hairline rules, no stripes, rows 52px |
| Tables (dense grids) | orders grid, salaries, employees table keep their compact rows; header restyled the same |
| Empty state | 56px round pale-tone icon, 15px/700 title, 13.5px ink-2 line, CTA button |
| Login side panel | pale primary panel (`--ds-tile-primary`) with ink text, since the rail is no longer blue |

Rollout (replaces "Rollout order" steps 3–4): tokens + fonts + contracts → sidebar/header/
buttons/inputs/chips → tables/KPI tiles/empty states → profile overview + employees list
(filter chips with counts) → page sweep → browser check light/dark, ar/en.
