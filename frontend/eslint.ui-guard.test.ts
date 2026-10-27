/**
 * Proves the single-UI-library guard holds in both directions.
 *
 * The app has one component engine (React Aria Components) reached through one
 * adapter layer (`shared/components/ui`). Two things can undo that, and each has its
 * own rule:
 *
 *  - a feature file importing React Aria directly, which re-forks the design system
 *    because that component would be unstyled and carry React Aria's props while every
 *    other call site carries the adapter's;
 *  - HeroUI, Radix or cmdk coming back, which puts a *previous* library back in the
 *    tree alongside React Aria.
 *
 * So the interesting cases are the boundary (the same import, allowed in the adapter
 * layer and refused outside it) and the module-level routes a source-based ban has to
 * cover: `import`, `export … from`, `export *`, dynamic `import()` and `require()`.
 *
 * The rules are read from eslint.config.js rather than restated here, so weakening the
 * real configuration fails this file.
 */
import { describe, expect, it } from 'vitest';
import { ESLint, type Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import eslintConfig, {
  UI_ADAPTER_FILES,
  NATIVE_CONTROL_ESCAPE_HATCH_FILES,
  adapterSyntaxRule,
  appSyntaxRule,
  externalUiSyntaxRule,
  reactAriaOutsideAdapterSelectors,
  nativeControlSelectors,
  removedUiLibrarySelectors,
  toastOutsideAdapterSelectors,
} from './eslint.config.js';

const blocks = eslintConfig as Linter.Config[];

/** The last block that sets `no-restricted-syntax` wins for the files it names. */
const syntaxBlocks = blocks.filter((block) => block?.rules?.['no-restricted-syntax'] !== undefined);

/**
 * Runs a rule value over a snippet. Type-aware linting is deliberately skipped:
 * these selectors are purely syntactic, and `parserOptions.project` would reject
 * a filePath that does not exist on disk.
 */
const lintWith = async (rule: unknown, code: string) => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ['**/*.tsx'],
        languageOptions: {
          parser: tseslint.parser as Linter.Parser,
          parserOptions: { ecmaFeatures: { jsx: true }, sourceType: 'module' },
        },
        rules: { 'no-restricted-syntax': rule as Linter.RuleEntry },
      },
    ],
  });

  const [result] = await eslint.lintText(code, { filePath: 'guard-probe.tsx' });
  return result.messages;
};

/** A file outside `shared/components/ui` — i.e. ordinary feature code. */
const lintAppFile = (code: string) => lintWith(appSyntaxRule, code);

/** A file inside the adapter layer. */
const lintAdapterFile = (code: string) => lintWith(adapterSyntaxRule, code);

/** A provider-independent boot/error recovery file. */
const lintRecoveryFile = (code: string) => lintWith(externalUiSyntaxRule, code);

/** Every module-level route by which a package can enter a file. */
const routes = (source: string) => ({
  'named import': `import { Button } from "${source}";\nexport const x = Button;`,
  'aliased import': `import { Button as Btn } from "${source}";\nexport const x = Btn;`,
  'default import': `import Whatever from "${source}";\nexport const x = Whatever;`,
  'namespace import': `import * as Lib from "${source}";\nexport const x = Lib;`,
  'side-effect import': `import "${source}";`,
  'named re-export': `export { Button } from "${source}";`,
  'aliased re-export': `export { Button as Btn } from "${source}";`,
  'export *': `export * from "${source}";`,
  'export * as': `export * as Lib from "${source}";`,
  'dynamic import': `export const load = () => import("${source}");`,
  require: `export const lib = require("${source}");`,
});

const REACT_ARIA_SOURCES = [
  'react-aria-components',
  'react-aria',
  'react-stately',
  '@react-aria/interactions',
  '@react-stately/toggle',
];
const REMOVED_SOURCES = [
  '@heroui/react',
  '@heroui/modal',
  '@heroui/theme',
  '@radix-ui/react-dialog',
  '@radix-ui/react-slot',
  '@radix-ui/react-select',
  'cmdk',
  'cmdk/dist/index.js',
];

