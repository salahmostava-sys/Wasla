import { readApplicationStyles } from './testHelpers';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * DESIGN.md §3: IBM Plex Sans Arabic draws every letter, label and heading; Inter draws
 * figures (KPI numbers, numeric columns, `font-mono`). Nothing else.
 */
const stylesDirectory = path.dirname(fileURLToPath(import.meta.url));
const styles = readApplicationStyles(stylesDirectory);
const indexHtml = readFileSync(path.join(stylesDirectory, '../../index.html'), 'utf8');
const tailwindConfig = readFileSync(path.join(stylesDirectory, '../../tailwind.config.js'), 'utf8');

const stack = (name: string) => {
  const match = new RegExp(String.raw`^\s*${name}:\s*\[([^\]]*)\]`, 'm').exec(tailwindConfig);
  return (match?.[1] ?? '').split(',').map((family) => family.trim().replace(/['"]/g, ''));
};

describe('typography contract', () => {
  it('loads both families from the HTML with the weights the UI asks for', () => {
    expect(indexHtml).toContain('family=IBM+Plex+Sans+Arabic:wght@400;500;600;700');
    expect(indexHtml).toContain('family=Inter:wght@500;600;700;800');
    expect(indexHtml).not.toContain('wght@300');
  });

  it('does not block CSS parsing with a font @import', () => {
    // Covers both `@import url("https://…")` and the bare `@import "https://…"` form.
    expect(styles).not.toMatch(/@import\s+(?:url\(\s*)?['"]?\s*https?:\/\//);
    expect(styles).not.toMatch(/@import[^;]*fonts\.googleapis\.com/);
  });

  it('retires the previous faces, Poppins included', () => {
    const retired = /family=(Noto\+Sans\+Arabic|Noto\+Kufi\+Arabic|Tajawal|Alexandria|Inter\+Tight|Readex\+Pro|Poppins)\b/;
    const page = new DOMParser().parseFromString(indexHtml, 'text/html');
    const stylesheets = [...page.querySelectorAll('link[rel="stylesheet"]')];
    expect(stylesheets.map((link) => link.getAttribute('href')).join('\n')).not.toMatch(retired);
    expect(styles).not.toMatch(retired);
    expect(tailwindConfig).not.toMatch(/['"](Noto Sans Arabic|Noto Kufi Arabic|Tajawal|Alexandria|Inter Tight|Readex Pro|Poppins)['"]/);
    expect(styles).not.toMatch(/'Noto (Sans|Kufi) Arabic'/);
  });

  it('leads the text stacks with IBM Plex Sans Arabic', () => {
    for (const name of ['sans', 'arabic', 'display']) {
      expect(stack(name)[0], `${name} stack`).toBe('IBM Plex Sans Arabic');
    }
    for (const token of ['--font-sans', '--font-ar', '--font-display']) {
      expect(styles).toMatch(new RegExp(String.raw`${token}:\s*'IBM Plex Sans Arabic'`));
    }
  });

  it('draws figures in Inter with IBM Plex Sans Arabic behind it for any Arabic', () => {
    for (const name of ['numeric', 'mono']) {
      expect(stack(name).slice(0, 2), `${name} stack`).toEqual(['Inter', 'IBM Plex Sans Arabic']);
    }
    expect(styles).toMatch(/--font-numeric:\s*'Inter',\s*'IBM Plex Sans Arabic'/);
  });

  it('sets page titles in the display face and KPI figures in Inter 800', () => {
    expect(styles).toMatch(/\.page-title\s*\{[^}]*font-family:\s*var\(--font-display\)/s);
    expect(styles).toMatch(/\.kpi-value\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
    expect(styles).toMatch(/\.kpi-value\s*\{[^}]*font-weight:\s*800/s);
  });

  it('prints in the same face: no print template still names Noto', () => {
    const files = import.meta.glob(['../../shared/lib/*.ts', '../../modules/**/*.{ts,tsx}', '!**/*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const offenders = Object.entries(files).filter(([, text]) => /Noto (Sans|Kufi) Arabic/.test(text)).map(([file]) => file);
    expect(offenders).toEqual([]);
  });

  it('routes numeric utilities through --font-numeric with tabular figures', () => {
    expect(styles).toMatch(/\.tabular-nums\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
    expect(styles).toMatch(/\.data-table-numeric\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
  });
});
