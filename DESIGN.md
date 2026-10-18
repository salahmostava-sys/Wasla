# Design System: Wasla (Delivery Management System)

## 1. Visual Theme & Atmosphere
A highly functional, "Cockpit Dense" (Density 8/10) interface with "Offset Asymmetric" layouts (Variance 5/10) and fluid but snappy spring-physics motion (Motion 5/10). The atmosphere is industrial yet refined—like a modern logistics command center. It prioritizes data density, scanning speed, and operational clarity without feeling cluttered.

## 2. Color Palette & Roles

Color is **semantic, not decorative**. Every colored surface must answer "what does this
color mean?" — a status, a category, a performance tier, or a platform identity. Color
applied for visual interest alone is still banned (§8).

### Structure
- **Pure White** (`#FFFFFF`) — Application canvas, cards, sidebar, forms and neutral surfaces.
- **Black Ink** (`#000000`) — Primary and secondary copy, descriptions and metadata (`--foreground`, `--muted-foreground`). Use weight and spacing for hierarchy instead of gray text. Black is an *ink* only: it is never a surface, background or shadow colour (§8). Placeholders use `--placeholder-foreground` (`hsl(215 16% 40%)`, 6.10:1).
- **Blue** (`#1f54ad`) — Primary actions, active navigation and table headers. Text on solid blue is white.
- **Whisper Border** (`#DCE2EB`) — Fine structural dividers (decorative; not a control boundary).
- **Field Border** (`#7B89A3`, `--input` / `--ds-field-border`) — Outline of inputs, selects, outline buttons and tab lists. Must clear **3:1** against the field and the surface behind it (WCAG 1.4.11): 3.53:1 on white, 3.80:1 on the dark field.
- Neutral Tailwind text utilities follow the foreground token; pale neutral backgrounds follow the white canvas. Dark mode retains readable light text.

### Semantic roles
Each has a fill, a border, and a text shade. Never use one role's hue for another's meaning.

The fill (`bg-*`, `border-*`, `ring-*`) is the mid-tone base; the text shade (`text-*`) is the
darker member of the same family and clears AA on white and on the role's own tint. Values are
those of `frontend/app/styles/index.css` (the source of truth; mirrored in `docs/DESIGN_TOKENS.md`).

| Role | Base (fill) | Text shade | Meaning |
|---|---|---|---|
| **Primary** | `#1f54ad` | `#1f54ad` (7.24:1) | CTAs, active nav, focus rings, untiered metrics |
| **Success** | `#20975e` | `#0c6a4c` (6.60:1) | Approved, paid, on-target, positive delta |
| **Warning** | `#f59f0a` | `#7a4900` (7.55:1) | Pending review, approaching limit, expiring |
| **Error** | `#ba1a1a` | `#ba1a1a` | Violation, rejected, overdue, negative delta |
| **Info** | `#0da2e7` | `#1457a3` (7.19:1) | Neutral notice, informational badge |

Text on a fill is black for success / warning / info and white for primary / error. In dark mode
the text shades are light (`#7cdeb7`, `#ffd17a`, `#9cc5f7`, >= 9.6:1 on the canvas and cards).

### Categorical color
- **Platform identity** — read from `apps.brand_color` / `apps.text_color` in the database
  and rendered via `ColorBadge`. **Never hardcode a platform's color in the frontend.**
- **Performance tiers** — success / primary / warning / destructive tokens (excellent / good /
  average / weak), driven by `PerformanceTier` through `tierTone` / `tierColorClass` in
  `modules/dashboard/lib/performanceEngine.ts`. These encode a grade; do not reuse them for
  non-graded metrics. Raw palette utilities (`emerald-*`, `rose-*`, …) are not used for them.
- **Charts** — `--chart-1` … `--chart-5` only. Do not invent series colors.

### Contrast
Every text-on-color pair must clear **WCAG AA (4.5:1)**; navigation and status text should
clear **AAA (7:1)** where achievable. Measured values for the sidebar ramp are recorded
inline in `frontend/app/styles/index.css`.

> **Why this replaced "single accent".** This section originally specified one accent
> (`#0284C7` Cobalt Slate) for all CTAs, active states, and focus rings. Two problems. First,
> it was never true in the code — the implemented primary has been `#1f54ad` throughout, and
> success/warning/error/info tokens plus a five-color chart ramp already existed in
> `index.css`. Second, restricting color to CTAs meant a dense operational dashboard — where
> a salary row's status, a platform, and a delta all need to be distinguishable at a glance —
> had to carry that load with text alone. Semantic color does the work faster than reading
> does. The saturation discipline that motivated the original rule is preserved in §8: tints
> for fills, high-contrast shades for text, no neon.

## 3. Typography Rules
- **One text face: `Tajawal`.** Every letter in the product — Arabic and Latin, display and
  body, both language modes, screen and print — is drawn by Tajawal. It is reached from all
  four stacks in `tailwind.config.js`, from `--font-sans` / `--font-ar` / `--font-numeric` in
  `index.css`, and from the print stylesheets. `IBM Plex Sans Arabic` remains loaded strictly
  as the fallback behind it. Nothing opts in; nothing can opt out.
