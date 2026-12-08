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

  it('gives standard tables airy 52px rows and keeps the dense grids compact', () => {
    expect(styles).toContain('--table-header-height: 3rem');
    expect(styles).toContain('--table-row-height: 3.25rem');
    expect(styles).toContain('--table-header-height-dense: 2.5rem');
    expect(styles).toContain('--table-row-height-dense: 2.5rem');
    expect(declarationValues('.ta-td', 'height')).toContain('var(--table-row-height)');
    expect(declarationValues('.data-table tbody td', 'height')).toContain(
      'var(--table-row-height)',
    );
    expect(declarationValues('.dense-grid-table tbody td', 'height')).toContain(
      'var(--table-row-height-dense)',
    );
    expect(declarationValues('.dense-grid-table thead th', 'height')).toContain(
      'var(--table-header-height-dense)',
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

  it('draws headers white with secondary ink at 12.5px / 500', () => {
    expect(styles).toMatch(/:root\s*\{[^}]*--ds-table-header-bg:\s*#ffffff/s);
    expect(styles).toMatch(/:root\s*\{[^}]*--ds-table-header-text:\s*#5c6470/s);
    expect(styles).toMatch(/:root\s*\{[^}]*--ds-table-header-rule:\s*#e8ebf0/s);
    for (const selector of ['.ta-th', '.data-table thead th', '.dense-grid-table thead th', '.employees-table .ta-th']) {
      expect(declarationValues(selector, 'font-size'), selector).toContain('0.78125rem');
      expect(declarationValues(selector, 'font-weight'), selector).toContain('500');
    }
  });

  it('stripes only the dense grids; standard tables separate rows by hairline', () => {
    const striped: string[] = [];
    stylesheet.walkRules((rule) => {
      rule.walkDecls('background', (decl) => {
        if (decl.value === 'var(--ds-table-stripe)') striped.push(rule.selector);
      });
    });
    expect(striped.length).toBeGreaterThan(0);
    for (const selector of striped) {
      expect(selector).not.toMatch(/\.ta-table-wrap|\.data-table/);
    }
  });
});
