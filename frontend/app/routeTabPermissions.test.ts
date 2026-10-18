import { describe, expect, it } from 'vitest';
import { guardedTabPermission } from './routeTabPermissions';

describe('guardedTabPermission', () => {
  it('uses wallet permission only for the wallet tab', () => {
    expect(guardedTabPermission('orders', '?tab=wallet')).toBe('wallet');
    expect(guardedTabPermission('orders', '?tab=grid')).toBe('orders');
    expect(guardedTabPermission('orders', '?tab=unknown')).toBe('orders');
  });

  it('uses salary_schemes permission only for the schemes tab', () => {
    expect(guardedTabPermission('settings', '?tab=schemes')).toBe('salary_schemes');
    expect(guardedTabPermission('settings', '?tab=users')).toBe('settings');
    expect(guardedTabPermission('settings', '')).toBe('settings');
  });
});
