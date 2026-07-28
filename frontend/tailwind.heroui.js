/**
 * HeroUI ↔ Wasla design-system bridge.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * HeroUI components hardcode Tailwind class names (`bg-primary`, `bg-default-100`,
 * `text-primary-foreground`, `border-divider`, …). Dropping the plugin in with its
 * stock theme would render HeroUI widgets in HeroUI's own palette — a 212° blue,
 * a magenta `danger` and a purple `secondary` — next to Wasla's #1f54ad / #ba1a1a
 * / #163b7a. This file maps every colour HeroUI owns onto the tokens already
 * declared in app/styles/index.css so a HeroUI component is indistinguishable
 * from a shadcn one.
 *
 * WHAT IS AND IS NOT OVERRIDDEN — measured, not assumed
 * ----------------------------------------------------
 * Tailwind 3 gives the project's own `theme.extend` precedence over a plugin's
 * theme, so the six names both systems declare — background, foreground, primary,
 * secondary, success, warning — keep resolving to `hsl(var(--…))` from
 * index.css. HeroUI components therefore follow the app's light/dark switch for
 * free, and no existing markup changes.
 *
 * That precedence only protects groups the app ALSO declares. Where the app
 * declared nothing, the plugin wins outright — which is how it silently reset
 * `transitionDuration.DEFAULT` from 150ms to 250ms. tailwind.config.js now pins
 * that group; see the comment there. tailwind.heroui.test.ts compares every
 * theme group precisely so the next such collision cannot land unnoticed.
 *
 * The scales below matter for the keys HeroUI keeps to itself and reads through
 * its own `--heroui-*` variables: `danger` (Wasla has no such key, so HeroUI's
 * magenta would win outright), the `default-*` neutral ramp, `content1..4`
 * surfaces, `divider`, `focus`, and the `primary-50..900` shades used by the
 * `flat`/`bordered` variants.
 *
 * WHY FULL SCALES INSTEAD OF SINGLE COLOURS — also measured
 * --------------------------------------------------------
 * Passing a bare string (`primary: '#1f54ad'`) replaces HeroUI's whole entry and
 * *deletes* `--heroui-primary-50..900`, so any component using `bg-primary-100`
 * resolves to an undefined variable and loses its background. Passing a partial
 * object (`{ DEFAULT, foreground }`) has the opposite problem: the stock
 * off-brand shades survive. Only a complete 50..900 + DEFAULT + foreground entry
 * is deterministic, so every ramp here is generated from the token's own HSL.
 *
 * VERSION PINS
 * ------------
 * package.json pins `@heroui/react` to an exact 2.7.11 with no caret on purpose.
 * 2.8.0 moved `@heroui/theme` to `tailwindcss >=4.0.0`, so a caret range would
 * let a routine `npm install` pull a build that cannot run against this app's
 * Tailwind 3.4. `@internationalized/date` is pinned exactly to 3.8.2 for the same
 * class of reason: HeroUI itself depends on exactly 3.8.2, and a caret here would
 * let npm install a second copy alongside HeroUI's — two calendar
 * implementations whose `DateValue` instances fail each other's instanceof
 * checks. See docs/UI_STANDARDS.md §3.
 */

import { createRequire } from "node:module";
import path from "node:path";

// `@heroui/theme` carries both the Tailwind plugin and the class strings HeroUI
// renders, so Tailwind has to scan its dist. It is a transitive dependency of
// `@heroui/react`, and npm moves it between the hoisted root and a nested
// `@heroui/react/node_modules` depending on what else is installed — both
// layouts have occurred in this repo. Resolve the real location rather than
// hardcoding the documented "./node_modules/@heroui/theme/dist/**" path.
const requireFromHere = createRequire(import.meta.url);
const requireFromHeroUI = createRequire(
  requireFromHere.resolve("@heroui/react/package.json"),
);
const heroUIThemeRoot = path.dirname(
  requireFromHeroUI.resolve("@heroui/theme/package.json"),
);
const { heroui } = requireFromHeroUI("@heroui/theme/plugin");

// Tailwind's content globs go through fast-glob, which treats "\" as an escape
// character — Windows paths must be normalised or nothing is scanned.
export const heroUIContentGlob = path
  .join(heroUIThemeRoot, "dist", "**", "*.{js,mjs}")
  .replaceAll("\\", "/");

