import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import sonarjs from "eslint-plugin-sonarjs";

/**
 * ────────────────────────────────────────────────────────────────────────────
 * Single-UI-library guard
 * ────────────────────────────────────────────────────────────────────────────
 * React Aria Components is *the* component engine. Every primitive in
 * `shared/components/ui/**` is a thin, fully styled adapter over it — that
 * folder is the one place the React Aria packages are allowed to be named, and
 * the one import surface the other UI files use.
 *
 * Two rules keep that from decaying back into two parallel UIs, and they guard
 * opposite directions:
 *
 *  1. `react-aria-components`, `react-aria`, `react-stately` and `@react-aria/*`
 *     / `@react-stately/*` are banned OUTSIDE the adapter layer. Without this, a
 *     feature file could import an unstyled `Button` directly and the app would
 *     once again render two buttons with two prop vocabularies. Feature code
 *     asks for `@shared/components/ui/button` and gets whatever the adapter
 *     decides.
 *
 *  2. `@heroui/*`, `@radix-ui/*` and `cmdk` are banned EVERYWHERE, adapter layer
 *     included. They were the previous implementations and are uninstalled; the
 *     ban is what stops a half-remembered `npm i @heroui/react` from
 *     reintroducing a second library one component at a time.
 *
 * Location-based bans are used rather than per-component-name matching: the
 * whole package is either allowed or not depending only on which file asks, so
 * there is no name list to keep in sync and nothing to launder — re-exporting
 * from within the adapter layer is the intended design, and outside it the
 * import cannot be written at all.
 *
 * eslint.ui-guard.test.ts runs the real rules over probe files on both sides of
 * the boundary.
 */

/** The only files permitted to name React Aria. Kept in one place so the rule and its test agree. */
export const UI_ADAPTER_FILES = [
  "shared/components/ui/**/*.{ts,tsx}",
  // The provider that mounts React Aria's locale and router layers.
  "app/providers/ReactAriaProvider.tsx",
];

const REACT_ARIA_OUTSIDE_ADAPTER_MESSAGE =
  "Import UI primitives from `@shared/components/ui/*`, not from React Aria directly. That folder is the app's " +
  "single adapter layer over React Aria Components — importing the package here forks the design system, because " +
  "this file's component would be unstyled and carry React Aria's own props while every other call site carries " +
  "the adapter's. If the primitive you need has no adapter yet, add one in shared/components/ui/. See " +
  "docs/UI_STANDARDS.md §3.";

const REMOVED_UI_LIBRARY_MESSAGE =
  "HeroUI, Radix and cmdk were removed when the app moved to React Aria Components — they are not installed. Use " +
  "the primitive in `@shared/components/ui/*` (or extend its adapter). Re-adding any of them would put a second " +
  "component library back in the tree. See docs/UI_STANDARDS.md §3.";

const TOAST_OUTSIDE_ADAPTER_MESSAGE =
  "Import `toast` (or `Toaster`) from `@shared/components/ui/sonner`, not from the toast library directly. That " +
  "module is the app's only toast surface: it fixes the position, the colours and the action-button markup, so a " +
  "direct import produces notifications that look and behave unlike every other one. It is also the seam that would " +
  "have to change if toasts ever move onto the component engine. See docs/UI_STANDARDS.md §3.";

/**
 * Both bans are expressed as `no-restricted-syntax` on the module SOURCE rather
 * than as `no-restricted-imports` patterns, for two reasons:
 *
 *  - `no-restricted-imports` is switched off for `shared/**` and `services/**`
 *    (they use the type-aware variant for the layering rule, which restates
 *    `baseRestrictedImportPatterns`), so a pattern added only to the base rule
 *    would silently not apply to more than half the UI code.
 *  - Matching the source covers `import`, `export … from`, `export *`, dynamic
 *    `import()` and `require()` in one place. Since the whole package is refused,
 *    there is no specifier list and nothing to launder through an alias.
 */
