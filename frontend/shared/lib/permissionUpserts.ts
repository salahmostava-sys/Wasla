import { userPermissionService } from '@services/userPermissionService';
import { DEFAULT_PERMISSIONS, type AppRole, type PagePermission } from '@shared/constants/permissionDefaults';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';

export type PermissionUpsertRow = {
  user_id: string;
  permission_key: string;
  can_view: boolean;
  can_edit: boolean;
  can_delete: boolean;
  can_approve: boolean;
  can_pay: boolean;
};

const EMPTY_PERMISSION: PagePermission = {
  can_view: false,
  can_edit: false,
  can_delete: false,
  can_approve: false,
  can_pay: false,
};

export function buildPermissionRows(
  matrix: Record<string, PagePermission>,
  userId: string,
): PermissionUpsertRow[] {
  return PERMISSION_PAGE_ENTRIES.flatMap(({ key }) => {
    const cur = matrix[key];
    if (!cur) return [];
    return [{
      user_id: userId,
      permission_key: key,
      can_view: cur.can_view,
      can_edit: cur.can_edit,
      can_delete: cur.can_delete,
      can_approve: cur.can_approve ?? false,
      can_pay: cur.can_pay ?? false,
    }];
  });
}

export function buildDefaultPermissionRows(userId: string, role: AppRole): PermissionUpsertRow[] {
  const defaults = DEFAULT_PERMISSIONS[role] || DEFAULT_PERMISSIONS.viewer;
  return PERMISSION_PAGE_ENTRIES.map(({ key }) => {
    const perm = defaults[key] ?? EMPTY_PERMISSION;
    return {
      user_id: userId,
      permission_key: key,
      can_view: perm.can_view,
      can_edit: perm.can_edit,
      can_delete: perm.can_delete,
      can_approve: perm.can_approve ?? false,
      can_pay: perm.can_pay ?? false,
    };
  });
}

export function getPermissionUpserts(matrix: Record<string, PagePermission>, userId: string) {
  return [userPermissionService.upsertPermissionsBulk(buildPermissionRows(matrix, userId))];
}

export function getDefaultPermissionUpserts(userId: string, role: AppRole) {
  return [userPermissionService.upsertPermissionsBulk(buildDefaultPermissionRows(userId, role))];
}
