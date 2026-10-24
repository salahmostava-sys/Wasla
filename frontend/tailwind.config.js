import tailwindcssAnimate from "tailwindcss-animate";
import tailwindcssReactAria from "tailwindcss-react-aria-components";
import { heroUIContentGlob, heroUIPlugin } from "./tailwind.heroui.js";
import { compatibleTheme } from "./tailwind.compat.js";

// Legacy gray/slate utilities map onto the app's three ink steps and its surface
// ladder, so `text-gray-500` reads as secondary copy and `bg-gray-100` as a quiet fill
// rather than collapsing to pure black and pure white.
const inkFor = (shade) => {
  if (shade <= 500) return 'hsl(var(--placeholder-foreground) / <alpha-value>)';
  if (shade <= 700) return 'hsl(var(--muted-foreground) / <alpha-value>)';
  return 'hsl(var(--foreground) / <alpha-value>)';
};
const neutralText = Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((shade) => [shade, inkFor(shade)]),
);
const neutralSurface = {
  50: 'var(--ds-surface-low)',
  100: 'var(--ds-surface-container)',
  200: 'var(--ds-surface-high)',
};

const config = {
  darkMode: ["class"],
  content: [
    "./app/**/*.{ts,tsx}",
    "./modules/**/*.{ts,tsx}",
    "./shared/**/*.{ts,tsx}",
    "./services/**/*.{ts,tsx}",
    // HeroUI renders class names that live inside its own package, so they are
    // invisible to the globs above. See tailwind.heroui.js for why this path is
    // resolved rather than written out.
    heroUIContentGlob,
  ],
  prefix: "",
  theme: {
    ...compatibleTheme,
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      /**
       * Noto Sans Arabic draws all text and digits; Noto Kufi Arabic is the display face
       * for page titles and headline figures (`font-display`). See index.css.
       */
      fontFamily: {
        sans: ['"Noto Sans Arabic"', 'system-ui', 'sans-serif'],
        arabic: ['"Noto Sans Arabic"', 'system-ui', 'sans-serif'],
        numeric: ['"Noto Sans Arabic"', 'ui-sans-serif', 'sans-serif'],
        display: ['"Noto Kufi Arabic"', '"Noto Sans Arabic"', 'system-ui', 'sans-serif'],
        // `font-mono` is used across the app for figures, not code. Noto's tabular
        // figures already align in columns, so figures keep the text face instead of
        // switching to a Latin monospace next to Arabic labels.
        mono: ['"Noto Sans Arabic"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      fontSize: {
        xs: ['0.75rem', { lineHeight: '1.35rem' }],
        sm: ['0.875rem', { lineHeight: '1.55rem' }],
        base: ['0.9375rem', { lineHeight: '1.7rem' }],
        lg: ['1.0625rem', { lineHeight: '1.9rem' }],
      },
      textColor: {
        slate: neutralText, gray: neutralText, zinc: neutralText,
        neutral: neutralText, stone: neutralText,
        // Role colours as TEXT use the darker `--*-text` shade (AA on white and on
        // the role's own tint); bg-/border-/ring-/fill- keep the mid-tone fill below.
        success: {
          DEFAULT: "hsl(var(--success-text))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning-text))",
          foreground: "hsl(var(--warning-foreground))",
        },
        info: {
          DEFAULT: "hsl(var(--info-text))",
          foreground: "hsl(var(--info-foreground))",
        },
      },
      backgroundColor: {
        slate: neutralSurface, gray: neutralSurface, zinc: neutralSurface,
        neutral: neutralSurface, stone: neutralSurface,
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
          container: "#18348f",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
          container: "#1c2740",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        info: {
          DEFAULT: "hsl(var(--info))",
          foreground: "hsl(var(--info-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
          muted: "hsl(var(--sidebar-muted))",
          active: "hsl(var(--sidebar-active))",
        },
        surface: {
          DEFAULT: "var(--ds-surface)",
          lowest: "var(--ds-surface-lowest)",
          low: "var(--ds-surface-low)",
          container: "var(--ds-surface-container)",
          high: "var(--ds-surface-high)",
        },
        "on-surface": {
          DEFAULT: "var(--ds-on-surface)",
          variant: "var(--ds-on-surface-variant)",
        },
        "outline-variant": "var(--ds-outline-variant)",
        "border-strong": "var(--ds-border-strong)",
        // brand-* follows the app's new indigo-blue primary.
        brand: {
          25:  '#f6f7fd',
          50:  '#eaeefb',
          100: '#d2dbf7',
          200: '#a5b7f0',
          300: '#859dea',
          400: '#4468df',
          500: '#1e40af',
          600: '#193694',
          700: '#152d7b',
          800: '#112360',
          900: '#0f172a',
        },
      },
      borderRadius: {
        sm: "0.375rem",
        md: "var(--radius-sm)",
        lg: "var(--radius-md)",
        xl: "var(--radius-lg)",
        "2xl": "var(--radius-xl)",
        "3xl": "var(--radius-2xl)",
        "4xl": "2rem",
      },
      // Cards sit flat on the canvas; these names survive for existing call sites but
      // only `float` (menus, dialogs, popovers) actually casts a shadow.
      boxShadow: {
        'card':       'none',
        'card-hover': 'none',
        'brand':      'none',
        'brand-sm':   'none',
        'sidebar':    'none',
        'float':      'var(--shadow-float)',
      },
      keyframes: {
        // The `accordion-down` / `accordion-up` pair was removed with Radix. Both
        // animated to `var(--radix-accordion-content-height)`, a variable Radix's
        // Collapsible set on the element it was animating — with Radix gone the variable
        // is never defined, so the keyframes could only ever animate to an invalid
        // height. Nothing referenced the animations either way.
        "fade-in": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in": {
          from: { opacity: "0", transform: "translateX(12px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(20px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "scale(0.96)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        "page-enter": {
          from: { opacity: "0", transform: "translateY(10px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        // shared/components/ui/skeleton.tsx's own loading shimmer, replacing
        // HeroUI's built-in one now that Skeleton is hand-built on a plain div.
        shimmer: {
          from: { transform: "translateX(-100%)" },
          to: { transform: "translateX(100%)" },
        },
      },
      animation: {
        "fade-in": "fade-in 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards",
        "slide-in": "slide-in 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards",
        "slide-up": "slide-up 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards",
        "scale-in": "scale-in 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards",
        "page-enter": "page-enter 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards",
        shimmer: "shimmer 1.6s ease-in-out infinite",
      },
      transitionTimingFunction: {
        spring: "cubic-bezier(0.16, 1, 0.3, 1)",
        smooth: "cubic-bezier(0.4, 0, 0.2, 1)",
      },
      // HeroUI's plugin extends `transitionDuration.DEFAULT` to its own 250ms.
      // The app runs on Tailwind's 150ms and declared nothing in this group, so
      // the plugin's value would have won — the theme.extend precedence that
      // protects `primary`/`background`/etc. only applies where the app also
      // declares a value. Every `transition-*` and `animate-*` utility written
      // WITHOUT an explicit duration — hover states, the sidebar, card lifts —
      // would have slowed by 100ms app-wide. tailwindcss-animate derives
      // animationDuration from this group, so both revert together. HeroUI
      // components set their own durations explicitly and are unaffected.
      // tailwind.heroui.test.ts is what caught this, and locks it.
      transitionDuration: {
        DEFAULT: "150ms",
        0: "0s",
      },
    },
  },
  // heroUIPlugin only ADDS tokens (danger, default-*, content1..4, divider,
  // focus, primary-50..900, rounded-small/medium/large, text-tiny/small/…).
  // Every name the two systems share stays bound to the `hsl(var(--…))` tokens
  // in `theme.extend` above, because Tailwind resolves the project's own theme
  // ahead of a plugin's. tailwind.heroui.test.ts compares emitted application
  // utilities and verifies both themes, focus, radii and animation timing.
  // Deleted together with heroUIPlugin once the HeroUI -> React Aria Components
  // migration (see shared/components/ui/) finishes.
  //
  // tailwindcssReactAria (no prefix) adds variants for React Aria Components'
  // `data-*` state attributes (selected, pressed, open, expanded, …) and makes
  // the ALREADY-existing `hover:`/`focus-visible:`/`disabled:` utilities also
  // match RAC's data attributes via a unified `:is()` selector — so adapters
  // style RAC components with the same utility vocabulary the rest of the app
  // already uses, not a second one. See node_modules/tailwindcss-react-aria-components
  // for the full variant list (pressed:, selected:, open:, expanded:, …).
  plugins: [tailwindcssAnimate, tailwindcssReactAria, heroUIPlugin],
};

export default config;