const restrictedSource = (sourcePattern, message) =>
  [
    `ImportDeclaration[source.value=${sourcePattern}]`,
    `ExportNamedDeclaration[source.value=${sourcePattern}]`,
    `ExportAllDeclaration[source.value=${sourcePattern}]`,
    `ImportExpression[source.value=${sourcePattern}]`,
    `CallExpression[callee.name="require"][arguments.0.value=${sourcePattern}]`,
  ].map((selector) => ({ selector, message }));

/** Applies to every file, adapter layer included: the old implementation must not come back. */
export const removedUiLibrarySelectors = restrictedSource(
  String.raw`/^(@radix-ui\/|cmdk($|\/)|@heroui($|\/))/`,
  REMOVED_UI_LIBRARY_MESSAGE,
);

/**
 * Applies to every file EXCEPT the adapter layer. `@react-aria/optimize-locales-plugin`
 * is a build tool (vite.config.ts), not a UI primitive.
 */
export const reactAriaOutsideAdapterSelectors = restrictedSource(
  String.raw`/^(react-aria($|-components($|\/)|\/)|react-stately($|\/)|@react-stately\/|@react-aria\/(?!optimize-locales-plugin))/`,
  REACT_ARIA_OUTSIDE_ADAPTER_MESSAGE,
);

/**
 * Also outside the adapter layer only. Toasts are the one UI surface not backed by
 * React Aria, so the same boundary is drawn around their library: one surface, one place
 * that names it. `shared/components/ui/sonner.tsx` is what re-exports it.
 */
export const toastOutsideAdapterSelectors = restrictedSource(
  String.raw`/^react-hot-toast($|\/)/`,
  TOAST_OUTSIDE_ADAPTER_MESSAGE,
);

const NATIVE_CONTROL_MESSAGE =
  "Visible inputs, buttons, selects and textareas must use the shared adapters in `@shared/components/ui/*`. " +
  "A raw HTML control bypasses the shared focus, disabled, RTL, motion and theme behavior. Native file inputs may " +
  "remain because they are hidden implementation details, not visible controls. See docs/UI_STANDARDS.md §3.";

/** Visible controls that must not bypass the shared adapter layer. */
export const nativeControlSelectors = [
  {
    selector: 'JSXOpeningElement[name.name=/^(button|select|textarea)$/]',
    message: NATIVE_CONTROL_MESSAGE,
  },
  {
    // Native file inputs remain the browser bridge behind a styled upload button;
    // every other visible input belongs behind the shared adapters.
    selector: 'JSXOpeningElement[name.name="input"]:not(:has(JSXAttribute[name.name="type"][value.value="file"]))',
    message: NATIVE_CONTROL_MESSAGE,
  },
];

/**
 * The two production files render before (or when) the React provider is
 * unavailable. Their native recovery buttons are deliberately dependency-free so
 * a provider failure cannot take the final reload/dismiss controls down with it.
 * Test harnesses may also use raw controls to drive provider behavior; they are not
 * shipped UI, while the package-boundary rules still apply to them.
 */
export const NATIVE_CONTROL_ESCAPE_HATCH_FILES = [
  'app/main.tsx',
  'shared/components/ErrorBoundary.tsx',
  '**/*.test.tsx',
];

/** Package-boundary rules shared by ordinary files and the boot recovery files. */
export const externalUiSyntaxRule = [
  "error",
  ...removedUiLibrarySelectors,
  ...reactAriaOutsideAdapterSelectors,
  ...toastOutsideAdapterSelectors,
];

/** What `no-restricted-syntax` is set to outside `UI_ADAPTER_FILES`. */
export const appSyntaxRule = [
  ...externalUiSyntaxRule,
  ...nativeControlSelectors,
];

/** What `no-restricted-syntax` is set to inside `UI_ADAPTER_FILES`. */
export const adapterSyntaxRule = ["error", ...removedUiLibrarySelectors];

