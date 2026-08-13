/**
 * Effective permission resolution aligned with database precedence:
 * 1. inactive user -> deny (enforced in auth / PageGuard)
 * 2. isSuperAdmin -> allow all (must come from profiles.is_super_admin via backend — never client-only)
 * 3. explicit user_permissions row -> authoritative TRUE/FALSE
 * 4. missing row -> role template default
 */
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';
import { DEFAULT_PERMISSIONS, type AppRole, type PagePermission } from '@shared/hooks/usePermissions';
import type { PermissionMap } from '@services/permissionsService';

const EMPTY: PagePermission = {
  can_view: false,
  can_edit: false,
  can_delete: false,
  can_approve: false,
};

const FULL: PagePermission = {
  can_view: true,
  can_edit: true,
  can_delete: true,
  can_approve: true,
};

/** Merge DB rows onto role templates. Super Admin is unrestricted when flagged by backend. */
export function mergeEffectivePermissions(
  role: AppRole,
  dbMap: PermissionMap,
  isSuperAdmin = false,
): PermissionMap {
  if (isSuperAdmin) {
    const out: PermissionMap = {};
    for (const { key } of PERMISSION_PAGE_ENTRIES) {
      out[key] = {
        ...FULL,
        can_approve: key === 'salaries',
      };
    }
    return out;
  }

  const roleDefaults = DEFAULT_PERMISSIONS[role] ?? DEFAULT_PERMISSIONS.viewer;
  const out: PermissionMap = {};

  for (const { key } of PERMISSION_PAGE_ENTRIES) {
    const def = roleDefaults[key] ?? EMPTY;
    const row = dbMap[key];

    if (!row) {
      out[key] = {
        can_view: Boolean(def.can_view),
        can_edit: Boolean(def.can_edit),
        can_delete: Boolean(def.can_delete),
        can_approve: key === 'salaries' ? Boolean(def.can_approve) : false,
      };
      continue;
    }

    out[key] = {
      can_view: Boolean(row.can_view),
      can_edit: Boolean(row.can_edit),
      can_delete: Boolean(row.can_delete),
      can_approve: key === 'salaries' ? Boolean(row.can_approve) : false,
    };
  }

  return out;
}

/** True when a stored row differs from the role template for any applicable field. */
export function hasStoredOverride(role: AppRole, pageKey: string, row: PagePermission): boolean {
  const def = DEFAULT_PERMISSIONS[role]?.[pageKey] ?? EMPTY;
  for (const field of ['can_view', 'can_edit', 'can_delete', 'can_approve'] as const) {
    if (field === 'can_approve' && pageKey !== 'salaries') continue;
    const dbVal = field === 'can_approve' ? Boolean(row.can_approve) : Boolean(row[field]);
    const roleVal = field === 'can_approve' ? Boolean(def.can_approve) : Boolean(def[field]);
    if (dbVal !== roleVal) return true;
  }
  return false;
}
