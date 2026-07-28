import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import sonarjs from "eslint-plugin-sonarjs";

/**
 * ────────────────────────────────────────────────────────────────────────────
 * HeroUI duplication guard
 * ────────────────────────────────────────────────────────────────────────────
 * HeroUI is installed for the primitives this app does NOT have — date pickers,
 * calendars, time inputs, number inputs, OTP inputs, sliders, progress rings,
 * breadcrumbs, snippet/code/kbd, image, avatar. It is not a second component
 * library. Every name below already exists in @shared/components/ui as a
 * shadcn/Radix component that is themed, RTL-tested and covered by tests, so
 * importing the HeroUI twin would fork the design system in place.
 *
 * The pattern is matched against the ORIGINAL exported name, so aliasing
 * (`Button as Btn`) does not slip through. Prefix matching is deliberate:
 * banning `Modal` also bans ModalContent/Header/Body/Footer, and `Toast` covers
 * ToastProvider. `Input(?!Otp)` bans Input and its siblings while leaving
 * InputOtp — which has no local equivalent — available.
 *
 * `Table` and `Toast` are listed in their own right rather than left to be
 * caught incidentally: `Tab` happens to prefix-match `Table`, but relying on
 * that coincidence means reordering or narrowing `Tab` later would silently
 * unban the whole Table family.
 *
 * Blocking imports alone is not enough: `export { Button } from "@heroui/react"`
 * would launder a banned component through a local module and every downstream
 * file would then import it from a path the guard never inspects. So named
 * re-exports are matched too, and `export *` is refused outright because its
 * contents cannot be audited.
 *
 * eslint.heroui-guard.test.ts asserts each of those holes stays closed.
 */
const HEROUI_SOURCE = String.raw`/^@heroui\//`;

const HEROUI_DUPLICATED = [
  "Accordion", "Alert", "Autocomplete", "Badge", "Button", "Card", "Checkbox",
  "Chip", "Drawer", "Dropdown", "Form", "Input(?!Otp)", "Link", "Menu", "Modal",
  "Navbar", "Pagination", "Popover", "Radio", "ScrollShadow", "Select",
  "Skeleton", "Switch", "Tab", "Table", "Textarea", "Toast", "Tooltip",
  "Spinner", "addToast",
].join("|");

const HEROUI_DUPLICATE_MESSAGE =
  "This HeroUI component duplicates a primitive that already exists in @shared/components/ui — use the local one. " +
  "Modal/Alert→dialog + alert-dialog, Drawer→sheet, Dropdown|Menu→dropdown-menu, Chip|Badge→badge, " +
  "Accordion→collapsible, ScrollShadow→scroll-area, Autocomplete→popover + command, Spinner→Loading, " +
  "Toast/addToast→react-hot-toast, Pagination→EmployeeTablePagination, Table→base-table, Tabs→tabs. HeroUI is only " +
  "for what the app lacks (DatePicker, Calendar, TimeInput, NumberInput, InputOtp, Slider, Progress, Breadcrumbs, " +
  "Snippet, Code, Kbd, Image, Avatar, User). See docs/UI_STANDARDS.md §3.";

export const heroUiGuardRule = [
  "error",
  {
    // import { Button } from "@heroui/react"
    selector: `ImportDeclaration[source.value=${HEROUI_SOURCE}] > ImportSpecifier[imported.name=/^(${HEROUI_DUPLICATED})/]`,
    message: HEROUI_DUPLICATE_MESSAGE,
  },
  {
    // export { Button } from "@heroui/react"  — re-export laundering
    selector: `ExportNamedDeclaration[source.value=${HEROUI_SOURCE}] > ExportSpecifier[local.name=/^(${HEROUI_DUPLICATED})/]`,
    message: `Re-exporting a banned HeroUI component hides it behind a local module path. ${HEROUI_DUPLICATE_MESSAGE}`,
  },
  {
    // export * from "@heroui/react"
    selector: `ExportAllDeclaration[source.value=${HEROUI_SOURCE}]`,
    message:
      "Do not `export *` from HeroUI — it re-exports every banned component through a local path and cannot be audited. Re-export only the specific additive components you need. See docs/UI_STANDARDS.md §3.",
  },
  {
    // import * as HeroUI from "@heroui/react"
    selector: `ImportDeclaration[source.value=${HEROUI_SOURCE}] > ImportNamespaceSpecifier`,
    message:
      "Import the specific HeroUI components you need — a namespace import bypasses the duplication guard and defeats tree-shaking. See docs/UI_STANDARDS.md §3.",
  },
];

