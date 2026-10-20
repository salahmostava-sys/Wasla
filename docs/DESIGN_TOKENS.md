# Wasla Design System Tokens

**Source of truth:** `frontend/app/styles/index.css` (`:root` and `.dark`). This page mirrors it;
when the two disagree, the code wins and this page is corrected. HeroUI receives the same values
through `frontend/tailwind.heroui.js` (locked by `tailwind.heroui.test.ts`).

**Philosophy:** Cockpit Dense Operational Dashboard (Density 8/10, Variance 5/10)  
**Font Stack:** All text — Arabic & Latin, display & body: `Tajawal` (Fallback: `IBM Plex Sans Arabic`); Numerals: `Inter`, digits-only subset; Tabular/Mono: System Monospace with `Tajawal` behind it for Arabic  
**Base Spacing:** 4px / 8px Grid Scale  

---

## Color Palette & Tokens

### Canvas & Surface Tokens
| CSS Variable | Value (Light) | Value (Dark) | Description |
|---|---|---|---|
| `--background` | `0 0% 100%` (`#FFFFFF`) | `220 20% 7%` (`#0E1115`) | Application canvas — pure white in light mode |
| `--foreground` | `0 0% 0%` (`#000000`) | `210 20% 96%` | Ink. Pure black is the text colour (DESIGN.md §2); it is banned only as a surface/background/shadow (§8) |
| `--card` | `0 0% 100%` (`#FFFFFF`) | `215 25% 11%` (`#151B23`) | Primary container fill (cards, tables, modals) |
| `--popover` | `0 0% 100%` (`#FFFFFF`) | `215 25% 11%` | Popovers, dropdown menus, and tooltips |
| `--muted` | `0 0% 100%` (`#FFFFFF`) | `216 18% 16%` (`#212730`) | Subtle fills. White in light mode: hierarchy comes from borders and weight, not grey tints |
| `--muted-foreground` | `0 0% 0%` (`#000000`) | `214 15% 78%` | Secondary copy (black in light mode — weight/size carry hierarchy) |
| `--placeholder-foreground` | `215 16% 40%` | `214 15% 70%` | Input placeholders (6.10:1 on white) |
| `--border` | `220 24% 89%` (`#DCE2EB`) | `215 20% 24%` (`#313B49`) | Card boundaries, dividers, structural grid lines (decorative, not a control boundary) |
| `--input` / `--ds-field-border` | `218 18% 56%` / `#7B89A3` | `215 16% 47%` / `#65758B` | Outline of inputs, selects, outline buttons, tab lists. **≥ 3:1** (WCAG 1.4.11): 3.53:1 on white; 3.80:1 on the dark field, 3.69:1 on the dark card |

### Semantic Role Tokens
Each role has a **fill** (backgrounds, borders, rings, chart marks) and a **text shade** (`text-*`).
`tailwind.config.js` maps `textColor.success|warning|info` to the `--*-text` variables, so
`text-success` is always the AA shade while `bg-success/10`, `border-success` keep the fill.

| Role | Fill token | Fill (light) | Text token | Text (light) | Text (dark) | Usage |
|---|---|---|---|---|---|---|
| **Primary** | `--primary` | `218 70% 40%` `#1F54AD` | `--primary-text` | `#1F54AD` (7.24:1) | `216 72% 72%` | Main CTAs, active sidebar selection, focus rings |
| **Secondary** | `--secondary` | `215 28% 17%` `#1F2937` | — | — | — | Secondary actions, dark headers |
| **Success** | `--success` | `151 65% 36%` `#20975E` | `--success-text` | `161 80% 23%` `#0C6A4C` (6.60:1) | `156 60% 68%` `#7CDEB7` | Approved, paid, positive delta |
| **Warning** | `--warning` | `38 92% 50%` `#F59F0A` | `--warning-text` | `36 100% 24%` `#7A4900` (7.55:1) | `39 100% 74%` `#FFD17A` | Pending review, approaching limits |
| **Destructive / Error** | `--destructive` | `0 72% 41%` `#B41D1D` | (same) | `#B41D1D` (6.70:1) | `0 70% 55%` | Overdue, violations, destructive actions |
| **Info** | `--info` | `199 89% 48%` `#0DA2E7` | `--info-text` | `212 78% 36%` `#1457A3` (7.19:1) | `213 85% 79%` `#9CC5F7` | Informational notices, secondary counts |

Text on a fill: `--success|warning|info-foreground` is black (5.65 / 9.85 / 7.34:1); white on
`--primary` / `--destructive` (7.24 / 6.70:1). Known gap: white on the **dark** destructive fill is
4.39:1 (fill left unchanged on purpose — see `artifacts/contrast-tokens.mjs`).

