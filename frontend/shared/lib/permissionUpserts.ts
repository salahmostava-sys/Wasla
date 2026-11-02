import { userPermissionService } from '@services/userPermissionService';
import { DEFAULT_PERMISSIONS, type AppRole, type PagePermission } from '@shared/constants/permissionDefaults';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';

export function getPermissionUpserts(matrix: Record<string, PagePermission>, userId: string) {
  return PERMISSION_PAGE_ENTRIES.map(({ key }) => {
    const cur = matrix[key];
    if (!cur) return Promise.resolve();
    return userPermissionService.upsertPermission(userId, key, cur);
  });
}

export function getDefaultPermissionUpserts(userId: string, role: AppRole) {
  const defaults = DEFAULT_PERMISSIONS[role] || DEFAULT_PERMISSIONS.viewer;
  return PERMISSION_PAGE_ENTRIES.map(({ key }) =>
    userPermissionService.upsertPermission(
      userId,
      key,
      defaults[key] ?? {
        can_view: false,
        can_edit: false,
        can_delete: false,
        can_approve: false,
        can_pay: false,
      },
    ),
  );
}
