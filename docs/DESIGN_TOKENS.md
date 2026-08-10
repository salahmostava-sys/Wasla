# Wasla Design System Tokens (Single Source of Truth)

**Philosophy:** Cockpit Dense Operational Dashboard (Density 8/10, Variance 5/10)  
**Font Stack:** All text — Arabic & Latin, display & body: `Tajawal` (Fallback: `IBM Plex Sans Arabic`); Numerals: `Inter`, digits-only subset; Tabular/Mono: System Monospace with `Tajawal` behind it for Arabic  
**Base Spacing:** 4px / 8px Grid Scale  

---

## 🎨 Color Palette & Tokens

### Canvas & Surface Tokens
| CSS Variable | Value (Light) | Value (Dark) | Description |
|---|---|---|---|
| `--background` | `217 55% 96%` (`#EFF4FA`) | `222 47% 7%` | Application canvas background with faint brand tint |
| `--card` | `0 0% 100%` (`#FFFFFF`) | `222 40% 11%` | Primary container fill (cards, tables, modals) |
| `--popover` | `0 0% 100%` (`#FFFFFF`) | `222 40% 11%` | Popovers, dropdown menus, and tooltips |
| `--muted` | `220 30% 97%` (`#F6F8FB`) | `222 30% 15%` | Subtle background fills and table row hover states |
| `--border` | `220 24% 89%` (`#DCE2EB`) | `222 20% 20%` | Card boundaries, dividers, and structural grid lines |

### Semantic Role Tokens
| Role | Token (`--primary`, etc.) | HSL Base | Hex Equivalent | Usage |
|---|---|---|---|---|
| **Primary** | `--primary` | `218 70% 40%` | `#1F54AD` | Main CTAs, active sidebar selection, focus rings |
| **Secondary** | `--secondary` | `215 28% 17%` | `#163B7A` | Secondary actions, dark headers, key highlights |
| **Success** | `--success` | `151 65% 36%` | `#16805D` | Approved status, positive delta, completed actions |
| **Warning** | `--warning` | `38 92% 50%` | `#D98B00` | Pending review, warnings, approaching limits |
| **Destructive / Error** | `--destructive` | `0 72% 41%` | `#BA1A1A` | Overdue status, violations, destructive actions |
| **Info** | `--info` | `199 89% 48%` | `#1F6FD1` | Informational notices, platform badges, secondary counts |

### Chart Tokens
- `--chart-1`: `218 70% 40%` (`#1F54AD` - Reference Blue)
- `--chart-2`: `152 65% 36%` (`#16805D` - Emerald Green)
- `--chart-3`: `38 92% 50%` (`#D98B00` - Amber)
- `--chart-4`: `280 65% 55%` (`#9333EA` - Royal Purple)
- `--chart-5`: `199 89% 48%` (`#1F6FD1` - Sky Blue)

---

## 📐 Spacing & Layout Tokens

### Spacing Scale (4px Base Grid)
- `--space-xs`: `0.25rem` (4px)
- `--space-sm`: `0.5rem` (8px)
- `--space-md`: `1.0rem` (16px)
- `--space-lg`: `1.5rem` (24px)
- `--space-xl`: `2.0rem` (32px)

### Control & Table Dimensions
- `--control-height`: `2.375rem` (38px - compact control height)
- `--table-header-height`: `2.375rem` (38px - dense header)
- `--table-row-height`: `2.5rem` (40px - high-density table row)
- `--page-gutter`: `clamp(1rem, 1.5vw, 1.75rem)`

### Radius Tokens
- `--radius-sm`: `0.5rem` (8px)
- `--radius-md`: `0.75rem` (12px - default card radius)
- `--radius-lg`: `1.0rem` (16px - dialogs & modals)
- `--radius-full`: `9999px` (Pills & avatars)

---

## 🔤 Typography Ramp

| Role | Font Family | Size | Weight | Line Height |
|---|---|---|---|---|
| **Display / H1** | `Tajawal` | `1.75rem` (28px) | `700` (Bold) | `1.2` |
| **Section / H2** | `Tajawal` | `1.25rem` (20px) | `600` (Semibold) | `1.3` |
| **Card Title / H3** | `Tajawal` | `1.0625rem` (17px) | `600` (Semibold) | `1.4` |
| **Body Regular** | `Tajawal` | `0.9375rem` (15px) | `400` (Normal) | `1.7` |
| **Caption / Subtitle** | `Tajawal` | `0.75rem` (12px) | `500` (Medium) | `1.5` |
| **Numeric & Monospace**| System Monospace Stack, `Tajawal` for Arabic | `0.875rem` - `1.0rem` | `600`/`700` | `1.0` (tabular-nums) |

---

## ⚡ Motion & Physics Tokens
- `--duration-fast`: `150ms`
- `--duration-normal`: `250ms`
- `--easing-spring`: `cubic-bezier(0.34, 1.56, 0.64, 1)` (spring physics: stiffness 100, damping 20)
