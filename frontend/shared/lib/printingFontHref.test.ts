import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRINT_FONT_STYLESHEET_HREF } from './printing';

describe('PRINT_FONT_STYLESHEET_HREF', () => {
  it('is byte-identical to the font stylesheet link in index.html (cache hit)', () => {
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    const hrefs = [...html.matchAll(/href="(https:\/\/fonts\.googleapis\.com\/css2[^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toContain(PRINT_FONT_STYLESHEET_HREF);
  });
});
