import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@app/providers/AuthContext';
import {
  permissionsService,
  type PagePermission,
  type PermissionMap,
} from '@services/permissionsService';
import { can, type PermissionAction } from '@shared/lib/permissionActions';
import { mergeEffectivePermissions } from '@shared/lib/effectivePermissions';

type AppRole = 'admin' | 'hr' | 'finance' | 'operations' | 'viewer';

const DENY_ALL: PagePermission = {
  can_view: false,
  can_edit: false,
  can_delete: false,
  can_approve: false,
  can_pay: false,
};

/**
 * DEFAULT_PERMISSIONS — role templates for seeding user_permissions and UI fallback
 * when a per-user row is missing. Effective checks always prefer explicit user rows.
 *
 * Database enforcement: private.has_permission() + RLS (no finance/hr/operations bypass).
 */
const DEFAULT_PERMISSIONS: Record<AppRole, Record<string, PagePermission>> = {
  admin: {
    employees: { can_view: true, can_edit: true, can_delete: true },
    dashboard: { can_view: true, can_edit: false, can_delete: false },
    attendance: { can_view: true, can_edit: true, can_delete: true },
    leaves: { can_view: true, can_edit: true, can_delete: true, can_approve: true },
    orders: { can_view: true, can_edit: true, can_delete: true },
    ai_analytics: { can_view: true, can_edit: true, can_delete: true },
    salaries: { can_view: true, can_edit: true, can_delete: true, can_approve: true, can_pay: true },
    advances: { can_view: true, can_edit: true, can_delete: true },
    vehicles: { can_view: true, can_edit: true, can_delete: true },
    alerts: { can_view: true, can_edit: true, can_delete: true },
    settings: { can_view: true, can_edit: true, can_delete: true },
    apps: { can_view: true, can_edit: true, can_delete: true },
    app_settings: { can_view: true, can_edit: true, can_delete: true },
    violation_resolver: { can_view: true, can_edit: true, can_delete: true },
    vehicle_assignment: { can_view: true, can_edit: true, can_delete: true },
    fuel: { can_view: true, can_edit: true, can_delete: true },
    maintenance: { can_view: true, can_edit: true, can_delete: true },
    vehicle_report: { can_view: true, can_edit: true, can_delete: true },
    employee_tiers: { can_view: true, can_edit: true, can_delete: true },
    salary_schemes: { can_view: true, can_edit: true, can_delete: true },
    finance: { can_view: true, can_edit: true, can_delete: true },
    wallet: { can_view: true, can_edit: true, can_delete: true },
    treasury: { can_view: true, can_edit: true, can_delete: true },
  },
  hr: {
    employees: { can_view: true, can_edit: true, can_delete: false },
    attendance: { can_view: true, can_edit: true, can_delete: false },
    leaves: { can_view: true, can_edit: true, can_delete: false, can_approve: true },
    orders: { can_view: true, can_edit: false, can_delete: false },
    ai_analytics: { can_view: true, can_edit: false, can_delete: false },
    salaries: { can_view: true, can_edit: false, can_delete: false },
    advances: { can_view: true, can_edit: false, can_delete: false },
    vehicles: { can_view: true, can_edit: false, can_delete: false },
    dashboard: { can_view: true, can_edit: false, can_delete: false },
    alerts: { can_view: true, can_edit: true, can_delete: false },
    settings: { can_view: false, can_edit: false, can_delete: false },
    apps: { can_view: true, can_edit: false, can_delete: false },
    app_settings: { can_view: true, can_edit: false, can_delete: false },
    violation_resolver: { can_view: false, can_edit: false, can_delete: false },
    vehicle_assignment: { can_view: true, can_edit: false, can_delete: false },
    fuel: { can_view: true, can_edit: false, can_delete: false },
    maintenance: { can_view: false, can_edit: false, can_delete: false },
    vehicle_report: { can_view: false, can_edit: false, can_delete: false },
    employee_tiers: { can_view: true, can_edit: true, can_delete: true },
    salary_schemes: { can_view: true, can_edit: false, can_delete: false },
    finance: { can_view: false, can_edit: false, can_delete: false },
    wallet: { can_view: false, can_edit: false, can_delete: false },
    treasury: { can_view: false, can_edit: false, can_delete: false },
  },
  finance: {
    employees: { can_view: true, can_edit: false, can_delete: false },
    attendance: { can_view: true, can_edit: false, can_delete: false },
    leaves: { can_view: true, can_edit: false, can_delete: false },
    orders: { can_view: true, can_edit: false, can_delete: false },
    ai_analytics: { can_view: true, can_edit: false, can_delete: false },
    salaries: { can_view: true, can_edit: true, can_delete: false, can_approve: true, can_pay: true },
    advances: { can_view: true, can_edit: true, can_delete: false },
    vehicles: { can_view: false, can_edit: false, can_delete: false },
    alerts: { can_view: true, can_edit: false, can_delete: false },
    settings: { can_view: false, can_edit: false, can_delete: false },
    apps: { can_view: true, can_edit: false, can_delete: false },
    app_settings: { can_view: true, can_edit: false, can_delete: false },
    violation_resolver: { can_view: true, can_edit: true, can_delete: true },
    vehicle_assignment: { can_view: true, can_edit: false, can_delete: false },
    fuel: { can_view: true, can_edit: true, can_delete: true },
    dashboard: { can_view: true, can_edit: false, can_delete: false },
    maintenance: { can_view: true, can_edit: false, can_delete: false },
    vehicle_report: { can_view: true, can_edit: false, can_delete: false },
    employee_tiers: { can_view: true, can_edit: false, can_delete: false },
    salary_schemes: { can_view: true, can_edit: true, can_delete: false },
    finance: { can_view: true, can_edit: true, can_delete: true },
    wallet: { can_view: true, can_edit: true, can_delete: false },
    treasury: { can_view: true, can_edit: true, can_delete: true },
  },
  operations: {
    employees: { can_view: true, can_edit: true, can_delete: false },
    attendance: { can_view: false, can_edit: false, can_delete: false },
    leaves: { can_view: false, can_edit: false, can_delete: false },
    orders: { can_view: true, can_edit: true, can_delete: false },
    ai_analytics: { can_view: true, can_edit: false, can_delete: false },
    finance: { can_view: false, can_edit: false, can_delete: false },
    salaries: { can_view: false, can_edit: false, can_delete: false },
    advances: { can_view: false, can_edit: false, can_delete: false },
    vehicles: { can_view: true, can_edit: true, can_delete: false },
    alerts: { can_view: true, can_edit: false, can_delete: false },
    settings: { can_view: false, can_edit: false, can_delete: false },
    apps: { can_view: true, can_edit: false, can_delete: false },
    app_settings: { can_view: true, can_edit: false, can_delete: false },
    violation_resolver: { can_view: false, can_edit: false, can_delete: false },
    vehicle_assignment: { can_view: true, can_edit: false, can_delete: false },
    fuel: { can_view: true, can_edit: false, can_delete: false },
    maintenance: { can_view: true, can_edit: true, can_delete: true },
    vehicle_report: { can_view: true, can_edit: true, can_delete: true },
    employee_tiers: { can_view: true, can_edit: false, can_delete: false },
    salary_schemes: { can_view: false, can_edit: false, can_delete: false },
    wallet: { can_view: true, can_edit: false, can_delete: false },
    treasury: { can_view: false, can_edit: false, can_delete: false },
    dashboard: { can_view: true, can_edit: false, can_delete: false },
  },
  viewer: {
    dashboard: { can_view: false, can_edit: false, can_delete: false },
    employees: { can_view: false, can_edit: false, can_delete: false },
    attendance: { can_view: false, can_edit: false, can_delete: false },
    leaves: { can_view: false, can_edit: false, can_delete: false },
    orders: { can_view: false, can_edit: false, can_delete: false },
    ai_analytics: { can_view: false, can_edit: false, can_delete: false },
    finance: { can_view: false, can_edit: false, can_delete: false },
    salaries: { can_view: false, can_edit: false, can_delete: false },
    advances: { can_view: false, can_edit: false, can_delete: false },
    vehicles: { can_view: false, can_edit: false, can_delete: false },
    alerts: { can_view: true, can_edit: false, can_delete: false },
    settings: { can_view: false, can_edit: false, can_delete: false },
    apps: { can_view: false, can_edit: false, can_delete: false },
    app_settings: { can_view: false, can_edit: false, can_delete: false },
    violation_resolver: { can_view: false, can_edit: false, can_delete: false },
    vehicle_assignment: { can_view: false, can_edit: false, can_delete: false },
    fuel: { can_view: false, can_edit: false, can_delete: false },
    maintenance: { can_view: true, can_edit: false, can_delete: false },
    vehicle_report: { can_view: true, can_edit: false, can_delete: false },
    employee_tiers: { can_view: false, can_edit: false, can_delete: false },
    salary_schemes: { can_view: false, can_edit: false, can_delete: false },
    wallet: { can_view: false, can_edit: false, can_delete: false },
    treasury: { can_view: false, can_edit: false, can_delete: false },
  },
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

export { DEFAULT_PERMISSIONS };
export type { PagePermission } from '@services/permissionsService';
export type { AppRole };
