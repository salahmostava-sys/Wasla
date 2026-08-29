import type { TFunction } from 'i18next';
import { userPermissionService } from '@services/userPermissionService';
import { auditService } from '@services/auditService';
import { getErrorMessage } from '@services/serviceError';
import { DEFAULT_PERMISSIONS, type AppRole, type PagePermission } from '@shared/hooks/usePermissions';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';
import type { AppLanguage } from '@app/i18n/language';
import { cn } from '@shared/lib/utils';
import {
  getDefaultPermissionUpserts as sharedGetDefaultPermissionUpserts,
  getPermissionUpserts as sharedGetPermissionUpserts,
} from '@shared/lib/permissionUpserts';

export type ProfileRow = {
  id: string;
  name: string | null;
  email: string | null;
  is_active: boolean | null;
  is_super_admin?: boolean | null;
};

export type UserRow = {
  id: string;
  name: string;
  email: string | null;
  isActive: boolean;
  isSuperAdmin: boolean;
  role: AppRole;
};

export const EMPTY_USER_ROWS: UserRow[] = [];

type UserRoleRow = {
  user_id: string;
  role: AppRole | null;
};

export function countActiveSuperAdmins(rows: UserRow[]): number {
  return rows.filter((row) => row.isSuperAdmin && row.isActive).length;
}

export function mergeProfilesWithRoles(profiles: ProfileRow[], roles: UserRoleRow[]): UserRow[] {
  const rolesByUserId = new Map(roles.map((roleRow) => [roleRow.user_id, roleRow.role ?? 'viewer']));

  return profiles.map((profile) => ({
    id: profile.id,
    name: profile.name ?? '',
    email: profile.email,
    isActive: profile.is_active ?? true,
    isSuperAdmin: profile.is_super_admin === true,
    role: rolesByUserId.get(profile.id) ?? 'viewer',
  }));
}

export async function fetchUserRows(): Promise<UserRow[]> {
  const [profiles, roles] = await Promise.all([
    userPermissionService.getProfiles(),
    userPermissionService.getUserRoles(),
  ]);

  return mergeProfilesWithRoles(profiles ?? [], roles ?? []);
}

export const ROLES: AppRole[] = ['admin', 'hr', 'finance', 'operations', 'viewer'];

export const ROLE_LABEL_KEYS: Record<AppRole, string> = {
  admin: 'admin',
  hr: 'hr_role',
  finance: 'finance_role',
  operations: 'operations_role',
  viewer: 'viewer',
};

export const EMPTY_NEW_USER_FORM = {
  name: '',
  email: '',
  password: '',
  role: 'viewer' as AppRole,
};

export type PermissionField = keyof PagePermission;

export const PERMISSION_COLUMNS: { field: PermissionField; labelKey: string }[] = [
  { field: 'can_view', labelKey: 'view' },
  { field: 'can_edit', labelKey: 'edit' },
  { field: 'can_delete', labelKey: 'delete' },
  { field: 'can_approve', labelKey: 'approve' },
  { field: 'can_pay', labelKey: 'pay' },
];

export type DbPermissionRow = {
  permission_key: string;
  can_view: boolean;
  can_edit: boolean;
  can_delete: boolean;
  can_approve: boolean;
  can_pay: boolean;
};

export type PermissionOverrideState = 'inherited' | 'custom_allow' | 'custom_deny';

export const PERMISSION_GROUPS: { id: string; labelKey: string; keys: string[] }[] = [
  {
    id: 'hr',
    labelKey: 'permissionGroupHr',
    keys: ['employees', 'attendance', 'leaves'],
  },
  {
    id: 'operations',
    labelKey: 'permissionGroupOperations',
    keys: [
      'orders',
      'apps',
      'app_settings',
      'vehicles',
      'maintenance',
      'vehicle_assignment',
      'fuel',
      'vehicle_report',
      'violation_resolver',
    ],
  },
  {
    id: 'finance',
    labelKey: 'permissionGroupFinance',
    keys: ['salaries', 'salary_schemes', 'advances', 'finance', 'wallet', 'treasury', 'employee_tiers'],
  },
  {
    id: 'administration',
    labelKey: 'permissionGroupAdministration',
    keys: ['settings', 'dashboard', 'alerts', 'ai_analytics'],
  },
];

