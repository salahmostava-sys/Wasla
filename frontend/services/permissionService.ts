/**
 * Write actions of the Users & Permissions admin screen (UsersAndPermissions.tsx):
 * save a permission matrix, reset a user to their role's defaults.
 * See permissionsService.ts for how this differs from the two similarly named services.
 */
import type { PagePermission, PermissionMap } from '@services/permissionsService';
import { userPermissionService, type PagePermissionRow } from '@services/userPermissionService';
import type { AppRole } from '@shared/hooks/usePermissions';
import { getDefaultPermissionUpserts, getPermissionUpserts } from '@shared/lib/permissionUpserts';
import { can, type PermissionAction } from '@shared/lib/permissionActions';

export const permissionService = {
  getAllUserPermissionRows: userPermissionService.getAllUserPermissions,

  updateUserPermissions: async (
    userId: string,
    matrix: Record<string, PagePermission>,
  ) => Promise.all(getPermissionUpserts(matrix, userId)),

  resetUserPermissionsToRoleDefaults: async (userId: string, role: AppRole) =>
    Promise.all(getDefaultPermissionUpserts(userId, role)),
};

export type { PagePermission, PermissionMap, PagePermissionRow };
export { can };
export type { PermissionAction };
