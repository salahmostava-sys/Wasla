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

  it('keeps Tajawal as the prose font behind Inter, and IBM Plex behind it', () => {
    // Inter leads but only carries digits (see interNumerals.test.ts); Tajawal is what
    // actually renders every letter, so it must stay directly behind it.
    expect(tailwindConfig).toContain("sans: ['Inter', 'Tajawal', '\"IBM Plex Sans Arabic\"', 'sans-serif']");
    expect(tailwindConfig).toContain("numeric: ['Inter', '\"IBM Plex Sans Arabic\"', 'ui-sans-serif', 'sans-serif']");
  });

  it('routes numeric utilities through --font-numeric, which is what carries Inter to tables', () => {
    // These two set font-family directly and bypass the Tailwind stacks. If the variable
    // ever loses Inter, every table figure silently reverts while the config still claims it.
    expect(styles).toMatch(/\.tabular-nums\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
    expect(styles).toMatch(/\.data-table-numeric\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
    expect(styles).toMatch(/--font-numeric:\s*'Inter'/);
  });
});
