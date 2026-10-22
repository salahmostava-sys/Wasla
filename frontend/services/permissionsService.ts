/**
 * READ the current user's permission map (`user_permissions` → { key: PagePermission }).
 * Also owns the PagePermission / PermissionMap types.
 *
 * Three similarly named services, three jobs:
 *   permissionsService     — read one user's map (this file; used by the permission hooks)
 *   userPermissionService  — raw table access for the admin screen (profiles, roles, rows)
 *   permissionService      — the admin screen's write actions (save matrix, reset to role defaults)
 */
import { supabase } from '@services/supabase/client';
import { handleSupabaseError } from '@services/serviceError';

export interface PagePermission {
  can_view: boolean;
  can_edit: boolean;
  can_delete: boolean;
  /** Used only by financial workflows that require a separate approval step. */
  can_approve?: boolean;
  /** Used only by salary settlement after approval. */
  can_pay?: boolean;
}

export type PermissionMap = Record<string, PagePermission>;

export const permissionsService = {
  getUserPermissions: async (userId: string): Promise<PermissionMap> => {
    const { data, error } = await supabase
      .from('user_permissions')
      .select('permission_key, can_view, can_edit, can_delete, can_approve, can_pay')
      .eq('user_id', userId);

    if (error) handleSupabaseError(error, 'permissionsService.getUserPermissions');

    return Object.fromEntries((data ?? []).map((row) => [
      row.permission_key,
      {
        can_view: row.can_view,
        can_edit: row.can_edit,
        can_delete: row.can_delete,
        can_approve: row.can_approve,
        can_pay: row.can_pay,
      },
    ]));
  },
};
