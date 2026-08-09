import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const stylesDirectory = path.dirname(fileURLToPath(import.meta.url));
const styles = readFileSync(path.join(stylesDirectory, 'index.css'), 'utf8');
const tailwindConfig = readFileSync(path.join(stylesDirectory, '../../tailwind.config.js'), 'utf8');

describe('typography contract', () => {
  it('loads the real Tajawal semibold face instead of synthesizing bold', () => {
    expect(styles).toContain('family=Tajawal:wght@300;400;500;600;700;800;900');
  });

  it('assigns IBM Plex Sans Arabic as primary font and assigns IBM Plex to numeric data', () => {
    expect(tailwindConfig).toContain("sans: ['\"IBM Plex Sans Arabic\"', 'Tajawal', 'sans-serif']");
    expect(tailwindConfig).toContain("numeric: ['\"IBM Plex Sans Arabic\"', 'ui-sans-serif', 'sans-serif']");
    expect(styles).toMatch(/\.tabular-nums\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
    expect(styles).toMatch(/\.data-table-numeric\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
  });
});
