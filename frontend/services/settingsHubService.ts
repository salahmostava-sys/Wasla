import { supabase } from '@services/supabase/client';
import { subMonths } from 'date-fns';
import { validateUploadFile } from '@shared/lib/validation';
import { authService } from '@services/authService';
import { toServiceError } from '@services/serviceError';
import { createPagedResult } from '@shared/types/pagination';
import { sanitizePostgrestOrValue } from '@shared/lib/security';
import { sanitizeStoragePath } from '@shared/lib/storagePath';

const EXPORT_TABLE_ALLOWLIST = new Set([
  'audit_log',
  'admin_action_log',
  'profiles',
  'employees',
  'vehicles',
  'apps',
  'daily_orders',
  'attendance',
  'advances',
  'salary_records',
  'system_settings',
]);

/** Search JSON text fields without applying ILIKE to the UUID record column. */
function auditSearchFilter(search: string): string {
  const term = sanitizePostgrestOrValue(search.trim());
  const fields = [
    'table_name', 'action', 'old_value->>name', 'new_value->>name',
    'old_value->>id', 'new_value->>id', 'old_value->>notes', 'new_value->>notes',
    'old_value->>license_plate', 'new_value->>license_plate',
    'old_value->>letter_number', 'new_value->>letter_number',
  ];
  const filters = fields.map(field => `${field}.ilike.%${term}%`);
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(search.trim())) {
    filters.push(`record_id.eq.${search.trim()}`);
  }
  return filters.join(',');
}

export interface TradeRegisterSettings {
  id: string;
  name: string | null;
  name_en: string | null;
  cr_number: string | null;
  notes: string | null;
  created_at: string;
  mol_establishment_number: string | null;
  address: string | null;
  employer_iban: string | null;
  employer_bank_code: string | null;
  tax_number: string | null;
}

export interface TradeRegisterWps {
  name: string | null;
  mol_establishment_number: string | null;
  employer_iban: string | null;
  employer_bank_code: string | null;
}

const SAFE_TRADE_REGISTER_SELECT = [
  'id',
  'name',
  'name_en',
  'cr_number',
  'notes',
  'created_at',
  'mol_establishment_number',
  'address',
  'tax_number',
].join(', ');

function getSafeAvatarPublicUrl(path: string, operation: string) {
  const safePath = sanitizeStoragePath(path);
  if (!safePath) {
    throw toServiceError(new Error('Invalid storage path'), operation);
  }
  return supabase.storage.from('avatars').getPublicUrl(safePath);
}

/** Max rows per settings backup export (paginated). */
const EXPORT_MAX_ROWS = 10_000;
const EXPORT_PAGE_SIZE = 1_000;

/**
 * Tables included in the full project backup (download + restore).
 * Kept separate from EXPORT_TABLE_ALLOWLIST (used by the audit-log export screen),
 * since the full backup intentionally excludes sensitive/system-only tables like
 * `profiles`, `audit_log`, and `system_settings`.
 */
export const BACKUP_TABLES = [
  'employees', 'attendance', 'advances', 'advance_installments', 'daily_orders',
  'employee_apps', 'apps', 'salary_schemes', 'salary_records', 'external_deductions',
  'vehicles', 'vehicle_assignments', 'alerts',
] as const;

const BACKUP_TABLE_SET = new Set<string>(BACKUP_TABLES);

/** Max rows restored per table per call, and batch size for upserts. */
const RESTORE_MAX_ROWS_PER_TABLE = 10_000;
const RESTORE_BATCH_SIZE = 500;

const getNameLabelsById = async (
  table: 'employees' | 'apps',
  ids: string[],
  context: string,
) => {
  if (ids.length === 0) return {};
  const uniqueIds = [...new Set(ids)];
  const chunks = Array.from({ length: Math.ceil(uniqueIds.length / 100) }, (_, i) =>
    uniqueIds.slice(i * 100, (i + 1) * 100),
  );
  const pages = await Promise.all(chunks.map(async (chunk) => {
    const { data, error } = await supabase
      .from(table)
      .select('id, name')
      .in('id', chunk);
    if (error) throw toServiceError(error, context);
    return data ?? [];
  }));
  return Object.fromEntries(pages.flat().map((row) => [row.id, row.name] as const));
};

interface ActivityLogQuery {
  action: string;
  table: string;
  search: string;
  userId: string;
  pagination: { from: number; to: number } | { limit: number };
}

