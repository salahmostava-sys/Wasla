/**
 * Proves the HeroUI duplication guard cannot be walked around.
 *
 * The guard's whole value is that it is not advisory, so the interesting cases
 * are the laundering routes: aliasing the import, re-exporting the component
 * from a local module, `export *`, and namespace imports. A banned component
 * that reaches app code through any of those is just as duplicated as a direct
 * import, and every downstream file would then import it from a path the guard
 * never inspects.
 *
 * Every banned name is checked through all three of direct import, aliased
 * import and named re-export — `Table` and `Toast` included explicitly, since
 * `Table` would otherwise be covered only by `Tab`'s prefix match and nothing
 * would notice if that coincidence went away.
 *
 * The rule options are read from eslint.config.js rather than restated here, so
 * this test fails if the real configuration is weakened.
 */
import { describe, expect, it } from 'vitest';
import { ESLint, type Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import eslintConfig, { heroUiGuardRule } from './eslint.config.js';

// The exported rule and the rule actually wired into the config must be the same
// object — otherwise this file could pass while app code runs unguarded.
const configuredBlock = (eslintConfig as Linter.Config[]).find(
  (block) => block?.rules?.['no-restricted-syntax'] !== undefined,
);

/**
 * Runs the real rule options over a snippet. Type-aware linting is deliberately
 * skipped: these selectors are purely syntactic, and `parserOptions.project`
 * would reject a filePath that does not exist on disk.
 */
const lint = async (code: string) => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ['**/*.tsx'],
        languageOptions: {
          parser: tseslint.parser as Linter.Parser,
          parserOptions: { ecmaFeatures: { jsx: true }, sourceType: 'module' },
        },
        rules: { 'no-restricted-syntax': heroUiGuardRule as Linter.RuleEntry },
      },
    ],
  });

  const [result] = await eslint.lintText(code, { filePath: 'heroui-guard-probe.tsx' });
  return result.messages;
};

const BANNED = [
  'Accordion', 'Alert', 'Autocomplete', 'Badge', 'Button', 'Card', 'Checkbox',
  'Chip', 'Drawer', 'Dropdown', 'Form', 'Input', 'Link', 'Menu', 'Modal',
  'Navbar', 'Pagination', 'Popover', 'Radio', 'ScrollShadow', 'Select',
  'Skeleton', 'Switch', 'Tabs', 'Table', 'Textarea', 'Toast', 'Tooltip',
  'Spinner', 'addToast',
];

// Multi-part families: banning the root must ban the sub-components too.
const BANNED_MEMBERS = [
  'ModalContent', 'ModalHeader', 'ModalBody', 'ModalFooter', 'CardBody',
  'CardHeader', 'CardFooter', 'DropdownMenu', 'DropdownItem', 'TableHeader',
  'TableBody', 'TableColumn', 'TableRow', 'TableCell', 'ToastProvider',
  'SelectItem', 'AccordionItem', 'NavbarItem', 'NavbarBrand',
];

const ADDITIVE = [
  'Calendar', 'RangeCalendar', 'DateInput', 'TimeInput', 'DatePicker',
  'DateRangePicker', 'NumberInput', 'InputOtp', 'Slider', 'Progress',
  'CircularProgress', 'Breadcrumbs', 'BreadcrumbItem', 'Snippet', 'Code', 'Kbd',
  'Image', 'Avatar', 'AvatarGroup', 'User', 'Listbox', 'Divider', 'Spacer',
];

describe('HeroUI guard wiring', () => {
  it('is the rule the real config uses, on the block that covers app code', () => {
    expect(configuredBlock).toBeDefined();
    expect(configuredBlock?.rules?.['no-restricted-syntax']).toBe(heroUiGuardRule);
    expect(configuredBlock?.files).toContain('**/*.{ts,tsx}');
  });

  it('covers import, named re-export, export-all and namespace routes', () => {
    const selectors = (heroUiGuardRule.slice(1) as { selector: string }[]).map((entry) => entry.selector);

    expect(selectors.some((s) => s.startsWith('ImportDeclaration') && s.includes('ImportSpecifier'))).toBe(true);
    expect(selectors.some((s) => s.startsWith('ExportNamedDeclaration'))).toBe(true);
    expect(selectors.some((s) => s.startsWith('ExportAllDeclaration'))).toBe(true);
    expect(selectors.some((s) => s.includes('ImportNamespaceSpecifier'))).toBe(true);
  });

  it('names Table and Toast in their own right, not via the Tab prefix', () => {
    const [, importRule] = heroUiGuardRule as [string, { selector: string }];

    expect(importRule.selector).toContain('|Table|');
    expect(importRule.selector).toContain('|Toast|');
  });
});

