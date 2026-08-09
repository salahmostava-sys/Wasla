import type { TFunction } from 'i18next';
import { userPermissionService } from '@services/userPermissionService';
import { auditService } from '@services/auditService';
import { getErrorMessage } from '@services/serviceError';
import { DEFAULT_PERMISSIONS, type AppRole, type PagePermission } from '@shared/hooks/usePermissions';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';
import type { AppLanguage } from '@app/i18n/language';
import { cn } from '@shared/lib/utils';

export type ProfileRow = {
  id: string;
  name: string | null;
  email: string | null;
  is_active: boolean | null;
};

export type UserRow = {
  id: string;
  name: string;
  email: string | null;
  isActive: boolean;
  role: AppRole;
};

export const EMPTY_USER_ROWS: UserRow[] = [];

type UserRoleRow = {
  user_id: string;
  role: AppRole | null;
};

export function mergeProfilesWithRoles(profiles: ProfileRow[], roles: UserRoleRow[]): UserRow[] {
  const rolesByUserId = new Map(roles.map((roleRow) => [roleRow.user_id, roleRow.role ?? 'viewer']));

  return profiles.map((profile) => ({
    id: profile.id,
    name: profile.name ?? '',
    email: profile.email,
    isActive: profile.is_active ?? true,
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
];

/** Only the salaries page exposes an approval step; every other page hides the column. */
export function isPermissionFieldApplicable(pageKey: string, field: PermissionField): boolean {
  return field !== 'can_approve' || pageKey === 'salaries';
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
 * instead of all-false. `can_approve` is forced off outside salaries even if a
 * stale row carries it, since the UI never exposes that column there.
 */
export function mergeMatrix(
  role: AppRole,
  dbRows: {
    permission_key: string;
    can_view: boolean;
    can_edit: boolean;
    can_delete: boolean;
    can_approve: boolean;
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
    };
    out[key] = row
      ? {
          can_view: row.can_view,
          can_edit: row.can_edit,
          can_delete: row.can_delete,
          can_approve: key === 'salaries' && row.can_approve,
        }
      : { ...def, can_approve: key === 'salaries' && Boolean(def.can_approve) };
  }
  return out;
}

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
      },
    )
  );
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
