import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Plain-DOM controls must show their focus ring for keyboard focus only; a bare `focus:` ring
// also appears after a mouse click, which reads as a stuck selection.
describe.each(['badge.tsx', 'overflow-menu.tsx', 'pagination.tsx'])('%s focus styling', (file) => {
  it('uses focus-visible: rather than a bare focus: variant', () => {
    const source = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), file), 'utf8');

    expect(source).not.toMatch(/(?<![\w:-])focus:/);
    expect(source).toMatch(/focus-visible:/);
  });
});
