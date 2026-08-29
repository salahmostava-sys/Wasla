import {
  permissionsService,
  type PagePermission,
  type PermissionMap,
} from '@services/permissionsService';
import { userPermissionService, type PagePermissionRow } from '@services/userPermissionService';
import { DEFAULT_PERMISSIONS, type AppRole } from '@shared/hooks/usePermissions';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';
import { mergeEffectivePermissions } from '@shared/lib/effectivePermissions';
import { getDefaultPermissionUpserts, getPermissionUpserts } from '@shared/lib/permissionUpserts';

export type PermissionAction = 'view' | 'edit' | 'delete' | 'approve' | 'pay';

const ACTION_FIELD: Record<PermissionAction, keyof PagePermission> = {
  view: 'can_view',
  edit: 'can_edit',
  delete: 'can_delete',
  approve: 'can_approve',
  pay: 'can_pay',
};

/** Pure helper — use with a loaded permission map (e.g. from usePermissionMap). */
export function can(map: PermissionMap, resource: string, action: PermissionAction): boolean {
  if ((action === 'approve' || action === 'pay') && resource !== 'salaries') return false;
  const perms = map[resource];
  if (!perms) return false;
  return Boolean(perms[ACTION_FIELD[action]]);
}

export function getRoleDefaults(role: AppRole): Record<string, PagePermission> {
  const defaults = DEFAULT_PERMISSIONS[role] ?? DEFAULT_PERMISSIONS.viewer;
  const out: Record<string, PagePermission> = {};
  for (const { key } of PERMISSION_PAGE_ENTRIES) {
    const def = defaults[key] ?? {
      can_view: false,
      can_edit: false,
      can_delete: false,
      can_approve: false,
      can_pay: false,
    };
    out[key] = {
      ...def,
      can_approve: key === 'salaries' ? Boolean(def.can_approve) : false,
      can_pay: key === 'salaries' ? Boolean(def.can_pay) : false,
    };
  }
  return out;
}

export const permissionService = {
  getUserPermissions: permissionsService.getUserPermissions,

  getEffectivePermissions: async (userId: string, role: AppRole) => {
    const dbMap = await permissionsService.getUserPermissions(userId);
    return mergeEffectivePermissions(role, dbMap);
  },

  getPermissionUsers: userPermissionService.getProfiles,

  getUserPermissionRows: userPermissionService.getUserPermissions,

  getAllUserPermissionRows: userPermissionService.getAllUserPermissions,

  getRoleDefaults,

  updateUserPermissions: async (
    userId: string,
    matrix: Record<string, PagePermission>,
  ) => Promise.all(getPermissionUpserts(matrix, userId)),

  resetUserPermissionsToRoleDefaults: async (userId: string, role: AppRole) =>
    Promise.all(getDefaultPermissionUpserts(userId, role)),

  upsertRole: userPermissionService.upsertRole,

  can,
};

export type { PagePermission, PermissionMap, PagePermissionRow };
