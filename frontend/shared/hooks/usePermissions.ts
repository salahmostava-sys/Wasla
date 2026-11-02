import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@app/providers/AuthContext';
import { permissionsService, type PermissionMap } from '@services/permissionsService';
import type { PagePermission } from '@shared/constants/permissionDefaults';
import { can, type PermissionAction } from '@shared/lib/permissionActions';
import { mergeEffectivePermissions } from '@shared/lib/effectivePermissions';

const DENY_ALL: PagePermission = {
  can_view: false,
  can_edit: false,
  can_delete: false,
  can_approve: false,
  can_pay: false,
};

export const usePermissionMap = () => {
  const { user, role, isSuperAdmin } = useAuth();
  const query = useQuery({
    queryKey: ['permissions', user?.id ?? '__none__', role ?? 'viewer', isSuperAdmin] as const,
    enabled: Boolean(user?.id),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<PermissionMap> => {
      if (!user?.id) return {};
      const dbMap = await permissionsService.getUserPermissions(user.id);
      return mergeEffectivePermissions(role ?? 'viewer', dbMap, isSuperAdmin);
    },
  });

  const loading = Boolean(user) && query.isLoading;
  // A failed background refresh keeps the last map that loaded for this same user and
  // role (the key changes with either), so an open page is not swapped for an error
  // screen. Only a load that never succeeded is an error. The database's RLS policies
  // enforce access either way; this map only shapes the UI.
  const hasMap = query.data !== undefined;
  const permissionsByPage = user && !loading && hasMap ? query.data : {};
  const error = hasMap ? null : query.error;

  return { permissionsByPage, loading, error, refetch: query.refetch, isFetching: query.isFetching };
};

export const usePermissions = (pageKey: string) => {
  const { permissionsByPage, loading, error, refetch, isFetching } = usePermissionMap();
  const permissions = permissionsByPage[pageKey] ?? DENY_ALL;

  return { permissions, loading, error, refetch, isFetching };
};

export { can };
export type { PermissionAction };

export { DEFAULT_PERMISSIONS, type AppRole, type PagePermission } from '@shared/constants/permissionDefaults';
