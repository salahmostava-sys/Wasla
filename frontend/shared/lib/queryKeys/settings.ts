/**
 * Query keys for settings data.
 *
 * Company/system settings are organization-global in the current data model,
 * so they intentionally remain global keys. User/permission/audit settings
 * include the authenticated user id because their result can vary by caller.
 */
export const settingsQueryKeys = {
  companyBranding: ['settings', 'company-branding'] as const,
  systemSettings: ['settings', 'system-settings'] as const,
  tradeRegister: ['settings', 'trade-register'] as const,
  letterhead: ['settings', 'letterhead'] as const,
  letterheadImage: (path: string) => ['settings', 'letterhead', 'image', path] as const,
  profile: (uid: string) => ['settings', 'profile', uid] as const,
  users: (uid: string) => ['users-and-permissions', uid, 'rows'] as const,
  allPermissionRows: (uid: string) => ['users-and-permissions', uid, 'all-permission-rows'] as const,
  auditUsers: (uid: string) => ['audit-log-users', uid] as const,
  activityLog: (
    uid: string,
    page: number,
    pageSize: number,
    filterAction: string,
    filterTable: string,
    filterUserId: string,
    search: string,
  ) => ['activity-log', uid, page, pageSize, filterAction, filterTable, filterUserId, search] as const,
  salarySchemes: (uid: string) => ['salary-schemes', uid, 'page-data'] as const,
  telegramSettings: (uid: string) => ['settings', 'telegram', uid, 'settings'] as const,
  telegramStats: (uid: string) => ['settings', 'telegram', uid, 'dashboard-stats'] as const,
};