export default tseslint.config(
  {
    ignores: [
      "dist",
      "coverage",
      "node_modules",
    ],
  },
  {
    files: ["playwright.config.ts", "vite.config.ts", "vitest.config.ts", "tailwind.config.js", "tailwind.heroui.js", "e2e/**/*.ts"],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        project: ['./tsconfig.app.json', './tsconfig.node.json']
      }
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
      "sonarjs": sonarjs,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": "off",
      "sonarjs/no-nested-template-literals": "warn",
      "sonarjs/cognitive-complexity": ["warn", 15],
      "sonarjs/no-duplicate-string": "warn",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/no-unused-vars": ["warn", { 
        "argsIgnorePattern": "^_",
        "varsIgnorePattern": "^_"
      }],

      /**
       * ──────────────────────────────────────────────────────────────────────
       * System-wide Architecture Guards (Single Source of Truth)
       * ──────────────────────────────────────────────────────────────────────
       *
       * These rules enforce the project's stack decisions:
       * - React Query for server-state
       * - Tailwind + shadcn/ui for UI styling
       * - lucide-react for icons
       * - No ad-hoc inline styles / random CSS imports
       */

      // HeroUI duplication guard — defined at the top of this file, where the
      // banned list and the reasoning live. (The inline-style guard that used to
      // occupy this rule stays disabled: the codebase legitimately passes theme
      // variables via style objects.)
      "no-restricted-syntax": heroUiGuardRule,

      // Icons: lucide-react only.
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@fortawesome/*",
                "react-icons",
                "react-icons/*",
                "@heroicons/*",
                "@mui/icons-material",
                "@mui/icons-material/*",
                "phosphor-react",
                "tabler-icons-react",
              ],
              message: "Icons must come from `lucide-react` only.",
            },
            {
              group: [
                "axios",
                "swr",
                "use-swr",
                "@reduxjs/toolkit",
              ],
              message:
                "Do not introduce alternative data/state libraries. Use React Query for server state and local state hooks for UI.",
            },
            {
              // Keeps the layout honest: every cross-directory import goes through an
              // alias, so moving a file never leaves a trail of ../../.. to repair.
              group: ["../../*"],
              message:
                "Use a path alias (@app, @modules, @shared, @services) instead of reaching up two or more directories.",
            },
          ],
        },
      ],
    },
  },
  {
    // Layering: shared/ and services/ are feature-agnostic. If either needs
    // something from a feature module, the dependency points the wrong way and the
    // code belongs in that module instead.
    //
    // `@app/*` is deliberately allowed: the app-level providers (Auth, Language,
    // Theme, Temporal) are the composition root that shared components consume,
    // which is the intended direction.
    files: ["shared/**/*.{ts,tsx}", "services/**/*.{ts,tsx}"],
    ignores: ["**/*.test.ts", "**/*.test.tsx"],
    rules: {
      "no-restricted-imports": "off",
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              // `allowTypeImports` keeps the runtime graph acyclic while still letting a
              // service name the domain shape it persists (e.g. treasuryService and the
              // finance treasury types). Type imports are erased at build time.
              group: ["@modules/*"],
              allowTypeImports: true,
              message:
                "shared/ and services/ must not depend on a feature module at runtime. Move the code into the module that needs it, or import the type only.",
            },
          ],
        },
      ],
    },
  },
  {
    // UI-heavy TSX repeats Tailwind classes and i18n keys; SonarCloud still tracks duplication.
    files: ["**/*.tsx", "e2e/**/*.ts"],
    rules: {
      "sonarjs/no-duplicate-string": ["warn", { threshold: 20 }],
    },
  },
  {
    files: ["services/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "sonarjs/no-duplicate-string": ["warn", { threshold: 5 }],
    },
  },
  {
    files: ["**/*.test.ts", "**/*.test.tsx", "**/*.setup.ts", "**/__tests__/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
      "sonarjs/no-duplicate-string": "off",
    },
  },
);