Badge text uses `--ds-badge-{success,warning,info,error}-text` (`#0c6b4d`, `#7a4a00`, `#1459a6`,
`#9f1515` light), which are the same family shades as the `--*-text` tokens above.

### Chart Tokens
- `--chart-1`: `218 70% 40%` (`#1F54AD` - Reference Blue)
- `--chart-2`: `152 65% 36%` (`#209760` - Green)
- `--chart-3`: `38 92% 50%` (`#F59F0A` - Amber)
- `--chart-4`: `280 65% 55%` (`#A542D7` - Purple)
- `--chart-5`: `199 89% 48%` (`#0DA2E7` - Sky)

Contrast ratios above are computed by `node artifacts/contrast-tokens.mjs`.

---

## Spacing & Layout Tokens

### Spacing Scale (4px Base Grid)
- `--space-xs`: `0.25rem` (4px)
- `--space-sm`: `0.5rem` (8px)
- `--space-md`: `1.0rem` (16px)
- `--space-lg`: `1.5rem` (24px)
- `--space-xl`: `2.0rem` (32px)

### Control & Table Dimensions
- `--control-height`: `2.375rem` (38px — compact control height on fine pointers). On coarse
  pointers (touch) shared controls grow their hit area to `2.75rem` (44px); see DESIGN.md §6.
- `--table-header-height`: `2.25rem` (36px — dense header)
- `--table-row-height`: `2.25rem` (36px — dense row; specialist tables override, see `tableDensityContract.test.ts`)
- `--page-gutter`: `clamp(1rem, 1.5vw, 1.75rem)`
- Container: `max-width: 1400px` from the `2xl` breakpoint (`@utility container`, `tailwind.config.js`).

### Radius Tokens
| CSS variable | Value | Tailwind class | Use |
|---|---|---|---|
| — | `0.375rem` (6px) | `rounded-sm` | Chips inside dense rows |
| `--radius-sm` | `0.5rem` (8px) | `rounded-md` | Inputs, small buttons |
| `--radius-md` / `--radius` | `0.75rem` (12px) | `rounded-lg` | **Cards** (default; `Card` renders HeroUI `radius="md"` = 0.75rem) |
| `--radius-lg` | `1.0rem` (16px) | `rounded-xl` | Dialogs & modals |
| `--radius-xl` | `1.25rem` (20px) | `rounded-2xl` | Not for cards |
| `--radius-2xl` | `1.5rem` (24px) | `rounded-3xl` | Not for cards |
| — | `9999px` | `rounded-full` | Pills & avatars |

Note the offset: the project's `rounded-lg` is the 0.75rem card radius (Tailwind's stock
`rounded-xl` value), because `tailwind.config.js` maps each class to the next CSS variable.

---

## Typography Ramp

| Role | Font Family | Size | Weight | Line Height |
|---|---|---|---|---|
| **Display / H1** | `Tajawal` | `1.75rem` (28px) | `700` (Bold) | `1.2` |
| **Section / H2** | `Tajawal` | `1.25rem` (20px, `--text-xl`) | `600` (Semibold) | `1.3` |
| **Card Title / H3** | `Tajawal` | `1.0625rem` (17px, `--text-lg`) | `600` (Semibold) | `1.4` |
| **Body Regular** | `Tajawal` | `0.9375rem` (15px, `--text-md`, `<body>`) | `400` (Normal) | `1.7` |
| **Label / Input / Control** | `Tajawal` | `0.875rem` (14px, `--text-sm`, `text-sm`) — minimum for body, labels and inputs | `500`–`600` | `1.55rem` |
| **Caption / Badge / Table meta** | `Tajawal` | `0.75rem` (12px, `--text-xs`, `text-xs`) — the only sub-14px size, see DESIGN.md §6 | `500` (Medium) | `1.35rem` |
| **Numeric & Monospace**| System Monospace Stack, `Tajawal` for Arabic | `0.875rem` - `1.0rem` | `600`/`700` | `1.0` (tabular-nums) |

Arbitrary sizes below 12px (`text-[8px]`…`text-[11px]`) are not part of the ramp; `index.css`
also clamps the legacy `text-[10px]`/`text-[11px]` classes up to `--text-xs`.

---

## Motion & Physics Tokens
- `transitionDuration.DEFAULT`: `150ms` (pinned in `tailwind.config.js`; do not remove)
- `transitionTimingFunction.spring`: `cubic-bezier(0.16, 1, 0.3, 1)` (`ease-spring`)
- `transitionTimingFunction.smooth`: `cubic-bezier(0.4, 0, 0.2, 1)`
- Animate `transform` and `opacity` only. Progress bars render at full width and scale with
  `transform: scaleX(…)` from the inline-start edge (`ProgressFill` in
  `shared/components/ui/progress-indicators.tsx`). `prefers-reduced-motion` collapses all
  durations globally (`index.css`).
