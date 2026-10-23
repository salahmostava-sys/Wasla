/**
 * Inter used to draw the app's digits through a `text=0123456789` subset. The
 * redesign retired it: IBM Plex Sans Arabic carries its own tabular figures, so
 * digits and the Arabic around them now come from one family (DESIGN.md §3).
 *
 * This file stays as the guard against the subset creeping back in alongside Plex,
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
  });

  it('draws figures in the text face with tabular alignment', () => {
    expect(tailwindConfig).toMatch(/numeric:\s*\['"IBM Plex Sans Arabic"'/);
    expect(indexCss).toMatch(/font-variant-numeric:\s*tabular-nums/);
  });
});
