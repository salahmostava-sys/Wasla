/**
 * Keeps "Inter for numbers only" true.
 *
 * The rule is not enforced by any component — it is enforced by the fact that the
 * Inter file Google serves contains nothing but digits, so per-glyph fallback sends
 * every letter to Tajawal. That makes the `text=` parameter in index.css load-bearing:
 * add a single letter to it and Inter starts drawing that letter everywhere in the
 * app, in Arabic prose included, with no other file changing and nothing failing.
 *
 * DESIGN.md §3 records the decision; this test is what stops it from quietly drifting.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const stylesDirectory = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(stylesDirectory, '..', '..');

const indexCss = readFileSync(path.join(stylesDirectory, 'index.css'), 'utf8');
const tailwindConfig = readFileSync(path.join(frontendRoot, 'tailwind.config.js'), 'utf8');

/** The Inter @import, isolated from the Arabic text-font one above it. */
const interImport = (() => {
  const match = /@import url\((['"])(?<url>[^'"]*family=Inter[^'"]*)\1\)/.exec(indexCss);
  return match?.groups?.url ?? '';
})();

describe('Inter numerals subset', () => {
  it('is requested at all', () => {
    expect(interImport, 'Inter @import not found in index.css').not.toBe('');
  });

  it('requests digits and nothing else', () => {
    const subset = /[?&]text=([^&']*)/.exec(interImport)?.[1] ?? '';
    expect(subset, 'the `text=` subset parameter is missing — Google would serve the full font').not.toBe('');

    // Sorted so the assertion reads the same however the list is written.
    expect([...subset].sort().join('')).toBe('0123456789');
  });

  it('leads every font stack, since fallback is what routes digits to it', () => {
    const stacks = [...tailwindConfig.matchAll(/^\s*(sans|arabic|numeric|mono):\s*\[([^\]]*)\]/gms)];
    expect(stacks.length, 'expected four font stacks in tailwind.config.js').toBe(4);

    for (const [, name, body] of stacks) {
      const first = body.split(',')[0].trim().replace(/['"]/g, '');
      expect(first, `${name} does not start with Inter, so its digits would not use it`).toBe('Inter');
    }
  });

  it('keeps a real fallback after Inter, which every non-digit depends on', () => {
    // Inter carries ten glyphs. A stack of Inter alone would drop all prose to the
    // browser default.
    const stacks = [...tailwindConfig.matchAll(/^\s*(sans|arabic|numeric|mono):\s*\[([^\]]*)\]/gms)];
    for (const [, name, body] of stacks) {
      const families = body.split(',').map((f) => f.trim()).filter(Boolean);
      expect(families.length, `${name} has no fallback after Inter`).toBeGreaterThan(1);
    }
  });

  it('still asks for tabular figures, which the subset does not provide on its own', () => {
    // Fixed-width digits are what keep columns scannable; DESIGN.md §3 requires them.
    expect(indexCss).toContain('font-variant-numeric: tabular-nums');
  });
});