describe.each(BANNED)('banned component %s', (name) => {
  it('cannot be imported directly', async () => {
    const messages = await lint(`import { ${name} } from "@heroui/react";\nexport const x = ${name};`);
    expect(messages).toHaveLength(1);
    expect(messages[0].ruleId).toBe('no-restricted-syntax');
  });

  it('cannot be imported under an alias', async () => {
    const messages = await lint(`import { ${name} as Renamed } from "@heroui/react";\nexport const x = Renamed;`);
    expect(messages).toHaveLength(1);
    expect(messages[0].ruleId).toBe('no-restricted-syntax');
  });

  it('cannot be re-exported', async () => {
    const messages = await lint(`export { ${name} } from "@heroui/react";`);
    expect(messages).toHaveLength(1);
    expect(messages[0].message).toContain('Re-exporting');
  });

  it('cannot be re-exported under an alias', async () => {
    const messages = await lint(`export { ${name} as Renamed } from "@heroui/react";`);
    expect(messages).toHaveLength(1);
    expect(messages[0].message).toContain('Re-exporting');
  });
});

describe('banned component families', () => {
  it.each(BANNED_MEMBERS)('also blocks the sub-component %s', async (name) => {
    expect(await lint(`import { ${name} } from "@heroui/react";\nexport const x = ${name};`)).toHaveLength(1);
    expect(await lint(`export { ${name} } from "@heroui/react";`)).toHaveLength(1);
  });
});

describe('module-level bypasses', () => {
  it('rejects imports from a deep HeroUI subpackage', async () => {
    expect(await lint('import { Modal } from "@heroui/modal";\nexport const x = Modal;')).toHaveLength(1);
    expect(await lint('import { Table } from "@heroui/table";\nexport const x = Table;')).toHaveLength(1);
  });

  it('rejects a namespace import', async () => {
    const messages = await lint('import * as HeroUI from "@heroui/react";\nexport const x = HeroUI;');
    expect(messages).toHaveLength(1);
    expect(messages[0].message).toContain('namespace import');
  });

  it('rejects `export * from "@heroui/react"`', async () => {
    const messages = await lint('export * from "@heroui/react";');
    expect(messages).toHaveLength(1);
    expect(messages[0].message).toContain('export *');
  });

  it('rejects `export * as HeroUI from "@heroui/react"`', async () => {
    expect(await lint('export * as HeroUI from "@heroui/react";')).toHaveLength(1);
  });

  it('rejects a banned re-export even when mixed with an allowed one', async () => {
    const messages = await lint('export { DatePicker, Toast, Slider } from "@heroui/react";');
    expect(messages).toHaveLength(1);
    expect(messages[0].message).toContain('Re-exporting');
  });
});

describe('additive HeroUI components stay usable', () => {
  it('allows importing every component with no local equivalent', async () => {
    const messages = await lint(
      `import { ${ADDITIVE.join(', ')} } from "@heroui/react";\nexport const x = [${ADDITIVE.join(', ')}];`,
    );
    expect(messages).toEqual([]);
  });

  it('allows re-exporting them from a local barrel', async () => {
    expect(await lint(`export { ${ADDITIVE.join(', ')} } from "@heroui/react";`)).toEqual([]);
  });

  it('allows InputOtp even though Input is banned', async () => {
    expect(await lint('export { InputOtp } from "@heroui/react";')).toEqual([]);
    expect(await lint('export { Input } from "@heroui/react";')).toHaveLength(1);
  });

  it('leaves non-HeroUI packages alone', async () => {
    const messages = await lint(
      'import { Button } from "@shared/components/ui/button";\nexport { Card } from "@shared/components/ui/card";',
    );
    expect(messages).toEqual([]);
  });
});
