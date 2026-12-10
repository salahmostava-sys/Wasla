import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRINT_FONT_STYLESHEET_HREF } from './printing';

describe('PRINT_FONT_STYLESHEET_HREF', () => {
  it('matches the print font prefetch without applying it to the app UI', () => {
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    const page = new DOMParser().parseFromString(html, 'text/html');
    const prefetches = [...page.querySelectorAll('link[rel="prefetch"][as="style"]')];
    expect(prefetches.map((link) => link.getAttribute('href'))).toContain(PRINT_FONT_STYLESHEET_HREF);
    const stylesheets = [...page.querySelectorAll('link[rel="stylesheet"]')];
    expect(stylesheets.map((link) => link.getAttribute('href'))).not.toContain(PRINT_FONT_STYLESHEET_HREF);
  });
});