// ── Scale generation ─────────────────────────────────────────────────────────
// HeroUI's own ramps hold hue and saturation constant and step lightness, so the
// same shape is reproduced here: 50 is the palest tint, 900 the deepest shade.
// In dark mode HeroUI inverts the ramp (50 darkest) so `bg-primary-100` stays a
// *subtle* fill on a dark canvas instead of becoming a near-white block.
const LIGHTNESS_RAMP = [94.9, 89.6, 79.2, 68.8, 58.4, 46.7, 38.4, 28.8, 19.2, 9.6];
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];

/**
 * @param {object} token
 * @param {number} token.hue          matches the `--token` hue in index.css
 * @param {number} token.saturation   matches the `--token` saturation
 * @param {number} [token.lightness]  the token's own lightness — becomes DEFAULT
 * @param {string} [token.foreground] text colour placed on top of DEFAULT
 * @param {string} [token.defaultColor] explicit DEFAULT, for the one token whose
 *                                    DEFAULT does not sit on its own ramp
 * @param {{ invert?: boolean }} [options] invert the ramp for the dark theme
 */
const scale = ({ hue, saturation, lightness, foreground, defaultColor }, { invert = false } = {}) => {
  const ramp = invert ? [...LIGHTNESS_RAMP].reverse() : LIGHTNESS_RAMP;
  const entry = {
    // DEFAULT deliberately carries the token's exact lightness rather than the
    // ramp's 500 step, so `--heroui-primary` equals `--primary` to the decimal.
    DEFAULT: defaultColor ?? `hsl(${hue}, ${saturation}%, ${lightness}%)`,
  };
  // The colour of text drawn ON TOP of DEFAULT. `foreground` is itself a text
  // colour, so it has no such counterpart — HeroUI's own themes omit the key
  // there too, and emitting `--heroui-foreground-foreground` would be noise.
  if (foreground) entry.foreground = foreground;
  SHADES.forEach((shade, index) => {
    entry[shade] = `hsl(${hue}, ${saturation}%, ${ramp[index]}%)`;
  });
  return entry;
};

const WHITE = "#ffffff";

// `--foreground` per theme. It doubles as the readable text colour on top of the
// neutral `default` fill, so it is named once and reused for both roles.
const TEXT_ON_LIGHT = "hsl(222, 47%, 11%)";
const TEXT_ON_DARK = "hsl(210, 20%, 96%)";

// The neutral ramp, shared by `default` and `foreground`. HeroUI's own light and
// dark themes emit byte-identical values for `default-N` and `foreground-N` —
// both are the grey scale that secondary, placeholder and disabled text is drawn
// from — so the two tokens share one hue/saturation instead of this file
// inventing a second neutral that would drift from the first.
const LIGHT_NEUTRAL = { hue: 218, saturation: 20 };
const DARK_NEUTRAL = { hue: 215, saturation: 20 };

// Values mirror app/styles/index.css. Keep them in sync — this file is the only
// place HeroUI learns about Wasla's palette.
const LIGHT_TOKENS = {
  // --primary: 218 70% 40%  (#1f54ad, the reference admin blue)
  primary: { hue: 218, saturation: 70, lightness: 40, foreground: WHITE },
  // --secondary: 215 28% 17%  (#163b7a family)
  secondary: { hue: 215, saturation: 28, lightness: 17, foreground: WHITE },
  // --success: 151 65% 36%  (#16805d)
  success: { hue: 151, saturation: 65, lightness: 36, foreground: WHITE },
  // --warning: 38 92% 50%  (#d98b00)
  warning: { hue: 38, saturation: 92, lightness: 50, foreground: WHITE },
  // HeroUI calls it `danger`; Wasla calls it `destructive`: 0 72% 41% (#ba1a1a).
  // Without this entry HeroUI's stock magenta would ship as the app's error red.
  danger: { hue: 0, saturation: 72, lightness: 41, foreground: WHITE },
  // Neutral ramp. Wasla's greys are slate-blue (--ds-outline-variant #dce2eb,
  // --sidebar-muted #57687F, --ds-on-surface #061735), not HeroUI's 240° grey.
  default: { ...LIGHT_NEUTRAL, lightness: 89, foreground: TEXT_ON_LIGHT },
  // `foreground` MUST be a full ramp, not a bare string. A bare string deletes
  // HeroUI's `--heroui-foreground-50..900`, and `text-foreground-400` /
  // `text-foreground-500` — which DateInput, DatePicker, NumberInput and Listbox
  // render for placeholder, description and disabled text — then point at an
  // undefined variable. The browser drops those declarations, so muted text
  // silently renders at full body-text strength. DEFAULT stays pinned to
  // `--foreground` exactly; only the shades come from the neutral ramp.
  foreground: { ...LIGHT_NEUTRAL, defaultColor: TEXT_ON_LIGHT },
};

