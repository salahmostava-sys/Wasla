import { describe, expect, it } from 'vitest';
import { can } from '@services/permissionService';
import type { PermissionMap } from '@services/permissionsService';

describe('permissionService.can', () => {
  const map: PermissionMap = {
    employees: { can_view: true, can_edit: true, can_delete: false },
    salaries: { can_view: true, can_edit: false, can_delete: false, can_approve: true, can_pay: false },
    orders: { can_view: false, can_edit: false, can_delete: false },
  };

  it('returns true when the resource grants the action', () => {
    expect(can(map, 'employees', 'view')).toBe(true);
    expect(can(map, 'employees', 'edit')).toBe(true);
    expect(can(map, 'salaries', 'approve')).toBe(true);
  });

  it('returns false when the resource denies the action', () => {
    expect(can(map, 'employees', 'delete')).toBe(false);
    expect(can(map, 'orders', 'view')).toBe(false);
    expect(can(map, 'salaries', 'edit')).toBe(false);
  });

  it('denies approve outside salaries even if a stale row carries it', () => {
    const stale: PermissionMap = {
      orders: { can_view: true, can_edit: false, can_delete: false, can_approve: true },
    };
    expect(can(stale, 'orders', 'approve')).toBe(false);
  });

  it('keeps payment separate from salary approval', () => {
    expect(can(map, 'salaries', 'approve')).toBe(true);
    expect(can(map, 'salaries', 'pay')).toBe(false);
  });

  it('returns false for unknown resources', () => {
    expect(can(map, 'missing', 'view')).toBe(false);
  });
});