async function fetchActivityRows(queryOptions: ActivityLogQuery) {
  const cutoff = subMonths(new Date(), 2).toISOString();
  const { action, table, search, userId, pagination } = queryOptions;
  const fetchFrom = (source: 'activity_log_entries' | 'audit_log') => {
    const base = source === 'activity_log_entries'
      ? supabase.from('activity_log_entries').select('*', { count: 'exact' })
      : supabase.from('audit_log').select('*', { count: 'exact' });
    let query = base.gte('created_at', cutoff)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });
    if (action !== 'all') query = query.eq('action', action);
    if (table !== 'all') query = query.eq('table_name', table);
    if (userId !== 'all') query = query.eq('user_id', userId);
    if (search.trim()) query = query.or(auditSearchFilter(search));
    return 'limit' in pagination ? query.limit(pagination.limit) : query.range(pagination.from, pagination.to);
  };

  const activityResponse = await fetchFrom('activity_log_entries');
  if (activityResponse.error?.code === 'PGRST205' || activityResponse.error?.code === '42P01') {
    return fetchFrom('audit_log');
  }
  return activityResponse;
}

export const settingsHubService = {
  getCurrentUserId: async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw toServiceError(error, 'settingsHubService.getCurrentUserId');
    return data.session?.user?.id ?? null;
  },

  getAuditLogs: async (
    from: number,
    to: number,
    filterAction: string,
    filterTable: string,
    search: string,
    filterUserId = 'all',
  ) => {
    const { data, error, count } = await fetchActivityRows({
      action: filterAction,
      table: filterTable,
      search,
      userId: filterUserId,
      pagination: { from, to },
    });
    if (error) throw toServiceError(error, 'settingsHubService.getAuditLogs');
    return createPagedResult({
      rows: data,
      total: count,
      page: Math.floor(from / Math.max(1, to - from + 1)) + 1,
      pageSize: Math.max(1, to - from + 1),
    });
  },

  getAuditProfilesByIds: async (userIds: string[]) => {
    if (userIds.length === 0) return [];
    const uniqueIds = [...new Set(userIds)];
    const chunks = Array.from({ length: Math.ceil(uniqueIds.length / 100) }, (_, i) =>
      uniqueIds.slice(i * 100, (i + 1) * 100),
    );
    const pages = await Promise.all(chunks.map(async (chunk) => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, name, email')
        .in('id', chunk);
      if (error) throw toServiceError(error, 'settingsHubService.getAuditProfilesByIds');
      return data ?? [];
    }));
    return pages.flat();
  },

  getAuditReferenceLabels: async ({
    employeeIds,
    appIds,
  }: {
    employeeIds: string[];
    appIds: string[];
  }) => {
    const [employeeLabels, appLabels] = await Promise.all([
      getNameLabelsById('employees', employeeIds, 'settingsHubService.getAuditReferenceLabels.employees'),
      getNameLabelsById('apps', appIds, 'settingsHubService.getAuditReferenceLabels.apps'),
    ]);

    return { ...employeeLabels, ...appLabels };
  },

  /**
   * Fetch all user profiles for the activity-log user filter.
   */
  getAuditUsers: async () => {
    const { data: profiles, error } = await supabase
      .from('profiles')
      .select('id, name, email')
      .order('name', { ascending: true });
    if (error) throw toServiceError(error, 'settingsHubService.getAuditUsers');

    return (profiles ?? []).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'ar'));
  },

  /**
   * Export up to 2000 matching audit logs with resolved user names and a truncation flag.
   */
  getAuditLogsForExport: async (filterAction = 'all', filterTable = 'all', search = '', filterUserId = 'all') => {
    const { data, error, count } = await fetchActivityRows({
      action: filterAction,
      table: filterTable,
      search,
      userId: filterUserId,
      pagination: { limit: 2000 },
    });
    if (error) throw toServiceError(error, 'settingsHubService.getAuditLogsForExport');
    const rows = data ?? [];

    // Resolve user IDs → names (chunked to avoid HTTP 414, surfacing errors instead of silent fallback)
    const userIds = [...new Set(rows.map(l => l.user_id).filter(Boolean))] as string[];
    const profileMap: Record<string, { name: string | null; email: string | null }> = {};
    if (userIds.length > 0) {
      const chunks = Array.from({ length: Math.ceil(userIds.length / 100) }, (_, i) =>
        userIds.slice(i * 100, (i + 1) * 100),
      );
      const profilePages = await Promise.all(chunks.map(async (chunk) => {
        const { data: profiles, error: profilesError } = await supabase
          .from('profiles')
          .select('id, name, email')
          .in('id', chunk);
        if (profilesError) throw toServiceError(profilesError, 'settingsHubService.getAuditLogsForExport.profiles');
        return profiles ?? [];
      }));
      profilePages.flat().forEach(p => { profileMap[p.id] = { name: p.name, email: p.email }; });
    }

    return {
      rows: rows.map(row => ({
        ...row,
        user_name: row.user_id ? (profileMap[row.user_id]?.name ?? 'غير معروف') : 'النظام',
        user_email: row.user_id ? (profileMap[row.user_id]?.email ?? '') : '',
      })),
      truncated: (count ?? rows.length) > rows.length,
    };
  },

  getProfileByUserId: async (userId: string) => {
    const { data, error } = await supabase.from('profiles').select('name, avatar_url').eq('id', userId).maybeSingle();
    if (error) throw toServiceError(error, 'settingsHubService.getProfileByUserId');
    return data;
  },
  uploadAvatar: async (path: string, file: File) => {
    const safePath = sanitizeStoragePath(path);
    if (!safePath) {
      throw toServiceError(new Error('Invalid storage path'), 'settingsHubService.uploadAvatar.path');
    }
    if (safePath.includes('..') || safePath.startsWith('/') || !/^[A-Za-z0-9/_\-.]+$/.test(safePath)) {
      throw toServiceError(new Error('Unsafe storage path'), 'settingsHubService.uploadAvatar.path');
    }
    const validation = validateUploadFile(file, {
      allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
    });
    if (!validation.valid) {
      throw toServiceError(
        new Error('error' in validation ? validation.error : 'Invalid file'),
        'settingsHubService.uploadAvatar.validation'
      );
    }
    const { data, error } = await supabase.storage.from('avatars').upload(safePath, file, { upsert: true });
    if (error) throw toServiceError(error, 'settingsHubService.uploadAvatar');
    if (!data) throw toServiceError(new Error('Upload returned no data'), 'settingsHubService.uploadAvatar');
    return data;
  },
  getAvatarPublicUrl: (path: string) => getSafeAvatarPublicUrl(path, 'settingsHubService.getAvatarPublicUrl.path'),
  updateProfileByUserId: async (userId: string, payload: Record<string, unknown>) => {
    const { error } = await supabase.from('profiles').update(payload as never).eq('id', userId);
    if (error) throw toServiceError(error, 'settingsHubService.updateProfileByUserId');
  },
  updatePassword: (password: string) => authService.updatePassword(password),
  changePassword: (currentPassword: string, newPassword: string) =>
    authService.changePassword(currentPassword, newPassword),

  getTradeRegisterForSettings: async (): Promise<TradeRegisterSettings | null> => {
    const { data, error } = await supabase.rpc('get_trade_register_for_settings' as never);
    if (error) throw toServiceError(error, 'settingsHubService.getTradeRegisterForSettings');
    return ((data as unknown as TradeRegisterSettings[] | null) ?? [])[0] ?? null;
  },
  getTradeRegisterForWps: async (): Promise<TradeRegisterWps | null> => {
    const { data, error } = await supabase.rpc('get_trade_register_for_wps' as never);
    if (error) throw toServiceError(error, 'settingsHubService.getTradeRegisterForWps');
    return ((data as unknown as TradeRegisterWps[] | null) ?? [])[0] ?? null;
  },
  getCompanyBranding: async () => {
    const { data, error } = await supabase.rpc('get_company_branding' as never);
    if (error) throw toServiceError(error, 'settingsHubService.getCompanyBranding');
    const brandingRows = data as unknown as Array<{
      name: string;
      name_en: string | null;
      mol_establishment_number: string | null;
      cr_number: string | null;
      tax_number: string | null;
      address: string | null;
    }> | null;
    return brandingRows?.[0] ?? null;
  },
  uploadCompanyLogo: async (path: string, file: File) => {
    const safePath = sanitizeStoragePath(path);
    if (!safePath) {
      throw toServiceError(new Error('Invalid storage path'), 'settingsHubService.uploadCompanyLogo.path');
    }
    if (safePath.includes('..') || safePath.startsWith('/') || !/^[A-Za-z0-9/_\-.]+$/.test(safePath)) {
      throw toServiceError(new Error('Unsafe storage path'), 'settingsHubService.uploadCompanyLogo.path');
    }
    // SVG is rejected: the avatars bucket is public and SVG can carry script.
    const validation = validateUploadFile(file, {
      allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
    });
    if (!validation.valid) {
      throw toServiceError(
        new Error('error' in validation ? validation.error : 'Invalid file'),
        'settingsHubService.uploadCompanyLogo.validation'
      );
    }
    const { data, error } = await supabase.storage.from('avatars').upload(safePath, file, { upsert: true });
    if (error) throw toServiceError(error, 'settingsHubService.uploadCompanyLogo');
    if (!data) throw toServiceError(new Error('Upload returned no data'), 'settingsHubService.uploadCompanyLogo');
    return data;
  },
  getCompanyLogoPublicUrl: (path: string) => getSafeAvatarPublicUrl(path, 'settingsHubService.getCompanyLogoPublicUrl.path'),
  /** Public login-screen branding columns (explicit allowlist for anon role). */
  getPublicSystemSettings: async () => {
    const { data, error } = await supabase
      .from('system_settings')
      .select('project_name_ar, project_name_en, project_subtitle_ar, project_subtitle_en, logo_url, updated_at')
      .limit(1)
      .maybeSingle();
    if (error) throw toServiceError(error, 'settingsHubService.getPublicSystemSettings');
    return data;
  },
  getSystemSettings: async () => {
    const { data, error } = await supabase
      .from('system_settings')
      .select('*')
      .limit(1)
      .maybeSingle();
    if (error) throw toServiceError(error, 'settingsHubService.getSystemSettings');
    return data;
  },
  saveSystemSettings: async (
    settingsId: string | null | undefined,
    payload: {
      project_name_ar: string;
      project_name_en: string;
      default_language: string;
      logo_url: string | null;
      iqama_alert_days: number;
    },
  ) => {
    if (settingsId) {
      const { error } = await supabase.from('system_settings').update(payload).eq('id', settingsId);
      if (error) throw toServiceError(error, 'settingsHubService.saveSystemSettings.update');
      return;
    }

    const { error } = await supabase.from('system_settings').insert(payload);
    if (error) throw toServiceError(error, 'settingsHubService.saveSystemSettings.insert');
  },
  updateSystemLogo: async (settingsId: string, logoUrl: string | null) => {
    const { error } = await supabase.from('system_settings').update({ logo_url: logoUrl }).eq('id', settingsId);
    if (error) throw toServiceError(error, 'settingsHubService.updateSystemLogo');
  },
  updateTradeRegister: async (recordId: string, payload: Record<string, unknown>) => {
    const { error } = await supabase.from('trade_registers').update(payload as never).eq('id', recordId);
    if (error) throw toServiceError(error, 'settingsHubService.updateTradeRegister');
  },
  createTradeRegister: async (payload: Record<string, unknown>) => {
    const { data, error } = await supabase
      .from('trade_registers' as never)
      .insert(payload as never)
      .select(SAFE_TRADE_REGISTER_SELECT)
      .single();
    if (error) throw toServiceError(error, 'settingsHubService.createTradeRegister');
    return data;
  },

  exportTableRows: async (table: string) => {
    if (!EXPORT_TABLE_ALLOWLIST.has(table)) {
      throw toServiceError(new Error('Table is not allowed for export'), 'settingsHubService.exportTableRows');
    }

    const allRows: Record<string, unknown>[] = [];
    let from = 0;

    while (allRows.length < EXPORT_MAX_ROWS) {
      const to = from + EXPORT_PAGE_SIZE - 1;
      const { data, error } = await supabase
        .from(table as never)
        .select('*')
        // `id` is a unique tiebreaker: without an ORDER BY, Postgres gives no
        // stable row order for OFFSET/LIMIT, so two pages of the same export
        // could overlap or skip rows and silently produce a corrupt backup.
        .order('id')
        .range(from, to);
      if (error) throw toServiceError(error, 'settingsHubService.exportTableRows');
      if (!data || data.length === 0) break;

      allRows.push(...(data as Record<string, unknown>[]));
      if (data.length < EXPORT_PAGE_SIZE) break;
      from += EXPORT_PAGE_SIZE;
    }

    if (allRows.length >= EXPORT_MAX_ROWS) {
      throw toServiceError(
        new Error(`Export limit exceeded (${EXPORT_MAX_ROWS} rows). Narrow the table or contact an administrator.`),
        'settingsHubService.exportTableRows',
      );
    }

    return allRows;
  },

  /**
   * Restore (upsert) rows into one of the backup tables. Rows are matched by their
   * existing `id` column (as produced by exportBackupFiles), so re-running a restore
   * updates already-existing records instead of duplicating them. Rows that no longer
   * have a matching table in the current schema, or that are missing an `id`, are skipped.
   * Does NOT delete rows that exist in the database but are absent from the backup file.
   */
  importTableRows: async (table: string, rows: Record<string, unknown>[]): Promise<number> => {
    if (!BACKUP_TABLE_SET.has(table)) {
      throw toServiceError(new Error(`Table "${table}" is not allowed for restore`), 'settingsHubService.importTableRows');
    }
    if (!Array.isArray(rows) || rows.length === 0) return 0;
    if (rows.length > RESTORE_MAX_ROWS_PER_TABLE) {
      throw toServiceError(
        new Error(`Restore limit exceeded (${RESTORE_MAX_ROWS_PER_TABLE} rows) for table "${table}".`),
        'settingsHubService.importTableRows',
      );
    }

    const validRows = rows.filter(r => r && typeof r === 'object' && 'id' in r && r.id != null);
    let restored = 0;
    for (let i = 0; i < validRows.length; i += RESTORE_BATCH_SIZE) {
      const batch = validRows.slice(i, i + RESTORE_BATCH_SIZE);
      const { error } = await supabase.from(table as never).upsert(batch as never, { onConflict: 'id' });
      if (error) throw toServiceError(error, `settingsHubService.importTableRows[${table}]`);
      restored += batch.length;
    }
    return restored;
  },
};
