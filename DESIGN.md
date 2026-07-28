# Design System: Wasla (Delivery Management System)

## 1. Visual Theme & Atmosphere
A highly functional, "Cockpit Dense" (Density 8/10) interface with "Offset Asymmetric" layouts (Variance 5/10) and fluid but snappy spring-physics motion (Motion 5/10). The atmosphere is industrial yet refined—like a modern logistics command center. It prioritizes data density, scanning speed, and operational clarity without feeling cluttered.

## 2. Color Palette & Roles

Color is **semantic, not decorative**. Every colored surface must answer "what does this
color mean?" — a status, a category, a performance tier, or a platform identity. Color
applied for visual interest alone is still banned (§8).

### Structure
- **Canvas Tint** (`#EFF4FA`) — Application background. A faint brand tint, not neutral grey,
  so the space between cards reads as part of the product.
- **Pure Surface** (`#FFFFFF`) — Card, table, container, and **sidebar** fill. Structure is
  carried by the canvas tint sitting between these surfaces, not by shading them differently.
  The sidebar takes its colour from the active item, not from its background.
- **Charcoal Ink** (`#061735`) — Primary text.
- **Muted Steel** (`#64748B` - Slate 500) — Secondary text, descriptions, metadata.
- **Whisper Border** (`#DCE2EB`) — Card borders, 1px structural division lines.

### Semantic roles
Each has a fill, a border, and a text shade. Never use one role's hue for another's meaning.

| Role | Base | Meaning |
|---|---|---|
| **Primary** | `#1f54ad` | CTAs, active nav, focus rings, untiered metrics |
| **Success** | `#16805d` | Approved, paid, on-target, positive delta |
| **Warning** | `#d98b00` | Pending review, approaching limit, expiring |
| **Error** | `#ba1a1a` | Violation, rejected, overdue, negative delta |
| **Info** | `#1f6fd1` | Neutral notice, informational badge |

### Categorical color
- **Platform identity** — read from `apps.brand_color` / `apps.text_color` in the database
  and rendered via `ColorBadge`. **Never hardcode a platform's color in the frontend.**
- **Performance tiers** — emerald / blue / amber / rose, driven by `PerformanceTier`. These
  encode a grade; do not reuse them for non-graded metrics.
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
- **Display / Headers:** `IBM Plex Sans Arabic` (fallback `Tajawal`) — Track-tight, controlled scale, hierarchy established entirely through weight (Semibold/Bold) and color, not massive size.
- **Body:** `IBM Plex Sans Arabic` — Relaxed leading, 65ch max-width, neutral secondary color.
- **Mono (Crucial):** a real monospace stack (`ui-monospace`, `SFMono-Regular`, `Menlo`, `Consolas`) with `IBM Plex Sans Arabic` as the final fallback for mixed Arabic text. Used strictly for all numerical data: salaries, order counts, dates, times, and IDs. Because this is a high-density dashboard, fixed-width digits are mandatory for vertical scanning alignment.
  - Table cells get this for free: `index.css` applies `font-variant-numeric: tabular-nums` to every `th`/`td` globally. Use `font-mono` for numeric data **outside** tables.
- **Banned:** `Inter`, `Times New Roman`, `Georgia`, or any serif fonts. Serif fonts are strictly BANNED in this dashboard environment.

> **Why not `Geist`?** This document originally specified `Geist` / `Geist Mono`. Geist has no Arabic coverage, and this is an Arabic-first product — specifying it would push every Arabic string to an arbitrary system fallback. The implementation correctly used `IBM Plex Sans Arabic` instead; this section was corrected to match reality rather than the code being changed to match a wrong spec. The `Inter` ban is respected.

## 4. Component Stylings
- **Buttons:** Flat, no outer glow. Tactile -1px translate on active/press state. Cobalt Slate fill for primary actions; muted outline/ghost for secondary.
- **Cards & Containers:** Slightly rounded corners (0.75rem). Diffused whisper shadow only on floating elements (dropdowns, modals). For high-density data views, abandon cards entirely in favor of border-top dividers or negative space to separate rows.
- **Inputs & Forms:** Label strictly above the input, error text below. Focus ring in Cobalt Slate. Standardized gap spacing. No floating labels.
- **Loaders:** Skeletal shimmer matching the exact dimensions of the expected layout (e.g., table row skeletons). No circular spinners.
- **Empty States:** Composed, balanced illustrations or wireframes indicating how to populate data (e.g., "No orders yet. Sync platforms to begin."). Not just plain "No data" text.
- **Status Indicators / Badges:** Subtle background tints with high-contrast text. No heavy, oversaturated pills.

## 5. Layout Principles
- **Grid-First Architecture:** Rely on CSS Grid to structure complex dashboards. No flexbox percentage math (`calc(33% - ...)`) hacks.
- **Spatial Zones:** No overlapping elements. Every table, chart, or list occupies its own clear spatial zone. No absolute-positioned content stacking unless for tooltips/popovers.
- **Header / Hero Zones:** Centered headers are BANNED. Use left-aligned titles with inline data summaries or asymmetric split screens (e.g., Title on left, quick stats on right).
- **List / Feature Rows:** The generic "3 equal cards horizontally" is BANNED. Use 2-column zig-zag, asymmetrical 60/40 splits, or dense lists.
- **Containment:** Max-width containment for ultra-wide monitors (e.g., `1600px` centered for main dashboard views). Full-height sections must use `min-h-[100dvh]`.

## 6. Responsive Rules
- **Mobile-First Collapse:** All multi-column layouts must collapse to a single column below `768px`. No exceptions.
- **No Horizontal Scroll:** Horizontal overflow on mobile is a critical failure (except for intentionally scrollable data tables, which must have a visible scroll affordance).
- **Touch Targets:** All interactive elements on mobile must have a minimum `44px` tap target.
- **Typography Scaling:** Headlines scale via `clamp()`. Body text must never go below `1rem`/`14px`.

## 7. Motion & Interaction
- **Spring Physics:** Default motion uses spring physics (`stiffness: 100, damping: 20`) for a premium, weighty feel. No linear easing.
- **Staggered Orchestration:** Never mount dashboard lists instantly. Use cascade delays (waterfall reveals) for table rows and stat cards.
- **Performance:** Animate exclusively via `transform` and `opacity`. Never animate `top`, `left`, `width`, or `height`.
- **Micro-Interactions:** Subtle hover states on table rows (slight background tint change) to aid scanning.

## 8. Anti-Patterns (Strictly Banned)
- **NO emojis anywhere.** Use clean SVGs (e.g., Lucide icons) instead.
- **NO `Inter` font.**
- **NO pure black (`#000000`).**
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
