import { readApplicationStyles } from './testHelpers';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const stylesDirectory = path.dirname(fileURLToPath(import.meta.url));
const styles = readApplicationStyles(stylesDirectory);
const tailwindConfig = readFileSync(path.join(stylesDirectory, '../../tailwind.config.js'), 'utf8');

describe('typography contract', () => {
  it('loads the real Tajawal semibold face instead of synthesizing bold', () => {
    expect(styles).toContain('family=Tajawal:wght@300;400;500;600;700;800;900');
  });

  it('keeps Tajawal as the prose font behind Inter, and IBM Plex behind it', () => {
    // Inter leads but only carries digits (see interNumerals.test.ts); Tajawal is what
    // actually renders every letter, so it must stay directly behind it.
    expect(tailwindConfig).toContain(
      "sans: ['Inter', 'Tajawal', '\"IBM Plex Sans Arabic\"', 'sans-serif']",
    );
    expect(tailwindConfig).toContain(
      "numeric: ['Inter', 'Tajawal', '\"IBM Plex Sans Arabic\"', 'ui-sans-serif', 'sans-serif']",
    );
  });

  it('reaches Tajawal from every stack, including the two that are not prose stacks', () => {
    // `numeric` and `mono` are the stacks a component opts into for figures and IDs.
    // Without Tajawal in them, an Arabic word in such a cell — a status, a unit, a
    // dash-for-missing — renders in a different face than the row around it.
    const stacks = [
      ...tailwindConfig.matchAll(/^\s*(sans|arabic|numeric|mono):\s*\[([^\]]*)\]/gms),
    ];
    expect(stacks.length, 'expected four font stacks in tailwind.config.js').toBe(4);

    for (const [, name, body] of stacks) {
      const families = body.split(',').map((f) => f.trim().replace(/['"]/g, ''));
      expect(
        families,
        `${name} never reaches Tajawal, so its Arabic letters fall to a system font`,
      ).toContain('Tajawal');
      // A generic keyword is where fallback effectively stops, so Tajawal has to precede it.
      const generic = families.findIndex((f) => f === 'monospace' || f === 'sans-serif');
      if (generic !== -1) {
        expect(
          families.indexOf('Tajawal'),
          `${name} lists Tajawal after its generic family`,
        ).toBeLessThan(generic);
      }
    }
  });

  it('routes prose, Arabic and figure variables through Tajawal too', () => {
    // The Tailwind stacks are bypassed by every rule that reads these directly.
    for (const token of ['--font-sans', '--font-ar', '--font-numeric']) {
      expect(styles, `${token} does not include Tajawal`).toMatch(
        new RegExp(`${token}:\\s*'Inter',\\s*'Tajawal'`),
      );
    }
  });

  it('routes numeric utilities through --font-numeric, which is what carries Inter to tables', () => {
    // These two set font-family directly and bypass the Tailwind stacks. If the variable
    // ever loses Inter, every table figure silently reverts while the config still claims it.
    expect(styles).toMatch(/\.tabular-nums\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
    expect(styles).toMatch(/\.data-table-numeric\s*\{[^}]*font-family:\s*var\(--font-numeric\)/s);
    expect(styles).toMatch(/--font-numeric:\s*'Inter'/);
  });
});