describe('guard wiring', () => {
  it('sets no-restricted-syntax for all TS/TSX, then narrows it for the adapter layer', () => {
    expect(syntaxBlocks).toHaveLength(3);

    const [appBlock, recoveryBlock, adapterBlock] = syntaxBlocks;
    expect(appBlock.files).toContain('**/*.{ts,tsx}');
    expect(appBlock.rules?.['no-restricted-syntax']).toBe(appSyntaxRule);
    expect(recoveryBlock.files).toBe(NATIVE_CONTROL_ESCAPE_HATCH_FILES);
    expect(recoveryBlock.rules?.['no-restricted-syntax']).toBe(externalUiSyntaxRule);
    expect(blocks.indexOf(recoveryBlock)).toBeGreaterThan(blocks.indexOf(appBlock));

    // The adapter block must come LAST: flat config replaces a rule value rather
    // than merging it, so an adapter block placed earlier would be overwritten by
    // the app-wide one and React Aria would be unimportable everywhere.
    expect(adapterBlock.files).toBe(UI_ADAPTER_FILES);
    expect(adapterBlock.rules?.['no-restricted-syntax']).toBe(adapterSyntaxRule);
    expect(blocks.indexOf(adapterBlock)).toBeGreaterThan(blocks.indexOf(appBlock));
  });

  it('scopes the adapter layer to shared/components/ui plus the React Aria provider', () => {
    expect(UI_ADAPTER_FILES).toContain('shared/components/ui/**/*.{ts,tsx}');
    expect(UI_ADAPTER_FILES).toContain('app/providers/ReactAriaProvider.tsx');

    // Nothing under modules/ may be listed — a feature file granted direct React Aria
    // access is exactly the fork this guard exists to prevent.
    expect(UI_ADAPTER_FILES.some((pattern) => pattern.startsWith('modules/'))).toBe(false);
  });

  it('carries the removed-library ban into the adapter layer too', () => {
    // The React Aria and toast bans are lifted inside the adapter layer; Radix/cmdk is not.
    expect(adapterSyntaxRule).toEqual(['error', ...removedUiLibrarySelectors]);
    expect(externalUiSyntaxRule).toEqual([
      'error',
      ...removedUiLibrarySelectors,
      ...reactAriaOutsideAdapterSelectors,
      ...toastOutsideAdapterSelectors,
    ]);
    expect(appSyntaxRule).toEqual([
      ...externalUiSyntaxRule,
      ...nativeControlSelectors,
    ]);
  });
});

describe('visible native controls cannot bypass the adapters', () => {
  const controls = [
    '<input type="text" defaultValue="query" />',
    '<button type="button">Save</button>',
    '<select><option value="x">X</option></select>',
    '<textarea defaultValue="note" />',
  ];

  it.each(controls)('refuses %s in feature code', async (code) => {
    const messages = await lintAppFile(`export const Probe = () => (${code});`);
    expect(messages).toHaveLength(1);
    expect(messages[0].message).toContain('shared adapters');
  });

  it.each(controls)('allows %s inside the adapter layer', async (code) => {
    expect(await lintAdapterFile(`export const Probe = () => (${code});`)).toEqual([]);
  });

  it.each(controls)('allows %s in provider-independent recovery files', async (code) => {
    expect(await lintRecoveryFile(`export const Probe = () => (${code});`)).toEqual([]);
  });

  it('allows a native file input as a hidden browser bridge', async () => {
    const code = 'export const Probe = () => <input className="hidden" type="file" />;';
    expect(await lintAppFile(code)).toEqual([]);
  });

  it('keeps the native-control escape hatch limited to recovery UI and test harnesses', () => {
    expect(NATIVE_CONTROL_ESCAPE_HATCH_FILES).toEqual([
      'app/main.tsx',
      'shared/components/ErrorBoundary.tsx',
      '**/*.test.tsx',
    ]);
  });
});

describe.each(REACT_ARIA_SOURCES)('React Aria via %s', (source) => {
  const cases = Object.entries(routes(source));

  it.each(cases)('is refused in feature code through a %s', async (_route, code) => {
    const messages = await lintAppFile(code);

    expect(messages).toHaveLength(1);
    expect(messages[0].ruleId).toBe('no-restricted-syntax');
    expect(messages[0].message).toContain('@shared/components/ui');
  });

  it.each(cases)('is allowed in the adapter layer through a %s', async (_route, code) => {
    expect(await lintAdapterFile(code)).toEqual([]);
  });
});

describe('the toast library is behind the same boundary', () => {
  const cases = Object.entries(routes('react-hot-toast'));

  it.each(cases)('is refused in feature code through a %s', async (_route, code) => {
    const messages = await lintAppFile(code);

    expect(messages).toHaveLength(1);
    expect(messages[0].message).toContain('@shared/components/ui/sonner');
  });

  it.each(cases)('is allowed in the adapter layer through a %s', async (_route, code) => {
    expect(await lintAdapterFile(code)).toEqual([]);
  });
});

describe.each(REMOVED_SOURCES)('removed library %s', (source) => {
  const cases = Object.entries(routes(source));

  it.each(cases)('is refused in feature code through a %s', async (_route, code) => {
    const messages = await lintAppFile(code);

    expect(messages).toHaveLength(1);
    expect(messages[0].message).toContain('not installed');
  });

  it.each(cases)('is refused in the adapter layer too, through a %s', async (_route, code) => {
    const messages = await lintAdapterFile(code);

    expect(messages).toHaveLength(1);
    expect(messages[0].message).toContain('not installed');
  });
});

describe('the guard stays off everything else', () => {
  const allowed = [
    'import { Button } from "@shared/components/ui/button";',
    'export { Card } from "@shared/components/ui/card";',
    'import { useQuery } from "@tanstack/react-query";',
    'import { Trash2 } from "lucide-react";',
    // Near-misses that must not be caught by an over-broad source pattern: a
    // package whose name merely starts with a banned prefix is a different package.
    'import x from "@heroui-community/plugin";\nexport const y = x;',
    'import y from "cmdkit";\nexport const z = y;',
  ];

  it.each(allowed)('allows %s', async (code) => {
    expect(await lintAppFile(code)).toEqual([]);
    expect(await lintAdapterFile(code)).toEqual([]);
  });
});