export function getRoleDefaultValue(role: AppRole, pageKey: string, field: PermissionField): boolean {
  const def = DEFAULT_PERMISSIONS[role]?.[pageKey]?.[field];
  if ((field === 'can_approve' || field === 'can_pay') && pageKey !== 'salaries') return false;
  return Boolean(def);
}

export function getCellOverrideState(
  role: AppRole,
  effectiveValue: boolean,
  pageKey: string,
  field: PermissionField,
): PermissionOverrideState {
  const roleDefault = getRoleDefaultValue(role, pageKey, field);
  if (effectiveValue === roleDefault) return 'inherited';
  return effectiveValue ? 'custom_allow' : 'custom_deny';
}

export function permissionRowDiffersFromRole(role: AppRole, row: DbPermissionRow): boolean {
  for (const { field } of PERMISSION_COLUMNS) {
    if (!isPermissionFieldApplicable(row.permission_key, field)) continue;
    const roleVal = getRoleDefaultValue(role, row.permission_key, field);
    const rowVal =
      field === 'can_approve' || field === 'can_pay'
        ? row.permission_key === 'salaries' && Boolean(row[field])
        : Boolean(row[field]);
    if (roleVal !== rowVal) return true;
  }
  return false;
}

export function computeCustomPermissionUserIds(
  users: UserRow[],
  rows: { user_id: string; permission_key: string; can_view: boolean; can_edit: boolean; can_delete: boolean; can_approve: boolean; can_pay: boolean }[],
): Set<string> {
  const roleByUser = new Map(users.map((u) => [u.id, u.role]));
  const custom = new Set<string>();
  for (const row of rows) {
    const role = roleByUser.get(row.user_id) ?? 'viewer';
    if (permissionRowDiffersFromRole(role, row)) {
      custom.add(row.user_id);
    }
  }
  return custom;
}

export function cloneMatrix(matrix: Record<string, PagePermission>): Record<string, PagePermission> {
  const out: Record<string, PagePermission> = {};
  for (const [key, value] of Object.entries(matrix)) {
    out[key] = { ...value };
  }
  return out;
}

export function matricesEqual(a: Record<string, PagePermission>, b: Record<string, PagePermission>): boolean {
  for (const { key } of PERMISSION_PAGE_ENTRIES) {
    const left = a[key];
    const right = b[key];
    if (!left || !right) continue;
    for (const { field } of PERMISSION_COLUMNS) {
      if (!isPermissionFieldApplicable(key, field)) continue;
      if (Boolean(left[field]) !== Boolean(right[field])) return false;
    }
  }
  return true;
}

export type ActiveFilter = 'all' | 'active' | 'inactive';
export type RoleFilter = 'all' | AppRole;

export function filterUserRows(
  rows: UserRow[],
  searchQuery: string,
  roleFilter: RoleFilter,
  activeFilter: ActiveFilter,
): UserRow[] {
  const q = searchQuery.trim().toLowerCase();
  return rows.filter((row) => {
    if (roleFilter !== 'all' && row.role !== roleFilter) return false;
    if (activeFilter === 'active' && !row.isActive) return false;
    if (activeFilter === 'inactive' && row.isActive) return false;
    if (!q) return true;
    return row.name.toLowerCase().includes(q) || row.email?.toLowerCase().includes(q);
  });
}

/** Only the salaries page exposes approval and payment capability columns. */
export function isPermissionFieldApplicable(pageKey: string, field: PermissionField): boolean {
  return (field !== 'can_approve' && field !== 'can_pay') || pageKey === 'salaries';
}

export function getSearchClasses(isRTL: boolean) {
  return {
    icon: cn(
      'absolute top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground',
      isRTL ? 'right-3' : 'left-3',
    ),
    input: isRTL ? 'pr-9' : 'pl-9',
  };
}

export function getDirection(isRTL: boolean): 'rtl' | 'ltr' {
  return isRTL ? 'rtl' : 'ltr';
}

export function getPermissionPageLabel(
  entry: (typeof PERMISSION_PAGE_ENTRIES)[number],
  lang: AppLanguage,
) {
  return lang === 'ar' ? entry.labelAr : entry.labelEn;
}

