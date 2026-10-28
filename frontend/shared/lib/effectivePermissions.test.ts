import { describe, expect, it } from 'vitest';
import { mergeEffectivePermissions } from '@shared/lib/effectivePermissions';
import type { PermissionMap } from '@services/permissionsService';

describe('mergeEffectivePermissions', () => {
  it('uses role default when no user row exists for a resource', () => {
    const effective = mergeEffectivePermissions('finance', {
      employees: { can_view: true, can_edit: false, can_delete: false },
    });
    expect(effective.salaries.can_view).toBe(true);
    expect(effective.salaries.can_edit).toBe(true);
  });

  it('honours explicit custom DENY over finance role default (salaries:view)', () => {
    const dbMap: PermissionMap = {
      salaries: { can_view: false, can_edit: false, can_delete: false, can_approve: false },
    };
    const effective = mergeEffectivePermissions('finance', dbMap);
    expect(effective.salaries.can_view).toBe(false);
    expect(effective.salaries.can_edit).toBe(false);
  });

  it('honours explicit custom ALLOW over operations role default', () => {
    const dbMap: PermissionMap = {
      salaries: { can_view: true, can_edit: false, can_delete: false, can_approve: false },
    };
    const effective = mergeEffectivePermissions('operations', dbMap);
    expect(effective.salaries.can_view).toBe(true);
    expect(effective.salaries.can_edit).toBe(false);
  });

  it('allows super-admin unrestricted effective permissions when flagged by backend', () => {
    const dbMap: PermissionMap = {
      salaries: { can_view: false, can_edit: false, can_delete: false, can_approve: false },
    };
    const effective = mergeEffectivePermissions('viewer', dbMap, true);
    expect(effective.salaries.can_view).toBe(true);
    expect(effective.settings.can_edit).toBe(true);
  });

  it('carries leave approval from the saved row, so the leaves page shows its approve action', () => {
    const dbMap: PermissionMap = {
      leaves: { can_view: true, can_edit: true, can_delete: false, can_approve: true, can_pay: true },
    };
    const effective = mergeEffectivePermissions('viewer', dbMap);
    expect(effective.leaves.can_approve).toBe(true);
    expect(effective.leaves.can_pay).toBe(false);
  });

  it('drops approval on pages that do not expose it', () => {
    const dbMap: PermissionMap = {
      orders: { can_view: true, can_edit: true, can_delete: true, can_approve: true, can_pay: true },
    };
    const effective = mergeEffectivePermissions('admin', dbMap);
    expect(effective.orders.can_approve).toBe(false);
    expect(effective.orders.can_pay).toBe(false);
  });
});
