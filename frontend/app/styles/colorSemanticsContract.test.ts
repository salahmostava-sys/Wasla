import { readApplicationStyles } from './testHelpers';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

const stylesPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'index.css');
const styles = readApplicationStyles(path.dirname(stylesPath));
const stylesheet = postcss.parse(styles, { from: stylesPath });

describe('semantic color contract', () => {
  it('gives secondary text its own ink step without overriding semantic utilities', () => {
    // Secondary copy is a distinct, lighter ink than primary copy — never the same
    // value, and never pure black (DESIGN.md §2).
    expect(styles).toContain('--muted-foreground: 144.00 5.15% 38.04%');
    expect(styles).toContain('--ds-on-surface-variant: #5c6660');
    expect(styles).not.toContain('--foreground: 0 0% 0%');

    stylesheet.walkRules((rule) => {
      if (rule.selector.includes('text-muted-foreground')) {
        expect(
          rule.nodes.some(
            (node) => node.type === 'decl' && node.prop === 'color' && node.important,
          ),
        ).toBe(false);
      }
    });
  });

  it('does not force a text color from generic table or palette selectors', () => {
    stylesheet.walkRules((rule) => {
      const isGenericTableCell = /(^|,)\s*(table|\.data-table).*tbody.*td/.test(rule.selector);
      const isPaletteBackground = /\.bg-(amber|yellow)-/.test(rule.selector);

      if (isGenericTableCell || isPaletteBackground) {
        expect(
          rule.nodes.some(
            (node) => node.type === 'decl' && node.prop === 'color' && node.important,
          ),
        ).toBe(false);
      }
    });
  });
});
