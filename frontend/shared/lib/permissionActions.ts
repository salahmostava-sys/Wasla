import type { PagePermission, PermissionMap } from '@services/permissionsService';

export type PermissionAction = 'view' | 'edit' | 'delete' | 'approve' | 'pay';

const ACTION_FIELD: Record<PermissionAction, keyof PagePermission> = {
  view: 'can_view',
  edit: 'can_edit',
  delete: 'can_delete',
  approve: 'can_approve',
  pay: 'can_pay',
};

/** Pure helper for checking an already-loaded permission map. */
export function can(map: PermissionMap, resource: string, action: PermissionAction): boolean {
  if ((action === 'approve' || action === 'pay') && resource !== 'salaries') return false;
  const permissions = map[resource];
  return Boolean(permissions?.[ACTION_FIELD[action]]);
}
