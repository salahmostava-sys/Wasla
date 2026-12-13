/**
 * Raw Supabase access behind the Users & Permissions admin screen: profiles,
 * user_roles and user_permissions rows. No business rules here.
 * See permissionsService.ts for how this differs from the two similarly named services.
 */
import { supabase } from '@services/supabase/client';
import type { Database } from '@services/supabase/types';
import { ServiceError, toServiceError } from '@services/serviceError';
import { fetchAllPages } from '@shared/lib/supabaseUtils';

export type PagePermissionRow = {
  permission_key: string;
  can_view: boolean;
  can_edit: boolean;
  can_delete: boolean;
  can_approve: boolean;
  can_pay: boolean;
};

export const userPermissionService = {
  getProfiles: async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, name, email, is_active, is_super_admin')
      .order('name');
    if (error) throw toServiceError(error, 'userPermissionService.getProfiles');
    return data ?? [];
  },

  getUserRoles: async () => {
    const { data, error } = await supabase.from('user_roles').select('id, user_id, role');
    if (error) throw toServiceError(error, 'userPermissionService.getUserRoles');
    return data ?? [];
  },

  getUserPermissions: async (userId: string) => {
    const { data, error } = await supabase
      .from('user_permissions')
      .select('permission_key, can_view, can_edit, can_delete, can_approve, can_pay')
      .eq('user_id', userId);
    if (error) throw toServiceError(error, 'userPermissionService.getUserPermissions');
    return data ?? [];
  },

  getAllUserPermissions: async () => {
    try {
      return await fetchAllPages(async (offset, limit) => await supabase
        .from('user_permissions')
        .select('user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay')
        .order('user_id', { ascending: true })
        .order('permission_key', { ascending: true })
        .range(offset, offset + limit - 1));
    } catch (error) {
      throw toServiceError(error, 'userPermissionService.getAllUserPermissions');
    }
  },

  upsertPermissionsBulk: async (
    rows: Array<{
      user_id: string;
      permission_key: string;
      can_view: boolean;
      can_edit: boolean;
      can_delete: boolean;
      can_approve: boolean;
      can_pay: boolean;
    }>,
  ) => {
    if (rows.length === 0) return;
    const { error } = await supabase
      .from('user_permissions')
      .upsert(rows, { onConflict: 'user_id,permission_key' });
    if (error) throw toServiceError(error, 'userPermissionService.upsertPermissionsBulk');
  },

  /** Persist the frontend-selected permission row. Roles are templates, not the saved source of truth. */
  upsertPermission: async (
    userId: string,
    permissionKey: string,
    perms: { can_view: boolean; can_edit: boolean; can_delete: boolean; can_approve?: boolean; can_pay?: boolean }
  ) => {
    const { error } = await supabase.from('user_permissions').upsert(
      {
        user_id: userId,
        permission_key: permissionKey,
        can_view: perms.can_view,
        can_edit: perms.can_edit,
        can_delete: perms.can_delete,
        can_approve: perms.can_approve ?? false,
        can_pay: perms.can_pay ?? false,
      },
      { onConflict: 'user_id,permission_key' }
    );
    if (error) throw toServiceError(error, 'userPermissionService.upsertPermission');
  },

  deletePermission: async (userId: string, permissionKey: string) => {
    const { error } = await supabase.from('user_permissions').delete().eq('user_id', userId).eq('permission_key', permissionKey);
    if (error) throw toServiceError(error, 'userPermissionService.deletePermission');
  },

  updateSuperAdminStatus: async (userId: string, isSuperAdmin: boolean) => {
    const { error } = await supabase
      .from('profiles')
      .update({ is_super_admin: isSuperAdmin })
      .eq('id', userId);
    if (error) throw toServiceError(error, 'userPermissionService.updateSuperAdminStatus');
  },

  upsertRole: async (userId: string, role: string) => {
    type AppRole = Database['public']['Enums']['app_role'];
    const typedRole = role as AppRole;
    const { data: existing, error: existingError } = await supabase
      .from('user_roles')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();
    if (existingError) throw toServiceError(existingError, 'userPermissionService.upsertRole.select');
    if (existing?.id) {
      const { data, error } = await supabase.from('user_roles').update({ role: typedRole }).eq('id', existing.id).select('id');
      if (error) throw toServiceError(error, 'userPermissionService.upsertRole.update');
      if (!data?.length) throw new ServiceError('Role change not permitted');
      return;
    }
    const { error } = await supabase.from('user_roles').insert({ user_id: userId, role: typedRole });
    if (error) throw toServiceError(error, 'userPermissionService.upsertRole.insert');
  },
};
