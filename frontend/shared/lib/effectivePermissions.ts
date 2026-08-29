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
  can_pay: false,
};

const FULL: PagePermission = {
  can_view: true,
  can_edit: true,
  can_delete: true,
  can_approve: true,
  can_pay: true,
};

function normalizePagePermission(source: PagePermission, pageKey: string): PagePermission {
  const isSalaryPage = pageKey === 'salaries';
  return {
    can_view: Boolean(source.can_view),
    can_edit: Boolean(source.can_edit),
    can_delete: Boolean(source.can_delete),
    can_approve: isSalaryPage && Boolean(source.can_approve),
    can_pay: isSalaryPage && Boolean(source.can_pay),
  };
}

/** Merge DB rows onto role templates. Super Admin is unrestricted when flagged by backend. */
export function mergeEffectivePermissions(
  role: AppRole,
  dbMap: PermissionMap,
  isSuperAdmin = false,
): PermissionMap {
  const roleDefaults = DEFAULT_PERMISSIONS[role] ?? DEFAULT_PERMISSIONS.viewer;
  return Object.fromEntries(PERMISSION_PAGE_ENTRIES.map(({ key }) => [
    key,
    normalizePagePermission(
      isSuperAdmin ? FULL : dbMap[key] ?? roleDefaults[key] ?? EMPTY,
      key,
    ),
  ]));
}

/** True when a stored row differs from the role template for any applicable field. */
export function hasStoredOverride(role: AppRole, pageKey: string, row: PagePermission): boolean {
  const def = DEFAULT_PERMISSIONS[role]?.[pageKey] ?? EMPTY;
  for (const field of ['can_view', 'can_edit', 'can_delete', 'can_approve', 'can_pay'] as const) {
    if ((field === 'can_approve' || field === 'can_pay') && pageKey !== 'salaries') continue;
    const dbVal = Boolean(row[field]);
    const roleVal = Boolean(def[field]);
    if (dbVal !== roleVal) return true;
  }
  return false;
}
