import { describe, expect, it } from 'vitest';
import { mergeEffectivePermissions } from '@shared/lib/effectivePermissions';
import type { PermissionMap } from '@services/permissionsService';

describe('mergeEffectivePermissions', () => {
  it('denies every flag of a page without an explicit row (no role-template fallback)', () => {
    const effective = mergeEffectivePermissions({
      employees: { can_view: true, can_edit: false, can_delete: false },
    });
    expect(effective.salaries).toEqual({
      can_view: false, can_edit: false, can_delete: false, can_approve: false, can_pay: false,
    });
    expect(effective.settings.can_edit).toBe(false);
  });

  it('denies everything for a user without any row', () => {
    const effective = mergeEffectivePermissions({});
    for (const permission of Object.values(effective)) {
      expect(Object.values(permission).some(Boolean)).toBe(false);
    }
  });

  it('honours an explicit DENY row', () => {
    const dbMap: PermissionMap = {
      salaries: { can_view: false, can_edit: false, can_delete: false, can_approve: false },
    };
    const effective = mergeEffectivePermissions(dbMap);
    expect(effective.salaries.can_view).toBe(false);
    expect(effective.salaries.can_edit).toBe(false);
  });

  it('honours an explicit ALLOW row, flag by flag', () => {
    const dbMap: PermissionMap = {
      salaries: { can_view: true, can_edit: false, can_delete: false, can_approve: false },
    };
    const effective = mergeEffectivePermissions(dbMap);
    expect(effective.salaries.can_view).toBe(true);
    expect(effective.salaries.can_edit).toBe(false);
  });

  it('allows super-admin unrestricted effective permissions when flagged by backend', () => {
    const dbMap: PermissionMap = {
      salaries: { can_view: false, can_edit: false, can_delete: false, can_approve: false },
    };
    const effective = mergeEffectivePermissions(dbMap, true);
    expect(effective.salaries.can_view).toBe(true);
    expect(effective.settings.can_edit).toBe(true);
  });

  it('carries leave approval from the saved row, so the leaves page shows its approve action', () => {
    const dbMap: PermissionMap = {
      leaves: { can_view: true, can_edit: true, can_delete: false, can_approve: true, can_pay: true },
    };
    const effective = mergeEffectivePermissions(dbMap);
    expect(effective.leaves.can_approve).toBe(true);
    expect(effective.leaves.can_pay).toBe(false);
  });

  it('drops approval on pages that do not expose it', () => {
    const dbMap: PermissionMap = {
      orders: { can_view: true, can_edit: true, can_delete: true, can_approve: true, can_pay: true },
    };
    const effective = mergeEffectivePermissions(dbMap);
    expect(effective.orders.can_approve).toBe(false);
    expect(effective.orders.can_pay).toBe(false);
  });
});
