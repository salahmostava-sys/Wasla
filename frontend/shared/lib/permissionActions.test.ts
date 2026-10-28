import { describe, expect, it } from 'vitest';
import { can } from '@shared/lib/permissionActions';
import type { PermissionMap } from '@services/permissionsService';

const allowAll = { can_view: true, can_edit: true, can_delete: true, can_approve: true, can_pay: true };

describe('can', () => {
  it('allows approval on salaries and leaves when the map grants it', () => {
    const map: PermissionMap = { salaries: allowAll, leaves: allowAll };
    expect(can(map, 'salaries', 'approve')).toBe(true);
    expect(can(map, 'leaves', 'approve')).toBe(true);
  });

  it('allows payment on salaries only', () => {
    const map: PermissionMap = { salaries: allowAll, leaves: allowAll };
    expect(can(map, 'salaries', 'pay')).toBe(true);
    expect(can(map, 'leaves', 'pay')).toBe(false);
  });

  it('never allows approval or payment on other pages', () => {
    const map: PermissionMap = { orders: allowAll };
    expect(can(map, 'orders', 'approve')).toBe(false);
    expect(can(map, 'orders', 'pay')).toBe(false);
    expect(can(map, 'orders', 'edit')).toBe(true);
  });

  it('denies a page missing from the map', () => {
    expect(can({}, 'leaves', 'approve')).toBe(false);
  });
});
