import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { navLinkClassName } from './SidebarNav';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = (relative: string) => readFileSync(path.join(here, relative), 'utf8');

describe('white rail nav item', () => {
  it('marks the current page with a pale primary pill and primary ink, 600', () => {
    const classes = navLinkClassName({ collapsed: false, nested: false, active: true }).split(' ');
    expect(classes).toEqual(expect.arrayContaining(['bg-sidebar-active', 'text-sidebar-active-foreground', 'font-semibold']));
    expect(classes).not.toContain('text-white');
  });

  it('draws other rows in secondary ink that darkens on a soft hover fill', () => {
    const classes = navLinkClassName({ collapsed: false, nested: false, active: false }).split(' ');
    expect(classes).toEqual(expect.arrayContaining([
      'text-sidebar-foreground', 'font-medium', 'hover:bg-sidebar-accent', 'hover:text-sidebar-accent-foreground',
    ]));
    expect(classes).not.toContain('hover:text-white');
  });

  it('is a 38px row with 12px corners', () => {
    const classes = navLinkClassName({ collapsed: false, nested: true, active: false }).split(' ');
    expect(classes).toEqual(expect.arrayContaining(['h-[38px]', 'rounded-lg']));
    expect(classes).not.toContain('h-9');
  });

  it('no sidebar or login-panel file still assumes a dark rail', () => {
    for (const file of ['SidebarNav.tsx', '../AppSidebar.tsx', '../../../modules/auth/components/LoginVisual.tsx']) {
      const text = source(file);
      expect(text, file).not.toMatch(/\btext-white\b/);
      expect(text, file).not.toMatch(/colorScheme:\s*'dark'/);
    }
  });

  it('opens the expanded rail at 250px', () => {
    expect(source('../AppSidebar.tsx')).toContain("'lg:w-[250px]'");
  });
});
