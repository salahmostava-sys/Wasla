import { describe, expect, it } from 'vitest';
import {
  getRouteTitle,
  routeGroupTitleAr,
  routeGroupTitleEn,
  routePermission,
  routesManifest,
  type RouteGroup,
} from './routesManifest';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';

describe('routesManifest', () => {
  it('uses unique paths for sidebar entries', () => {
    const paths = routesManifest.filter((r) => r.sidebar).map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('defines Arabic and English titles for every route and group in use', () => {
    const groups = new Set<RouteGroup>();
    routesManifest.forEach((route) => {
      groups.add(route.group);
      expect(getRouteTitle(route, 'ar')).toMatch(/\S/);
      expect(getRouteTitle(route, 'en')).toMatch(/\S/);
    });
    groups.forEach((g) => {
      expect(routeGroupTitleAr[g]).toMatch(/\S/);
      expect(routeGroupTitleEn[g]).toMatch(/\S/);
    });
  });

  it('uses view_ permission tokens for gated sidebar routes', () => {
    for (const r of routesManifest) {
      if (!r.sidebar || !r.permission) continue;
      expect(r.permission).toBe(routePermission(r.permission.replace(/^view_/, '')));
    }
  });

  it('keeps permission-page entries in sync with gated routes', () => {
    const entryKeys = new Set(PERMISSION_PAGE_ENTRIES.map((entry) => entry.key));

    for (const route of routesManifest) {
      if (!route.sidebar || !route.permission) continue;
      expect(entryKeys.has(route.permission.replace(/^view_/, ''))).toBe(true);
    }
  });

  it('guards dashboard and wallet with their own permission keys', () => {
    const dash = routesManifest.find((r) => r.id === 'dashboard');
    const wallet = routesManifest.find((r) => r.id === 'wallet');

    expect(dash?.path).toBe('/');
    expect(dash?.permission).toBe(routePermission('dashboard'));
    expect(wallet?.path).toBe('/orders?tab=wallet');
    expect(wallet?.permission).toBe(routePermission('wallet'));
  });

  it('labels the employee tiers route as Communications without changing its path or permission', () => {
    const communications = routesManifest.find((route) => route.id === 'employee_tiers');

    expect(communications).toMatchObject({
      titleAr: 'الاتصالات',
      titleEn: 'Communications',
      path: '/employee-tiers',
      permission: routePermission('employee_tiers'),
    });
  });
});
