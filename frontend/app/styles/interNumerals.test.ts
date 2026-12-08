/**
 * Inter used to draw the app's digits through a `text=0123456789` subset. Figures are
 * now drawn by Inter Tight as a whole family (DESIGN.md §3), loaded from index.html.
 *
 * This file stays as the guard against a digit subset creeping back into the CSS,
 * which would put two digit designs side by side in the same table.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const stylesDirectory = path.dirname(fileURLToPath(import.meta.url));
const indexCss = readFileSync(path.join(stylesDirectory, 'index.css'), 'utf8');
const tailwindConfig = readFileSync(path.join(stylesDirectory, '../../tailwind.config.js'), 'utf8');

describe('numerals', () => {
  it('no longer loads an Inter digit subset', () => {
    expect(indexCss).not.toMatch(/family=Inter/);
    expect(indexCss).not.toMatch(/text=0123456789/);
  });

  it('draws figures in Inter Tight with tabular alignment', () => {
    expect(tailwindConfig).toMatch(/numeric:\s*\['"Inter Tight"'/);
    expect(indexCss).toMatch(/font-variant-numeric:\s*tabular-nums/);
  });
});
