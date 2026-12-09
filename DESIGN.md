# Design System: Wasla (Delivery Management System)

> This is the implementation spec — it wins over every other design document when they
> disagree. The palette, style direction and density below were generated with the
> `ui-ux-pro-max` skill (`--design-system`) and persisted verbatim at
> [`design-system/wasla/MASTER.md`](design-system/wasla/MASTER.md) for provenance; that
> file also lists the handful of its generic-template defaults (card hover-lift, amber
> CTA buttons, scroll-reveal motion, blurred modals) Wasla deliberately does not use, and
> why. Read this file for what actually ships.

## 1. Visual Theme & Atmosphere — "Dispatch board"
A dense operations back-office for a delivery company, read for numbers and exceptions.
A **neutral grey canvas** carries **soft white working surfaces** — 20px corners, a hairline
and a light navy-tinted shadow — beside a **white rail** (the sidebar) whose current page is
marked by a pale-blue pill. Colour is reserved for actions (Wasla blue) and status; the one
place status tints a whole surface is the **summary tile**, so a row of big figures reads at
a glance. Text is set in Alexandria, figures in Inter Tight. (Revision 2 of the
2026-12-08 redesign: the competitor's system, in Wasla blue.)

## 2. Color Palette & Roles
Colour is **semantic, not decorative** (§8). Values live in `frontend/app/styles/index.css`.
This palette (indigo primary, same ink/surface ladder) replaces the earlier admin-blue
system; every token below is re-tuned to still clear the ratios in §2's Contrast rule.

### Structure (light)
| Token | Value | Role |
|---|---|---|
| `--ds-canvas` | `#f2f4f7` | Page canvas behind every surface |
| `--card` / `--background` / `--ds-surface` | `#ffffff` | Cards, tables, dialogs, inputs |
| `--muted` / `--ds-surface-container` | `#f0f2f5` | Soft fill: segmented-control track, chips, quiet toolbars |
| `--accent` / `--ds-tile-primary` | `#e6eefc` | Pale primary: hover, selected rows, active rail item, active chip |
| `--accent-foreground` | `#1e3a8a` | Primary ink on the pale primary fill |
| `--border` / `--ds-border` | `#e8ebf0` | Hairline dividers and card edges |
| `--ds-border-strong` | `#cdd4df` | Outline buttons, table header rule, hover edges |
| `--input` / `--ds-field-border` | `#7b89a3` | Empty-field outlines only (3.53:1, WCAG 1.4.11) |
| `--foreground` | `#0e1116` | Primary ink (18.9:1) — never pure black |
| `--muted-foreground` | `#5c6470` | Secondary ink: labels, meta, descriptions (6:1 on white, 5:1 on tiles) |
| `--ds-on-surface-faint` | `#98a0ab` | Ink-3: icons and rules only, never text (< 4.5:1) |
| `--placeholder-foreground` | ~`#667085` | Hints and placeholders (4.7:1) |
| `--primary` | `#1e40af` | Primary actions, focus rings, links |
| `--sidebar-background` | `#ffffff` | The white rail (the dark surface in dark mode); rows in secondary ink, `--sidebar-active` `#e6eefc` + `--sidebar-active-foreground` `#1e3a8a` mark the current page |

Legacy `text-gray-*` / `bg-gray-*` map onto these ink steps and surfaces (tailwind.config.js),
so secondary text and quiet fills are no longer flattened to black and white.

### Semantic roles
| Role | Base (fill) | Text shade | Meaning |
|---|---|---|---|
| **Primary** | `#1e40af` | `#1e40af` | CTAs, active states, untiered metrics |
| **Success** | `#1e9e5a` | `#0c6b3c` | Approved, paid, on-target, positive delta |
| **Warning** | `#d97706` | `#8a4b00` | Pending, approaching limit, expiring |
| **Error** | `#dc2626` | `#dc2626` | Violation, rejected, overdue, negative delta |
| **Info** | `#0284c7` | `#0c5a86` | Neutral notice |

Tone appears in **icon chips, badges, deltas, selected rings and summary tiles**. A summary
tile (`.summary-tone-card` / `SummaryMetricCard`) takes its tone's pale tile token as its
background; every other card stays white.

| Tile token | Light | Dark |
|---|---|---|
| `--ds-tile-primary` | `#e6eefc` | `#172447` |
| `--ds-tile-success` | `#e6f6ea` | `#16301a` |
| `--ds-tile-warning` | `#fff1d0` | `#2d2512` |
| `--ds-tile-destructive` | `#ffe6e6` | `#34191a` |
| `--ds-tile-info` | `#e4effc` | `#15243a` |
| `--ds-tile-neutral` | `#f0f2f5` | `#1e2229` |

Dark structure: canvas `#0d0f13`, surface `#161a20`, ink `#eef1f5`, secondary ink
`#a3aab4`, hairline `#252a32`.

Primary and secondary ink clear 4.5:1 on every tile in both themes (`contrastContract.test.ts`).

### Categorical color
- **Platform identity** — from `apps.brand_color` / `apps.text_color`; never hardcoded.
- **Performance tiers** — success / primary / warning / destructive via `tierTone`.
- **Charts** — `--chart-1` … `--chart-5` only.

### Contrast
Text-on-colour pairs clear WCAG AA (4.5:1); `contrastContract.test.ts` checks the ink
steps on cards and canvas in both themes, and the rail labels on the rail.

## 3. Typography Rules
- **Text face: Alexandria** (400–800). Every letter — prose, labels, table cells, inputs,
  headings. `--font-sans`, `--font-display` (`.page-title`, `font-display`) and the inline
  stack `LanguageContext` sets on `<html>` (`var(--font-sans)`) all lead with it.
- **Figure face: Inter Tight** (500–800), via `--font-numeric`, `font-numeric`, `font-mono`,
  `.tabular-nums`, `.data-table-numeric` and `.kpi-value` (800). Alexandria sits directly
  behind it, so Arabic inside a figure run still renders.
- Scale: 12 (meta) · 12.5 (table headers) · 13.5–14 (cells, labels) · 15 (body, card titles
  700) · 22–26 (page title 700, `clamp`) · 38 (KPI figure 800).
- Print documents (salary slips, statements, reports) keep their own Noto print stack for
  now; they load fonts into a separate document.
- Retired: Noto Sans Arabic / Noto Kufi Arabic in the app shell, IBM Plex Sans Arabic,
  Readex Pro, Tajawal, the Inter digit subset, and Poppins (`interNumerals.test.ts` and
  `typographyContract.test.ts` guard against any of them returning).
- **Banned:** serif faces.

## 4. Component Stylings
- **Corners:** 8px chips (`--radius-sm`), 12px controls (`--radius-md`, `rounded-lg`), 20px
  cards (`--radius-lg`, `rounded-xl`), 20px large panels (`--radius-xl`), 24px dialogs
  (`--radius-2xl`). `surfaceTokensContract.test.ts` pins the scale.
- **Cards:** white, 1px `--border`, 20px radius, `--shadow-card` (`shadow-card`): a soft
  navy-tinted shadow in light mode, none in dark mode (dark surfaces separate by hairline).
  Clickable cards swap to `--shadow-card-hover` and `--ds-border-strong` on hover — the
  shadow deepens, the card never moves.
- **KPI / summary tiles:** the tile is tinted by its tone (`--ds-tile-*`), borderless and
  shadowless, padded 18px × 20px; no icon. Read top to bottom: a 13px secondary label, the
  figure in `.kpi-value` (Inter Tight 800, 38px; 32px below `sm`), then a 12px caption. A tile that is a filter shows its selected
  state as a 2px inset ring in the tone colour. A tile with no semantic tone (a platform
  colour) stays a white card. No coloured top bars.
- **Buttons:** 42px, 12px corners, 600. Primary = solid blue; outline = white with a
  `--border` hairline and the card shadow (a button is identified by its label, so it does
  not need the field outline); ghost =
  no chrome. Semibold labels. Pressed state moves 1px; nothing scales. In dark mode the
  filled primary and destructive buttons carry a navy label (`222 47% 11%`), not white:
  their fills stay light enough to read as links and rings on dark surfaces, and white on
  them is only ~3.3:1 where navy clears 5.3:1. `contrastContract.test.ts` holds both themes to 4.5:1.
- **Segmented tabs:** a `--muted` soft-fill track with no border; the active tab is a
  white 9px pill with a 1px soft shadow, 13px, full ink 600; the rest secondary ink 500.
- **Filter chips (`FilterChips`):** 8px corners, label + count; selected = `--accent` fill
  with `--accent-foreground` 700, the rest `--muted` with secondary ink 500.
- **Inputs:** text fields 42px, select triggers 38px; label above, error below;
  `--ds-field-border` outline. The header search is a white pill with a hairline and a
  `Ctrl K` hint.
- **Empty states (`TableStatusPanel`):** a 56px round icon on the pale tone
  (`--ds-tile-primary`, or `--ds-tile-destructive` for errors), a 15px bold title, one
  13.5px secondary line, and a primary call to action (an outline retry for errors).
- **Tables:** a white header row (`--ds-table-header-bg`) in secondary ink
  (`--ds-table-header-text`, `#5c6470`), 12.5px / 500, ruled by the card hairline
  (`--ds-table-header-rule`); cells 13.5px. Column filter triggers sit beside their label, never pinned to the cell edge; cells **start-aligned** by default (figures/actions
  opt into `text-center` / `.data-table-numeric`, on the `th` and its `td`s alike — a header always
  takes its column's alignment; a centred header with a sort/filter control wraps label + control in
  `.th-centered-control` so the control does not pull the label off-centre; `dir="ltr"` goes on the
  value's span, never the cell, or it flips the cell's start edge); row hover `--ds-hover-surface`.
  Standard tables: 52px rows (`--table-row-height`), 48px header, no stripes. Dense grids
  (`.dense-grid-table`, the employees table, salaries) keep compact rows
  (`--table-row-height-dense` 40px, employees 36px, salaries 42px) and stripe even rows
  `--ds-table-stripe` so a long row stays traceable.
- **Table geometry:** each table owns its layout, minimum width, and column widths; shell
  selectors must not override these. Employee and vehicle inventories and communications
  use fixed column layouts. Compact numeric columns size to their content instead of
  inheriting a blanket minimum width. Keep status badges on one line and contain long
  identity values within their column, preserving access to the full record.
  Tables fill their available surface when space permits. Keep fixed-format columns
  compact and let names, descriptions, and change summaries absorb spare width.
  Employee tables retain explicit column widths with the available surface as a minimum.
  Long employee column labels may wrap. Activity logs retain columns on wide screens.
  Table headers and rows keep a 16px logical start inset at the outer edge (right in RTL),
  independently of compact spacing between internal columns.
- **Floating layers** (menus, popovers, dialogs) take the deeper `shadow-float`. Ad-hoc
  `shadow`, `shadow-md|lg|xl` utilities are flattened inside the content shell; `shadow-sm`
  resolves to the card shadow.
- **Exception — orders grid pinned columns:** `OrdersGridTable` pins its sequence and rider
  columns (`sticky`, `border-e-2 border-border`) and gives them a soft one-sided edge shadow
  (`shadow-[4px_0_12px_-2px …]`, navy-tinted, never black). It is not a surface shadow: the
  columns sit over horizontally scrolling day cells, and the hairline alone does not tell the
  reader that content is sliding underneath. Scoped to those pinned cells only; no other table
  or surface takes it.
- **Loaders:** skeletons matching the layout; spinners only inside the control that is busy.
- **Badges:** tinted fill, darker text, 6px radius, semibold.

## 4a. App shell
- **Rail:** white, 250px (64px collapsed), edged by a hairline on the content side. Rows are
  38px with 12px corners in secondary ink 500; the current page is a pale-primary pill with
  primary ink 600, no edge bar. The fallback brand mark is a primary-blue tile. Group
  headers are quiet secondary labels.
- **Login:** a fixed charcoal backdrop (`.login-shell`, `--login-backdrop` `#23272f`) in
  both themes. From `lg`, a band of rounded tiles (14px corners, tints of the dark-theme
  primary at 10 / 18 / 34%) fills the end side in staggered columns and fades toward the
  centre. Centred over it: the brand mark (64px, light-blue tile with navy route, or the
  uploaded logo on a white tile) on a soft radial glow, the project name in the display
  face, the subtitle in `--login-ink-muted` (7:1), and a thin primary accent bar that runs
  as an indeterminate progress bar while sign-in is pending. Below that, the form card
  (440px, `bg-card`, 24px corners, `shadow-float`) follows the theme and holds the title,
  theme and language toggles, fields and submit. Below `lg` the band is hidden. The page
  never shows live figures: nothing on it may expose data before sign-in.
  This screen is the **only** sanctioned exception to §5's centred-header rule and §8's
  bans on glow, gradient and decorative colour; every rule applies everywhere else.
- **Header:** one 56px canvas-coloured row on desktop over a `--border` hairline — search on the start side; month, alerts,
  theme, language and user on the end side. Below `lg`: brand row, then search and month
  side by side. Pages title themselves; the header carries no breadcrumb.

## 5. Layout Principles
- **Grid-First Architecture:** Rely on CSS Grid to structure complex dashboards. No flexbox percentage math (`calc(33% - ...)`) hacks.
- **Spatial Zones:** No overlapping elements. Every table, chart, or list occupies its own clear spatial zone. No absolute-positioned content stacking unless for tooltips/popovers.
- **Header / Hero Zones:** Centered headers are BANNED. Use left-aligned titles with inline data summaries or asymmetric split screens (e.g., Title on left, quick stats on right).
- **List / Feature Rows:** The generic "3 equal cards horizontally" is BANNED. Use 2-column zig-zag, asymmetrical 60/40 splits, or dense lists.
- **Containment:** Max-width containment for ultra-wide monitors: `1400px` centered (the `container` utility from the `2xl` breakpoint). Full-height sections must use `min-h-[100dvh]`.

## 6. Responsive Rules
- **Mobile-First Collapse:** All multi-column layouts must collapse to a single column below `768px`. No exceptions.
- **No Horizontal Scroll:** Horizontal overflow on mobile is a critical failure (except for intentionally scrollable data tables, which must have a visible scroll affordance).
- **Touch Targets:** All interactive elements on mobile must have a minimum `44px` tap target. Shared controls keep their compact desktop size and grow the hit area on coarse pointers (`pointer: coarse`) or below `md` (with `min-h-11`/`min-w-11` or an invisible `::after` hit area), so dense desktop tables are unaffected.
- **Typography Scaling:** Headlines scale via `clamp()`. Body text, labels and input text must never go below `14px` (`0.875rem`, `text-sm`). Note that `1rem` is 16px here and is *not* the floor; body copy itself renders at 15px (`--text-md`).
  - *Exception: `12px` (`text-xs`, `0.75rem`)* is allowed only for captions, badges/chips and table meta (secondary lines under a cell value, counters, timestamps). Nothing goes below 12px: arbitrary `text-[8px]` to `text-[11px]` are banned.

## 7. Motion & Interaction
- Motion answers an action (open, expand, press) and stays short (100–200ms, ease-out).
- A route change cross-fades in 140ms; nothing slides in.
- Surfaces never move: no hover lifts, scale-ups or glows on cards, icons or avatars. A
  clickable card answers hover by deepening its shadow (`box-shadow`, 150ms) only.
- Animate only `transform` / `opacity`; name transitioned properties; `transition-all` is banned.
- Row hover is a background tint. Reduced-motion collapses everything (index.css).

## 8. Anti-Patterns (Strictly Banned)
- **NO emojis anywhere.** Use clean SVGs (e.g., Lucide icons) instead.
- **NO extra typefaces.** Alexandria for text, Inter Tight for figures — see §3.
- **NO shadows beyond the token set** (`--shadow-card`, `--shadow-card-hover`, `--shadow-float`,
  and the orders-grid pinned-column edge, §4). **NO tinted backgrounds except summary tiles**
  mapped to a semantic tone (§2). **NO gradient washes.**
  *Exception:* the sign-in screen's charcoal backdrop, tile band, faded band edge and the
  glow behind the brand mark (§4a). They live in `.login-*` classes and nowhere else.
- **NO pure black (`#000000`) surfaces.** Black is allowed only as the text ink defined in §2; it is banned as a background, surface, overlay fill or shadow colour.
- **NO neon/outer glow shadows.**
- **NO oversaturated accents.** Fills are tints; text is the darkest shade of the same
  family. Never a saturated base color as a large background fill.
- **NO decorative color.** Every colored surface must map to a semantic role, a category, or
  a tier per §2. Color to "make it look nicer" is a review failure.
- **NO hardcoded platform colors** in the frontend — they come from `apps.brand_color`.
- **NO custom mouse cursors.**
- **NO generic names** in mockups (avoid "John Doe", "Acme"). Use realistic delivery names (e.g., "Ahmad Al-Sayed", "HungerStation").
- **NO fake round numbers.** Use realistic data (`SAR 4,250.50`, `142 Orders`).
- **NO overlapping elements** — clean spatial separation always.
- **NO AI copywriting clichés** ("Elevate", "Seamless", "Unleash"). Use direct, functional copy ("Manage Orders", "Calculate Salaries").