const DARK_TOKENS = {
  primary: { hue: 216, saturation: 60, lightness: 48, foreground: WHITE },
  secondary: { hue: 215, saturation: 28, lightness: 17, foreground: WHITE },
  success: { hue: 151, saturation: 55, lightness: 46, foreground: WHITE },
  warning: { hue: 38, saturation: 88, lightness: 55, foreground: WHITE },
  danger: { hue: 0, saturation: 70, lightness: 55, foreground: WHITE },
  default: { ...DARK_NEUTRAL, lightness: 24, foreground: TEXT_ON_DARK },
  foreground: { ...DARK_NEUTRAL, defaultColor: TEXT_ON_DARK },
};

const buildColors = (tokens, surfaces, { invert }) => ({
  ...Object.fromEntries(
    Object.entries(tokens).map(([name, token]) => [name, scale(token, { invert })]),
  ),
  ...surfaces,
});

export const heroUIPlugin = heroui({
  // HeroUI can overwrite Tailwind's stock `blue`/`green`/`red`/… palettes. The
  // app uses those directly (see the `brand` ramp and chart colours), so this
  // stays off — it is the default, pinned here so an upgrade cannot flip it.
  addCommonColors: false,
  layout: {
    // --radius-sm / --radius / --radius-lg
    radius: { small: "0.5rem", medium: "0.75rem", large: "1rem" },
    // Mirrors the app's fontSize scale (xs / sm / base / lg) so HeroUI text sits
    // on the same rhythm as everything else. HeroUI's stock `medium` is 1rem,
    // which would read a notch larger than Wasla's 0.9375rem body copy.
    fontSize: {
      tiny: "0.75rem",
      small: "0.875rem",
      medium: "0.9375rem",
      large: "1.0625rem",
    },
    lineHeight: {
      tiny: "1.35rem",
      small: "1.55rem",
      medium: "1.7rem",
      large: "1.9rem",
    },
    boxShadow: {
      small: "0px 2px 8px rgba(20, 31, 52, 0.045)",
      medium: "0px 8px 28px rgba(20, 31, 52, 0.045)",
      large: "0px 14px 42px rgba(20, 31, 52, 0.075)",
    },
    dividerWeight: "1px",
    disabledOpacity: 0.5,
  },
  themes: {
    light: {
      colors: buildColors(LIGHT_TOKENS, {
        background: "hsl(217, 55%, 96%)", // --background, the tinted canvas
        // `foreground` is NOT here — it is a full ramp in LIGHT_TOKENS.
        divider: "hsl(220, 24%, 89%)", // --border / --ds-outline-variant
        focus: "hsl(218, 70%, 40%)", // --ring
        overlay: "hsl(222, 47%, 11%)",
        // content1..4 climb the MD3 surface ladder already defined in index.css:
        // --ds-surface → --ds-surface-low → --ds-surface-container → high.
        content1: { DEFAULT: "#ffffff", foreground: "hsl(222, 75%, 12%)" },
        content2: { DEFAULT: "#fafbfc", foreground: "hsl(222, 75%, 12%)" },
        content3: { DEFAULT: "#f4f6fa", foreground: "hsl(222, 75%, 12%)" },
        content4: { DEFAULT: "#eef2f7", foreground: "hsl(222, 75%, 12%)" },
      }, { invert: false }),
    },
    dark: {
      colors: buildColors(DARK_TOKENS, {
        background: "hsl(220, 20%, 7%)",
        // `foreground` is NOT here — it is a full ramp in DARK_TOKENS.
        divider: "hsl(215, 20%, 24%)",
        focus: "hsl(216, 72%, 62%)", // dark --ring
        overlay: "hsl(0, 0%, 0%)",
        content1: { DEFAULT: "hsl(215, 25%, 11%)", foreground: "hsl(210, 20%, 96%)" },
        content2: { DEFAULT: "hsl(215, 22%, 15%)", foreground: "hsl(210, 20%, 96%)" },
        content3: { DEFAULT: "hsl(215, 20%, 19%)", foreground: "hsl(210, 20%, 96%)" },
        content4: { DEFAULT: "hsl(215, 20%, 24%)", foreground: "hsl(210, 20%, 96%)" },
      }, { invert: true }),
    },
  },
});
