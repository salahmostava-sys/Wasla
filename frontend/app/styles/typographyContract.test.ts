import { readApplicationStyles } from './testHelpers';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * DESIGN.md §3: IBM Plex Sans Arabic draws every letter and digit; Readex Pro is the
 * display face for page titles and headline figures. Nothing else.
 */
const stylesDirectory = path.dirname(fileURLToPath(import.meta.url));
const styles = readApplicationStyles(stylesDirectory);
const tailwindConfig = readFileSync(path.join(stylesDirectory, '../../tailwind.config.js'), 'utf8');

const stack = (name: string) => {
  const match = new RegExp(`^\\s*${name}:\\s*\\[([^\\]]*)\\]`, 'm').exec(tailwindConfig);
  return (match?.[1] ?? '').split(',').map((family) => family.trim().replace(/['"]/g, ''));
};

describe('typography contract', () => {
  it('loads both families with the weights the UI asks for', () => {
    expect(styles).toContain('family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700');
    expect(styles).toContain('family=Readex+Pro:wght@500;600;700');
  });

  it('retires the previous faces', () => {
    expect(styles).not.toMatch(/family=(Tajawal|Inter)\b/);
    expect(tailwindConfig).not.toMatch(/'(Tajawal|Inter)'/);
  });

  it('leads every text stack with IBM Plex Sans Arabic, including figures and mono', () => {
    for (const name of ['sans', 'arabic', 'numeric', 'mono']) {
      expect(stack(name)[0], `${name} stack`).toBe('IBM Plex Sans Arabic');
    }
    for (const token of ['--font-sans', '--font-ar', '--font-numeric']) {
      expect(styles).toMatch(new RegExp(`${token}:\\s*'IBM Plex Sans Arabic'`));
    }
  });

  it('uses Readex Pro only as the display face, with Plex behind it', () => {
    expect(stack('display').slice(0, 2)).toEqual(['Readex Pro', 'IBM Plex Sans Arabic']);
    expect(styles).toMatch(/--font-display:\s*'Readex Pro',\s*'IBM Plex Sans Arabic'/);
    expect(styles).toMatch(/\.page-title\s*\{[^}]*font-family:\s*var\(--font-display\)/s);
    expect(styles).toMatch(/\.kpi-value\s*\{[^}]*font-family:\s*var\(--font-display\)/s);
  });

  it('routes numeric utilities through --font-numeric with tabular figures', () => {
    expect(styles).toMatch(/\.tabular-nums\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
    expect(styles).toMatch(/\.data-table-numeric\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
  });
});
