import { readApplicationStyles } from './testHelpers';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * DESIGN.md §3: Noto Sans Arabic draws every letter and digit; Noto Kufi Arabic is the
 * display face for page titles and headline figures. Nothing else.
 */
const stylesDirectory = path.dirname(fileURLToPath(import.meta.url));
const styles = readApplicationStyles(stylesDirectory);
const indexHtml = readFileSync(path.join(stylesDirectory, '../../index.html'), 'utf8');
const tailwindConfig = readFileSync(path.join(stylesDirectory, '../../tailwind.config.js'), 'utf8');

const stack = (name: string) => {
  const match = new RegExp(`^\\s*${name}:\\s*\\[([^\\]]*)\\]`, 'm').exec(tailwindConfig);
  return (match?.[1] ?? '').split(',').map((family) => family.trim().replace(/['"]/g, ''));
};

describe('typography contract', () => {
  it('loads both families from the HTML with the weights the UI asks for', () => {
    expect(indexHtml).toContain('family=Noto+Sans+Arabic:wght@400;500;600;700');
    expect(indexHtml).toContain('family=Noto+Kufi+Arabic:wght@500;600;700');
    expect(indexHtml).not.toContain('wght@300');
  });

  it('does not block CSS parsing with a font @import', () => {
    // Covers both `@import url("https://…")` and the bare `@import "https://…"` form.
    expect(styles).not.toMatch(/@import\s+(?:url\(\s*)?['"]?\s*https?:\/\//);
    expect(styles).not.toMatch(/@import[^;]*fonts\.googleapis\.com/);
  });

  it('retires the previous faces', () => {
    expect(styles).not.toMatch(/family=(Tajawal|Inter|IBM\+Plex\+Sans\+Arabic|Readex\+Pro)\b/);
    expect(indexHtml).not.toMatch(/family=(Tajawal|Inter|IBM\+Plex\+Sans\+Arabic|Readex\+Pro)\b/);
    expect(tailwindConfig).not.toMatch(/'(Tajawal|Inter|IBM Plex Sans Arabic|Readex Pro)'/);
  });

  it('leads every text stack with Noto Sans Arabic, including figures and mono', () => {
    for (const name of ['sans', 'arabic', 'numeric', 'mono']) {
      expect(stack(name)[0], `${name} stack`).toBe('Noto Sans Arabic');
    }
    for (const token of ['--font-sans', '--font-ar', '--font-numeric']) {
      expect(styles).toMatch(new RegExp(`${token}:\\s*'Noto Sans Arabic'`));
    }
  });

  it('uses Noto Kufi Arabic only as the display face, with Noto Sans behind it', () => {
    expect(stack('display').slice(0, 2)).toEqual(['Noto Kufi Arabic', 'Noto Sans Arabic']);
    expect(styles).toMatch(/--font-display:\s*'Noto Kufi Arabic',\s*'Noto Sans Arabic'/);
    expect(styles).toMatch(/\.page-title\s*\{[^}]*font-family:\s*var\(--font-display\)/s);
    expect(styles).toMatch(/\.kpi-value\s*\{[^}]*font-family:\s*var\(--font-display\)/s);
  });

  it('routes numeric utilities through --font-numeric with tabular figures', () => {
    expect(styles).toMatch(/\.tabular-nums\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
    expect(styles).toMatch(/\.data-table-numeric\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
  });
});
