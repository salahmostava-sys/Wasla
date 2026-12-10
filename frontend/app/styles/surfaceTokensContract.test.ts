import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * Soft-surface tokens (DESIGN.md §2 / §4): the corner scale, the neutral-tinted card
 * shadow and the Tailwind names that resolve to them. Values come from index.css as
 * declared, so a token edit that drifts from the spec fails here.
 */
const stylesDirectory = path.dirname(fileURLToPath(import.meta.url));
const indexCss = readFileSync(path.join(stylesDirectory, 'index.css'), 'utf8');
const tailwindConfig = readFileSync(path.join(stylesDirectory, '../../tailwind.config.js'), 'utf8');
const stylesheet = postcss.parse(indexCss);

const tokens = (selector: string) => {
  const values: Record<string, string> = {};
  stylesheet.walkRules((rule) => {
    if (rule.selector.trim() !== selector) return;
    rule.walkDecls((decl) => {
      if (decl.prop.startsWith('--')) values[decl.prop] = decl.value.trim();
    });
  });
  return values;
};

const light = tokens(':root');
const dark = tokens('.dark');
const NEUTRAL_TINT = /rgba\(\s*14,\s*18,\s*16/;
const BLACK = /rgba\(\s*0,\s*0,\s*0/;

const componentsCss = postcss.parse(readFileSync(path.join(stylesDirectory, 'components.css'), 'utf8'));

const declarations = (selector: string, prop: string) => {
  const values: string[] = [];
  componentsCss.walkRules((rule) => {
    if (!rule.selectors.map((s) => s.trim()).includes(selector)) return;
    rule.walkDecls(prop, (decl) => { values.push(decl.value.trim()); });
  });
  return values;
};

describe('soft surface recipes', () => {
  it.each(['.ds-section', '.stat-card', '.ta-table-wrap'])('lifts %s with the card shadow', (selector) => {
    expect(declarations(selector, 'box-shadow')).toContain('var(--shadow-card)');
  });

  it('uses a shared neutral surface and only fills tiles that are emphasized or selected', () => {
    const tile = '.summary-tone-card[data-summary-tone]';
    expect(declarations(tile, 'background-color')).toContain('var(--ds-surface-lowest)');
    expect(declarations(tile, 'border')).toContain('1px solid var(--ds-outline-variant)');
    for (const state of ['[data-summary-emphasis]', "[aria-pressed='true']"]) {
      expect(declarations(tile + state, 'background-color')).toContain('var(--card-accent-fill)');
    }
  });

  it('no longer flattens the card shadow utilities inside the content shell', () => {
    componentsCss.walkRules((rule) => {
      if (!rule.selector.startsWith('.app-content-shell :is(.shadow')) return;
      expect(rule.selector).not.toContain('.shadow-sm');
      expect(rule.selector).not.toContain('.shadow-card');
    });
  });
});

describe('soft surface tokens', () => {
  it('sets the radius scale: chip 8, control 12, card 20, panel 20, dialog 24', () => {
    expect(light['--radius-sm']).toBe('0.5rem');
    expect(light['--radius-md']).toBe('0.75rem');
    expect(light['--radius-lg']).toBe('1.5rem');
    expect(light['--radius-xl']).toBe('1.5rem');
    expect(light['--radius-2xl']).toBe('1.5rem');
  });

  it('defines the light card shadows neutral-tinted, never black', () => {
    for (const token of ['--shadow-card', '--shadow-card-hover']) {
      expect(light[token]).toMatch(NEUTRAL_TINT);
      expect(light[token]).not.toMatch(BLACK);
    }
  });

  it('uses a short contact shadow on dark cards', () => {
    expect(dark['--shadow-card']).toBe('0 1px 2px rgba(0, 0, 0, 0.3)');
    expect(dark['--shadow-card-hover']).toBe('0 6px 18px rgba(0, 0, 0, 0.4)');
  });

  it('maps the tailwind card shadows to the tokens', () => {
    expect(tailwindConfig).toContain("'card':       'var(--shadow-card)'");
    expect(tailwindConfig).toContain("'card-hover': 'var(--shadow-card-hover)'");
  });
});

describe('palette (OneDashi surfaces with Wasla blue)', () => {
  it.each([
    ['--ds-canvas', '#f2f5f3'],
    ['--ds-surface', '#ffffff'],
    ['--ds-on-surface', '#151716'],
    ['--ds-on-surface-variant', '#5c6660'],
    ['--ds-border', '#eaeae8'],
    ['--ds-primary', '#25834b'],
    ['--ds-tile-primary', '#e8f4ea'],
    ['--ds-tile-success', '#e6f9e4'],
    ['--ds-tile-warning', '#fff1d0'],
    ['--ds-tile-destructive', '#ffe6e6'],
    ['--ds-tile-info', '#e4effc'],
    ['--ds-tile-neutral', '#f0f2f1'],
  ])('light %s is %s', (token, value) => {
    expect(light[token]).toBe(value);
  });

  it.each([
    ['--ds-canvas', '#0d100e'],
    ['--ds-surface', '#161918'],
    ['--ds-on-surface', '#edefee'],
    ['--ds-on-surface-variant', '#a3aca6'],
    ['--ds-border', '#262a28'],
    ['--ds-tile-primary', '#203b2b'],
    ['--ds-tile-success', '#16301a'],
    ['--ds-tile-warning', '#2d2512'],
    ['--ds-tile-destructive', '#34191a'],
    ['--ds-tile-info', '#15243a'],
    ['--ds-tile-neutral', '#212524'],
  ])('dark %s is %s', (token, value) => {
    expect(dark[token]).toBe(value);
  });
});
