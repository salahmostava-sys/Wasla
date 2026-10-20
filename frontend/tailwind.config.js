import tailwindcssAnimate from "tailwindcss-animate";
import { heroUIContentGlob, heroUIPlugin } from "./tailwind.heroui.js";
import { compatibleTheme } from "./tailwind.compat.js";

// Neutral copy follows the theme foreground, including legacy gray utilities.
const neutralText = Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map(
    (shade) => [shade, 'hsl(var(--foreground) / <alpha-value>)'],
  ),
);
const neutralSurface = Object.fromEntries(
  [50, 100, 200].map((shade) => [shade, 'hsl(var(--background) / <alpha-value>)']),
);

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
       * `Inter` leads every stack, and it only ever draws digits.
       *
       * index.css requests it subsetted to `text=0123456789`, so the file the browser
       * receives contains the ten digit glyphs and nothing else. Font fallback is
       * per-glyph, not per-run: a digit is found in Inter and drawn there, while every
       * Arabic and Latin letter misses and falls through to Tajawal exactly as before.
       * That is what makes "Inter for numbers only" hold across the whole app without
       * a single component knowing about it.
       *
       * Adding a letter to that `text=` parameter would silently change the body font
       * everywhere — app/styles/interNumerals.test.ts fails if one ever appears.
       *
       * The same per-glyph rule is why Tajawal appears in all four stacks: it is the
       * one face that draws letters anywhere in the app. In `numeric` it sits ahead of
       * IBM Plex so an Arabic label inside a figure cell ("غير محدد", "ريال") matches
       * the surrounding prose instead of switching face mid-table. In `mono` it sits
       * after the real monospace fonts — those have no Arabic coverage, so Arabic
       * lands on Tajawal while Latin still gets fixed-width glyphs — and before the
       * `monospace` keyword, so it is reached without relying on a browser continuing
       * past a generic family.
       */
      fontFamily: {
        sans: ['Inter', 'Tajawal', '"IBM Plex Sans Arabic"', 'sans-serif'],
        arabic: ['Inter', 'Tajawal', '"IBM Plex Sans Arabic"', 'sans-serif'],
        numeric: ['Inter', 'Tajawal', '"IBM Plex Sans Arabic"', 'ui-sans-serif', 'sans-serif'],
        mono: [
          'Inter',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Consolas',
          'Tajawal',
          'monospace',
        ],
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
          container: "#0284C7", // Cobalt Slate
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
          container: "#334155",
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
        brand: {
          25:  '#f0f9ff',
          50:  '#e0f2fe',
          100: '#bae6fd',
          200: '#7dd3fc',
          300: '#38bdf8',
          400: '#0ea5e9',
          500: '#0284c7', // Cobalt Slate
          600: '#0369a1',
          700: '#075985',
          800: '#0c4a6e',
          900: '#082f49',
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
      boxShadow: {
        'card':       '0px 8px 28px rgba(15, 23, 42, 0.04)',
        'card-hover': '0px 14px 42px rgba(15, 23, 42, 0.08)',
        'brand':      '0 4px 16px 0 rgba(2, 132, 199, 0.18)',
        'brand-sm':   '0 2px 8px 0 rgba(2, 132, 199, 0.14)',
        'sidebar':    '4px 0 24px 0 rgba(15, 23, 42, 0.04)',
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
      },
      animation: {
        "fade-in": "fade-in 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards",
        "slide-in": "slide-in 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards",
        "slide-up": "slide-up 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards",
        "scale-in": "scale-in 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards",
        "page-enter": "page-enter 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards",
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
  plugins: [tailwindcssAnimate, heroUIPlugin],
};

export default config;