- **Display / Headers:** `Tajawal` — Track-tight, controlled scale, hierarchy established entirely through weight (Semibold/Bold) and color, not massive size.
- **Body:** `Tajawal` — Relaxed leading, 65ch max-width, neutral secondary color.
- **Mono (Crucial):** a real monospace stack (`ui-monospace`, `SFMono-Regular`, `Menlo`, `Consolas`) with `Tajawal` behind it — those faces carry no Arabic, so Latin gets fixed-width glyphs while Arabic falls through to the app's text face rather than an arbitrary system one. Used strictly for all numerical data: salaries, order counts, dates, times, and IDs. Because this is a high-density dashboard, fixed-width digits are mandatory for vertical scanning alignment.
  - Table cells get this for free: `index.css` applies `font-variant-numeric: tabular-nums` to every `th`/`td` globally. Use `font-mono` for numeric data **outside** tables.
- **Numerals — `Inter`, digits only.** Every numeral in the app is drawn by Inter: digits
  are what this dashboard is read for, and Inter's are the clearest available at the sizes
  a dense table uses. It is scoped by construction rather than by convention —
  `index.css` requests it with `text=0123456789`, so Google serves it declaring
  `unicode-range: U+30-39`, and the browser is therefore unable to use it for anything
  but a digit. Inter leads every stack in `tailwind.config.js`; because fallback resolves
  per glyph, Arabic and Latin letters miss it and land on Tajawal untouched. No component
  opts in and none can opt out. `font-variant-numeric: tabular-nums` still supplies the
  fixed-width alignment described above — Inter replaces the *typeface* of numerals, not
  the tabular rule.
  - Adding any letter to that `text=` parameter would hand that letter to Inter across the
    entire app, prose included. `app/styles/interNumerals.test.ts` fails if the subset ever
    stops being exactly the ten digits.

- **Banned:** `Times New Roman`, `Georgia`, or any serif fonts. Serif fonts are strictly BANNED in this dashboard environment.

> **Why `Inter` stopped being banned.** This section previously banned Inter outright,
> alongside the serifs. The ban was about body text — Inter has no Arabic coverage, and an
> app that is majority Arabic gains nothing from a Latin-first UI face. That reasoning never
> applied to numerals, which are the one thing Inter draws better than the alternatives here
> and the one thing this dashboard exists to display. Restricting it to `U+30-39` keeps the
> original concern intact: Inter cannot touch a single letter of Arabic or Latin prose.

> **Why not `Geist`?** This document originally specified `Geist` / `Geist Mono`. Geist has no Arabic coverage, and this is an Arabic-first product — specifying it would push every Arabic string to an arbitrary system fallback. The implementation used `Tajawal` with `IBM Plex Sans Arabic` behind it; this section was corrected to match reality rather than the code being changed to match a wrong spec. The `Inter` ban is respected.

> **Why `Tajawal` and not `IBM Plex Sans Arabic` as the primary?** §3 named IBM Plex first for a
> long time while the code had shipped Tajawal ahead of it since the stacks were written — the
> doc was describing the fallback. Rather than demote the face the whole UI has actually been
> rendering in, the spec was corrected and the remaining holes were closed: `numeric` and `mono`
> never reached Tajawal at all, the English-mode stack on `<html>` omitted it, and no print
> document ever *loaded* it despite every print stylesheet naming it (`@font-face` does not
> cross document boundaries — see `shared/lib/printing.ts`).

## 4. Component Stylings
- **Buttons:** Flat, no outer glow. Tactile -1px translate on active/press state. Cobalt Slate fill for primary actions; muted outline/ghost for secondary.
- **Cards & Containers:** Slightly rounded corners (0.75rem). Diffused whisper shadow only on floating elements (dropdowns, modals). For high-density data views, abandon cards entirely in favor of border-top dividers or negative space to separate rows.
- **Inputs & Forms:** Label strictly above the input, error text below. Focus ring in Cobalt Slate. Standardized gap spacing. No floating labels.
- **Loaders:** Skeletal shimmer matching the exact dimensions of the expected layout (e.g., table row skeletons) — the shared `Skeleton` (HeroUI shimmer, `data-slot="skeleton"`), not `animate-pulse`. Pages, sections and tables never use circular spinners; a table whose request is pending renders skeleton rows, never its "no results" state.
  - *Exception — in-control pending state:* a button, menu item or search field that is executing its own action may swap its icon for a 12–16px spinning icon (`Loader2` / `RefreshCw` with `animate-spin`) for the duration of that action. A skeleton cannot represent "this control is busy", and the spinner occupies the icon slot, so layout does not shift.
- **Empty States:** Composed, balanced illustrations or wireframes indicating how to populate data (e.g., "No orders yet. Sync platforms to begin."). Not just plain "No data" text.
- **Status Indicators / Badges:** Subtle background tints with high-contrast text. No heavy, oversaturated pills.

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
- **Spring Physics:** Default motion uses spring physics (`stiffness: 100, damping: 20`) for a premium, weighty feel. No linear easing.
- **Staggered Orchestration:** Never mount dashboard lists instantly. Use cascade delays (waterfall reveals) for table rows and stat cards.
- **Performance:** Animate exclusively via `transform` and `opacity`. Never animate `top`, `left`, `width`, or `height`. Progress bars render at full width and fill with `transform: scaleX()` from the inline-start edge (`ProgressFill`). Name transitioned properties (`transition-colors`, `transition-[opacity,transform]`); `transition-all` is banned.
- **Micro-Interactions:** Subtle hover states on table rows (slight background tint change) to aid scanning.

## 8. Anti-Patterns (Strictly Banned)
- **NO emojis anywhere.** Use clean SVGs (e.g., Lucide icons) instead.
- **NO `Inter` for text.** Inter is permitted for numerals only, subsetted to `U+30-39` — see §3. Using it for Arabic or Latin prose remains banned.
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
