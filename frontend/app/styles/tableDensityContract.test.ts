import { readApplicationStyles } from './testHelpers';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss, { type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

const stylesPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'index.css');
const styles = readApplicationStyles(path.dirname(stylesPath));
const stylesheet = postcss.parse(styles, { from: stylesPath });

const rulesFor = (selector: string) => {
  const matches: Rule[] = [];
  stylesheet.walkRules((rule) => {
    if (rule.selector === selector) matches.push(rule);
  });
  return matches;
};

const declarationValues = (selector: string, property: string) =>
  rulesFor(selector).flatMap((rule) => {
    const values: string[] = [];
    rule.walkDecls(property, (declaration) => {
      values.push(declaration.value);
    });
    return values;
  });

describe('table density contract', () => {
  it('does not impose row geometry on every table in the application shell', () => {
    expect(rulesFor('.app-content-shell th')).toHaveLength(0);
    expect(rulesFor('.app-content-shell td')).toHaveLength(0);
    expect(rulesFor('.app-content-shell th,\n  .app-content-shell td')).toHaveLength(0);
  });

  it('uses one compact operational height with explicit specialist exceptions', () => {
    expect(styles).toContain('--table-header-height: 2.5rem');
    expect(styles).toContain('--table-row-height: 2.5rem');
    expect(declarationValues('.ta-td', 'height')).toContain('var(--table-row-height)');
    expect(declarationValues('.data-table tbody td', 'height')).toContain(
      'var(--table-row-height)',
    );
    expect(declarationValues('.dense-grid-table tbody td', 'height')).toContain(
      'var(--table-row-height)',
    );
    expect(declarationValues('.employees-table .ta-td', 'height')).toContain('2.25rem');
    expect(declarationValues('.app-content-shell .salary-table td', 'height')).toContain(
      '2.625rem',
    );
  });

  it('rules every table header with the shared header hairline', () => {
    expect(declarationValues('.ta-th', 'border-bottom')).toContain(
      '1px solid var(--ds-table-header-rule)',
    );
    expect(declarationValues('.employees-table .ta-th', 'border-bottom')).toContain(
      '1px solid var(--ds-table-header-rule)',
    );
    expect(declarationValues('.data-table thead th', 'box-shadow')).toContain(
      '0 1px 0 var(--ds-table-header-rule)',
    );
    expect(declarationValues('.dense-grid-table thead th', 'box-shadow')).toContain(
      '0 1px 0 var(--ds-table-header-rule)',
    );
  });
});