/**
 * Import bans that apply to every app file. Kept as a constant so the one module
 * that is allowed to break the payroll-keys ban (modules/salaries/**) can restate
 * the rest: flat config replaces a rule's value, it does not merge it.
 */
const baseRestrictedImportPatterns = [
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
];

const PAYROLL_KEYS_MESSAGE =
  "Use payrollMonthChanged / payrollChangedForAllMonths from @modules/salaries/lib/payrollFreshness.";

const payrollKeysPattern = {
  group: ["@modules/salaries/lib/queryKeys"],
  message: PAYROLL_KEYS_MESSAGE,
};

const restrictedImportsRule = (patterns) => ["error", { patterns }];

export default tseslint.config(
  {
    ignores: [
      "dist",
      "coverage",
      "node_modules",
    ],
  },
  {
    files: ["playwright.config.ts", "vite.config.ts", "vitest.config.ts", "tailwind.config.js", "e2e/**/*.ts"],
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
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/set-state-in-render": "off",
      "react-hooks/refs": "off",
      "react-hooks/purity": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/incompatible-library": "off",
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
       * - Tailwind + React Aria Components (via shared/components/ui) for UI
       * - lucide-react for icons
       * - No ad-hoc inline styles / random CSS imports
       *
       * `no-restricted-syntax` carries the single-UI-library guard and is set in
       * its own blocks at the bottom of this file, because it needs a different
       * value inside the adapter layer than outside it.
       */

      // Icons: lucide-react only; see baseRestrictedImportPatterns above.
      "no-restricted-imports": restrictedImportsRule([...baseRestrictedImportPatterns, payrollKeysPattern]),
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
    files: ["shared/**/*.{ts,tsx}"],
    ignores: ["**/*.test.ts", "**/*.test.tsx"],
    rules: {
      "no-restricted-imports": "off",
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            ...baseRestrictedImportPatterns,
            payrollKeysPattern,
            {
              // `allowTypeImports` keeps the runtime graph acyclic while still letting
              // shared code name a domain shape. Type imports are erased at build time.
              group: ["@modules/*"],
              allowTypeImports: true,
              message:
                "shared/ must not depend on a feature module at runtime. Move the code into the module that needs it, or import the type only.",
            },
          ],
        },
      ],
    },
  },
  {
    // services/ sits below modules/: no @modules/* import at all, not even a type.
    // Row types a service persists live in services/types and modules re-export them.
    files: ["services/**/*.{ts,tsx}"],
    ignores: ["**/*.test.ts", "**/*.test.tsx"],
    rules: {
      "no-restricted-imports": "off",
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            ...baseRestrictedImportPatterns,
            payrollKeysPattern,
            {
              group: ["@modules/*"],
              message: "services/ sits below modules/: move the type to services/types.",
            },
          ],
        },
      ],
    },
  },
  {
    // The payroll module owns its query keys; everyone else goes through payrollFreshness.
    // Tests may seed or probe the raw keys to assert on cache state.
    files: ["modules/salaries/**/*.{ts,tsx}", "**/*.test.ts", "**/*.test.tsx"],
    rules: { "no-restricted-imports": restrictedImportsRule(baseRestrictedImportPatterns) },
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

  // ── Single-UI-library guard ────────────────────────────────────────────────
  // These blocks are last on purpose: flat config replaces rather than merges
  // a rule's value, so the adapter block below must be the final word for the
  // files it names.
  {
    files: ["**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": appSyntaxRule },
  },
  {
    // Provider-independent recovery controls. Package boundaries still apply;
    // only the raw-control ban is lifted.
    files: NATIVE_CONTROL_ESCAPE_HATCH_FILES,
    rules: { "no-restricted-syntax": externalUiSyntaxRule },
  },
  {
    // The adapter layer — the one place React Aria may be imported. Everything else
    // reaches it through `@shared/components/ui/*`.
    files: UI_ADAPTER_FILES,
    rules: { "no-restricted-syntax": adapterSyntaxRule },
  },
);
