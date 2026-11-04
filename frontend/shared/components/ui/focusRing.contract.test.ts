import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Plain-DOM controls must show their focus ring for keyboard focus only; a bare `focus:` ring
// also appears after a mouse click, which reads as a stuck selection.
describe.each(['badge.tsx', 'overflow-menu.tsx', 'pagination.tsx', 'date-picker-range.tsx', 'combobox.tsx'])('%s focus styling', (file) => {
  it('uses focus-visible: rather than a bare focus: variant', () => {
    const source = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), file), 'utf8');

    // Responsive/state-prefixed forms (`sm:focus:`, `hover:focus:`) are still bare focus; only
    // hyphenated variants (`focus-visible:`, `group-focus:`) and prose are excluded.
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/(?<![\w-])focus:/);
    expect(source).toMatch(/focus-visible:/);
  });
});

describe('date-field.tsx focus ring', () => {
  it('uses a solid ring on its buttons, not the faint 40% tint', () => {
    const source = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'date-field.tsx'), 'utf8');

    expect(source).not.toMatch(/focus-visible:ring-primary\/40/);
    expect(source).toMatch(/focus-visible:ring-2 focus-visible:ring-primary /);
  });
});
