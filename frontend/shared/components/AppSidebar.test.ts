import { describe, expect, it } from 'vitest';
import { ensureSectionOpenForActiveRoute } from './AppSidebar';

describe('ensureSectionOpenForActiveRoute', () => {
  const navGroups = [
    { key: 'hr', items: [{ path: '/employees' }] },
    { key: 'finance', items: [{ path: '/salaries' }] },
  ] as const;

  it('opens the active group without closing groups the user already opened', () => {
    const result = ensureSectionOpenForActiveRoute(
      { hr: true, finance: false },
      navGroups,
      (path) => path === '/salaries',
    );

    expect(result).toEqual({ hr: true, finance: true });
  });

  it('preserves the existing state when no navigation group matches the route', () => {
    const state = { hr: true, finance: false };

    expect(ensureSectionOpenForActiveRoute(state, navGroups, () => false)).toBe(state);
  });
});
