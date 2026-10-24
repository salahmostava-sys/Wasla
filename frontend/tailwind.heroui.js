/**
 * HeroUI ↔ Wasla design-system bridge.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * HeroUI components hardcode Tailwind class names (`bg-primary`, `bg-default-100`,
 * `text-primary-foreground`, `border-divider`, …). Dropping the plugin in with its
 * stock theme would render HeroUI widgets in HeroUI's own palette — a 212° blue,
 * a magenta `danger` and a purple `secondary` — next to Wasla's #1e40af / #b91c1c
 * / #0f172a. This file maps every colour HeroUI owns onto the tokens already
 * declared in app/styles/index.css so a HeroUI component is indistinguishable
 * from a shadcn one.
 *
 * WHAT IS AND IS NOT OVERRIDDEN — measured, not assumed
 * ----------------------------------------------------
 * Tailwind gives the project's own `theme.extend` precedence over a plugin's
 * theme, so the six names both systems declare — background, foreground, primary,
 * secondary, success, warning — keep resolving to `hsl(var(--…))` from
 * index.css. HeroUI components therefore follow the app's light/dark switch for
 * free, and no existing markup changes.
 *
 * That precedence only protects groups the app ALSO declares. Where the app
 * declared nothing, the plugin wins outright — which is how it silently reset
 * `transitionDuration.DEFAULT` from 150ms to 250ms. tailwind.config.js now pins
 * that group; see the comment there. tailwind.heroui.test.ts compares emitted
 * application utilities and verifies the palette and animation timing.
 *
 * The scales below matter for the keys HeroUI keeps to itself and reads through
 * its own `--heroui-*` variables: `danger` (Wasla has no such key, so HeroUI's
 * magenta would win outright), the `default-*` neutral ramp, `content1..4`
 * surfaces, `divider`, `focus`, and the `primary-50..900` shades used by the
 * `flat`/`bordered` variants.
 *
 * WHY FULL SCALES INSTEAD OF SINGLE COLOURS — also measured
 * --------------------------------------------------------
 * Passing a bare string (`primary: '#1e40af'`) replaces HeroUI's whole entry and
 * *deletes* `--heroui-primary-50..900`, so any component using `bg-primary-100`
 * resolves to an undefined variable and loses its background. Passing a partial
 * object (`{ DEFAULT, foreground }`) has the opposite problem: the stock
 * off-brand shades survive. Only a complete 50..900 + DEFAULT + foreground entry
 * is deterministic, so every ramp here is generated from the token's own HSL.
 *
 * VERSION PINS
 * ------------
 * package.json pins `@heroui/react` to 2.8.10 for Tailwind 4 compatibility.
 * `@internationalized/date` is pinned to 3.12.0 to match HeroUI's own exact
 * dependency. A caret here could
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
const TEXT_ON_LIGHT = "hsl(221, 41%, 12%)"; // --foreground, #121a2b
const TEXT_ON_DARK = "hsl(214, 33%, 94%)"; // dark --foreground

// Cool slate neutrals, matching the canvas / hairline / ink tokens in index.css.
const LIGHT_NEUTRAL = { hue: 220, saturation: 16 };
const LIGHT_NEUTRAL_RAMP = [97.5, 95, 91, 84, 46, 40, 34, 26, 18, 12];
const DARK_NEUTRAL = { hue: 215, saturation: 20 };

// Values mirror app/styles/index.css. Keep them in sync — this file is the only
// place HeroUI learns about Wasla's palette.
const LIGHT_TOKENS = {
  // --primary: 226 71% 40%  (#1e40af, the reference admin blue)
  primary: { hue: 226, saturation: 71, lightness: 40, foreground: WHITE },
  // --secondary: 222 47% 11%  (#0f172a, the rail navy)
  secondary: { hue: 222, saturation: 47, lightness: 11, foreground: WHITE },
  // --success: 148 68% 37%  (#1e9e5a)
  success: { hue: 148, saturation: 68, lightness: 37, foreground: TEXT_ON_LIGHT },
  // --warning: 32 95% 44%  (#d97706)
  warning: { hue: 32, saturation: 95, lightness: 44, foreground: TEXT_ON_LIGHT },
  // HeroUI calls it `danger`; Wasla calls it `destructive`: 0 74% 42% (#b91c1c).
  // Without this entry HeroUI's stock magenta would ship as the app's error red.
  danger: { hue: 0, saturation: 74, lightness: 42, foreground: WHITE },
  // `default` is the neutral control fill (secondary buttons, chips, tab lists).
  default: { ...LIGHT_NEUTRAL, lightness: 91, foreground: TEXT_ON_LIGHT },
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
  primary: { hue: 217, saturation: 68, lightness: 62, foreground: WHITE },
  secondary: { hue: 222, saturation: 42, lightness: 6, foreground: WHITE },
  success: { hue: 152, saturation: 50, lightness: 49, foreground: TEXT_ON_LIGHT },
  warning: { hue: 34, saturation: 87, lightness: 59, foreground: TEXT_ON_LIGHT },
  danger: { hue: 0, saturation: 66, lightness: 64, foreground: WHITE },
  default: { ...DARK_NEUTRAL, lightness: 24, foreground: TEXT_ON_DARK },
  foreground: { ...DARK_NEUTRAL, defaultColor: TEXT_ON_DARK },
};

const buildColors = (tokens, surfaces, { invert }) => {
  const colors = Object.fromEntries(
    Object.entries(tokens).map(([name, token]) => [name, scale(token, { invert })]),
  );
  if (!invert) {
    // Light neutrals use their own lightness steps rather than the colour ramp:
    // 50–200 are quiet fills, 300 a hairline, 400–600 hint and secondary ink
    // (400 is HeroUI's description text, so it must clear 4.5:1 on white), 700+
    // primary ink. One hue and one saturation throughout, like HeroUI's own ramps.
    SHADES.forEach((shade, index) => {
      const value = `hsl(${LIGHT_NEUTRAL.hue}, ${LIGHT_NEUTRAL.saturation}%, ${LIGHT_NEUTRAL_RAMP[index]}%)`;
      colors.default[shade] = value;
      colors.foreground[shade] = value;
    });
  }
  return { ...colors, ...surfaces };
};

export const heroUIPlugin = heroui({
  // HeroUI can overwrite Tailwind's stock `blue`/`green`/`red`/… palettes. The
  // app uses those directly (see the `brand` ramp and chart colours), so this
  // stays off — it is the default, pinned here so an upgrade cannot flip it.
  addCommonColors: false,
  layout: {
    // --radius-sm / --radius / --radius-lg
    radius: { small: "0.5rem", medium: "0.625rem", large: "0.75rem" },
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
    // Cards (`medium`) are flat and bordered; popovers and dialogs (`large`) float.
    boxShadow: {
      small: "0 1px 2px rgba(14, 24, 48, 0.06)",
      medium: "none",
      large: "0 12px 32px rgba(14, 24, 48, 0.12), 0 2px 6px rgba(14, 24, 48, 0.06)",
    },
    dividerWeight: "1px",
    disabledOpacity: 0.5,
  },
  themes: {
    light: {
      colors: buildColors(LIGHT_TOKENS, {
        background: "hsl(0, 0%, 100%)", // --background (the canvas is --ds-canvas)
        // `foreground` is NOT here — it is a full ramp in LIGHT_TOKENS.
        divider: "hsl(218, 24%, 91%)", // --border
        focus: "hsl(226, 71%, 40%)", // --ring
        overlay: "hsl(222, 47%, 11%)",
        // content1..4 climb the MD3 surface ladder already defined in index.css:
        // Light surfaces are all pure white.
        content1: { DEFAULT: "#ffffff", foreground: TEXT_ON_LIGHT },
        content2: { DEFAULT: "hsl(225, 33%, 98%)", foreground: TEXT_ON_LIGHT },
        content3: { DEFAULT: "hsl(220, 33%, 95%)", foreground: TEXT_ON_LIGHT },
        content4: { DEFAULT: "hsl(218, 24%, 91%)", foreground: TEXT_ON_LIGHT },
      }, { invert: false }),
    },
    dark: {
      colors: buildColors(DARK_TOKENS, {
        background: "hsl(220, 24%, 12%)",
        // `foreground` is NOT here — it is a full ramp in DARK_TOKENS.
        divider: "hsl(218, 18%, 21%)",
        focus: "hsl(217, 68%, 62%)", // dark --ring
        overlay: "hsl(0, 0%, 0%)",
        content1: { DEFAULT: "hsl(220, 24%, 12%)", foreground: "hsl(210, 20%, 96%)" },
        content2: { DEFAULT: "hsl(215, 22%, 15%)", foreground: "hsl(210, 20%, 96%)" },
        content3: { DEFAULT: "hsl(215, 20%, 19%)", foreground: "hsl(210, 20%, 96%)" },
        content4: { DEFAULT: "hsl(215, 20%, 24%)", foreground: "hsl(210, 20%, 96%)" },
      }, { invert: true }),
    },
  },
});