export function buildRoleChangeMessage(
  t: TFunction,
  target: { user: UserRow; newRole: AppRole } | null,
): string {
  if (!target) return '';
  return t('changeRoleConfirm', {
    role: t(ROLE_LABEL_KEYS[target.newRole]),
    name: target.user.name || t('unnamedUser'),
  });
}

export function buildApplyDefaultsMessage(t: TFunction, user: UserRow | null): string {
  if (!user) return '';
  return t('applyRoleDefaultsConfirm', {
    role: t(ROLE_LABEL_KEYS[user.role]),
    name: user.name || t('unnamedUser'),
  });
}

/**
 * Merges saved permission rows onto the role's defaults, so a page the admin
 * never explicitly saved still renders with its role-appropriate checkboxes
 * instead of all-false. Approval and payment are forced off outside salaries
 * even if a stale row carries either field, since the UI never exposes them.
 */
export function mergeMatrix(
  role: AppRole,
  dbRows: {
    permission_key: string;
    can_view: boolean;
    can_edit: boolean;
    can_delete: boolean;
    can_approve: boolean;
    can_pay: boolean;
  }[]
): Record<string, PagePermission> {
  const defaults = DEFAULT_PERMISSIONS[role] || DEFAULT_PERMISSIONS.viewer;
  const dbMap = Object.fromEntries(dbRows.map((r) => [r.permission_key, r]));
  const out: Record<string, PagePermission> = {};
  for (const { key } of PERMISSION_PAGE_ENTRIES) {
    const row = dbMap[key];
    const def = defaults[key] ?? {
      can_view: false,
      can_edit: false,
      can_delete: false,
      can_approve: false,
      can_pay: false,
    };
    out[key] = row
      ? {
          can_view: row.can_view,
          can_edit: row.can_edit,
          can_delete: row.can_delete,
          can_approve: key === 'salaries' && row.can_approve,
          can_pay: key === 'salaries' && row.can_pay,
        }
      : {
          ...def,
          can_approve: key === 'salaries' && Boolean(def.can_approve),
          can_pay: key === 'salaries' && Boolean(def.can_pay),
        };
  }
  return out;
}

export function getPermissionUpserts(matrix: Record<string, PagePermission>, userId: string) {
  return sharedGetPermissionUpserts(matrix, userId);
}

export function getDefaultPermissionUpserts(userId: string, role: AppRole) {
  return sharedGetDefaultPermissionUpserts(userId, role);
}

export function validateUserForm(t: TFunction, name: string, email: string, password?: string): string | null {
  if (!name) return t('nameRequired');
  if (!email?.includes('@')) return t('invalidEmail');
  if (password !== undefined && password.length < 8) return t('passwordMinimum');
  return null;
}

export async function handleUserDeletion(params: {
  target: UserRow | null;
  currentUserId: string | null;
  authService: typeof import('@services/authService').authService;
  setDeletingUserId: (id: string | null) => void;
  setPermUserId: (id: string | null) => void;
  setDeleteTarget: (target: null) => void;
  refetchUsersData: () => Promise<unknown>;
  toast: (props: { title: string; description?: string; variant?: 'default' | 'destructive' }) => void;
  permUserId: string | null;
  t: TFunction;
}) {
  const { target, currentUserId, authService, setDeletingUserId, setPermUserId, setDeleteTarget, refetchUsersData, toast, permUserId, t } = params;
  if (!target) return;
  if (target.id === currentUserId) {
    toast({
      title: t('notAllowed'),
      description: t('cannotDeleteCurrentUser'),
      variant: 'destructive',
    });
    return;
  }

  setDeletingUserId(target.id);
  try {
    await authService.deleteManagedUser(target.id);
    await auditService.logAdminAction({
      action: 'users.delete',
      table_name: 'auth.users',
      record_id: target.id,
      meta: { name: target.name, email: target.email, role: target.role },
    });
    toast({ title: t('userDeleted') });
    if (permUserId === target.id) {
      setPermUserId(null);
    }
    setDeleteTarget(null);
    await refetchUsersData();
  } catch (err: unknown) {
    const message = getErrorMessage(err, t('userDeleteFailed'));
    toast({
      title: t('userDeleteFailed'),
      description: message,
      variant: 'destructive',
    });
  } finally {
    setDeletingUserId(null);
  }
}
