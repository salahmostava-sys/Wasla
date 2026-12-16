/**
 * Employee Service — CRUD operations for the `employees` table.
 *
 * Key responsibilities:
 * - List/get/create/update/delete employees
 * - Manage employee ↔ app assignments (`employee_apps`)
 * - Upload/delete employee documents (private Supabase Storage bucket)
 * - Guard against deleting employees with operational records
 *
 * All queries go through Supabase client with RLS enforced.
 */
import { isEmployeeStatus } from '@shared/constants/employeeStatus';
import { supabase } from '@services/supabase/client';
import { ServiceError, toServiceError } from '@services/serviceError';
import { createPagedResult } from '@shared/types/pagination';
import { sanitizeStoragePath } from '@shared/lib/storagePath';
import { sanitizePostgrestOrValue } from '@shared/lib/security';
import { isMissingRpcError } from '@services/missingRpc';
import { fetchAllPages } from '@shared/lib/supabaseUtils';
import { logError } from '@shared/lib/logger';
import { normalizeEmployeeBankAccount, normalizeEmployeeEmail } from '@shared/lib/employeeContactFormatting';
import { filterOperationallyVisibleEmployees } from '@shared/lib/employeeVisibility';
import type { TablesInsert, TablesUpdate } from '@services/supabase/types';
import { tlKey } from '@app/i18n/literals';

export type EmployeeAppOption = {
  id: string;
  name: string;
  brand_color?: string | null;
  text_color?: string | null;
};

export type SalarySchemeOption = {
  id: string;
  name: string;
};

const INLINE_EDITABLE_EMPLOYEE_FIELDS = [
  'name_en',
  'city',
  'nationality',
  'sponsorship_status',
  'status',
] as const;

type InlineEditableEmployeeField = typeof INLINE_EDITABLE_EMPLOYEE_FIELDS[number];
type InlineEditableTextEmployeeField = Exclude<InlineEditableEmployeeField, 'city'>;

export type InlineEmployeeFieldUpdate =
  | Readonly<{
      field: InlineEditableTextEmployeeField;
      value: string | null;
    }>
  | Readonly<{
      field: 'city';
      value: string | null;
      cities: string[] | null;
    }>
  | Readonly<{
      field: 'platform_apps';
      value: EmployeeAppOption[];
    }>;

const INLINE_EDITABLE_EMPLOYEE_FIELD_SET = new Set<string>(INLINE_EDITABLE_EMPLOYEE_FIELDS);

function isInlineEditableEmployeeField(field: string): field is InlineEditableEmployeeField {
  return INLINE_EDITABLE_EMPLOYEE_FIELD_SET.has(field);
}

function isInlineCityList(cities: unknown): cities is string[] | null {
  return cities === null
    || (Array.isArray(cities) && cities.every((city) => typeof city === 'string'));
}

function rejectInlineEmployeeUpdate(
  employeeId: string,
  field: unknown,
  reason: string,
): never {
  const fieldLabel = typeof field === 'string' && field ? field : 'unknown';
  const error = new ServiceError(
    `Employee field "${fieldLabel}" cannot be updated inline: ${reason}`,
  );
  logError('[employeeService] rejected inline employee update', error, {
    level: 'warn',
    meta: { employeeId, field: fieldLabel },
  });
  throw error;
}

function assertInlineEmployeeField(employeeId: string, field: unknown): asserts field is InlineEditableEmployeeField {
  if (typeof field !== 'string' || !isInlineEditableEmployeeField(field)) {
    rejectInlineEmployeeUpdate(employeeId, field, 'field is not allowlisted');
  }
}

function normalizeInlineEmployeeTextValue(employeeId: string, field: string, value: unknown): string | null {
  if (value !== null && typeof value !== 'string') {
    rejectInlineEmployeeUpdate(employeeId, field, 'value must be a string or null');
  }
  return value === '' ? null : value;
}

function assertInlineSponsorshipStatus(
  employeeId: string,
  value: string | null,
): asserts value is NonNullable<TablesUpdate<'employees'>['sponsorship_status']> | null {
  if (value !== null && !['sponsored', 'not_sponsored', 'absconded', 'terminated'].includes(value)) {
    rejectInlineEmployeeUpdate(employeeId, 'sponsorship_status', 'invalid sponsorship status');
  }
}

function buildInlineEmployeePatch(
  employeeId: string,
  update: Exclude<InlineEmployeeFieldUpdate, { field: 'platform_apps' }>,
): Partial<TablesUpdate<'employees'>> {
  const candidate = update as { field?: unknown; value?: unknown; cities?: unknown };
  assertInlineEmployeeField(employeeId, candidate.field);
  const value = normalizeInlineEmployeeTextValue(employeeId, candidate.field, candidate.value);
  switch (candidate.field) {
    case 'city':
      if (!isInlineCityList(candidate.cities)) {
        rejectInlineEmployeeUpdate(employeeId, candidate.field, 'cities must be a string array or null');
      }
      return { city: value, cities: candidate.cities };
    case 'status':
      if (!isEmployeeStatus(value)) rejectInlineEmployeeUpdate(employeeId, 'status', 'invalid employee status');
      return { status: value };
    case 'sponsorship_status':
      assertInlineSponsorshipStatus(employeeId, value);
      return { sponsorship_status: value };
    default:
      return { [candidate.field]: value };
  }
}

/** رسالة موحّدة عند محاولة حذف مندوب له سجل طلبات/عمليات (تُعرض في الواجهة). */
export const EMPLOYEE_DELETE_BLOCKED_MESSAGE = tlKey(
  'لا يمكن حذف المندوب لوجود طلبات أو عمليات مسجلة باسمه. يمكنك فقط تغيير حالته إلى (إنهاء خدمات / هروب).',
);

async function employeeHasBlockingOperationalRecords(employeeId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('check_employee_operational_records', {
    p_employee_id: employeeId,
  });
  if (error) throw toServiceError(error, 'employeeService.blockingCheck');
  return data === true;
}

/** حقول التواريخ التي يجب تحويلها من نص فارغ إلى null قبل إرسالها لقاعدة البيانات. */
const EMPLOYEE_DATE_FIELDS = [
  'join_date',
  'birth_date',
  'residency_expiry',
  'health_insurance_expiry',
  'license_expiry',
  'probation_end_date',
] as const;

/**
 * يحوّل التواريخ الفارغة إلى null قبل إرسالها لقاعدة البيانات.
 */
function sanitizeEmployeeDateFields(payload: Record<string, unknown>): Record<string, unknown> {
  const safePayload = { ...payload };
  for (const field of EMPLOYEE_DATE_FIELDS) {
    if (safePayload[field] === '') {
      safePayload[field] = null;
    }
  }
  return safePayload;
}

function sanitizeEmployeePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const safePayload = sanitizeEmployeeDateFields(payload);
  const contactFormatters = {
    email: normalizeEmployeeEmail,
    bank_account_number: normalizeEmployeeBankAccount,
    iban: normalizeEmployeeBankAccount,
  };
  for (const [field, normalize] of Object.entries(contactFormatters)) {
    if (typeof safePayload[field] === 'string') {
      safePayload[field] = normalize(safePayload[field]);
    }
  }
  return safePayload;
}

// Older installations without save_employee_platform_assignments.
async function upsertLegacyAssignments(employeeId: string, uniqueIds: string[]) {
  const rows = uniqueIds.map((appId) => ({
    employee_id: employeeId,
    app_id: appId,
    status: 'active' as const,
  }));
  const { error: upsertError } = await supabase
    .from('employee_apps')
    .upsert(rows, { onConflict: 'employee_id,app_id' });
  if (upsertError) throw toServiceError(upsertError, 'employeeService.replaceEmployeeApps.upsert');
}

async function replaceLegacyAssignments(employeeId: string, uniqueIds: string[]) {
  const canonicalId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
  if (!uniqueIds.every(id => canonicalId.test(id))) {
    throw new Error('Invalid platform ID');
  }
  if (uniqueIds.length > 0) await upsertLegacyAssignments(employeeId, uniqueIds);

  let cleanupQuery = supabase
    .from('employee_apps')
    .delete()
    .eq('employee_id', employeeId);
  if (uniqueIds.length > 0) {
    cleanupQuery = cleanupQuery.filter('app_id', 'not.in', `(${uniqueIds.join(',')})`);
  }
  const { error: cleanupError } = await cleanupQuery;
  if (cleanupError) throw toServiceError(cleanupError, 'employeeService.replaceEmployeeApps.cleanup');
}

function employeeSearchFilter(search?: string) {
  if (!search?.trim()) return null;
  const sq = sanitizePostgrestOrValue(search.trim());
  if (!sq) return null;
  return ['name', 'national_id', 'phone'].map(field => `${field}.ilike.%${sq}%`).join(',');
}

async function removeEmployeeFile(filePath: string | null | undefined) {
  const safePath = filePath ? sanitizeStoragePath(filePath) : null;
  if (!safePath) return;
  const { error: removeError } = await supabase.storage
    .from('employee-documents')
    .remove([safePath]);
  if (removeError) throw toServiceError(removeError, 'employeeService.deleteEmployeeDocument.storage');
}

export const employeeService = {
  getActiveEmployees: async () => {
    type EmployeeRow = { id: string; name: string; personal_photo_url: string | null; city: string | null; sponsorship_status: string | null; probation_end_date: string | null; status: string | null; job_title: string | null };
    const all = await fetchAllPages<EmployeeRow>(async (offset, limit) => {
      const { data, error } = await supabase
        .from('employees')
        .select('id, name, personal_photo_url, city, sponsorship_status, probation_end_date, status, job_title')
        .order('name')
        // Two employees can share a name; `id` makes offset paging deterministic.
        .order('id')
        .range(offset, offset + limit - 1);
      return { data, error };
    });
    return filterOperationallyVisibleEmployees(all);
  },

  getActiveEmployeeAppLinks: async () => {
    type AppLinkRow = { employee_id: string; app_id: string };
    return await fetchAllPages<AppLinkRow>(async (offset, limit) => {
      const { data, error } = await supabase
        .from('employee_apps')
        .select('employee_id, app_id')
        .eq('status', 'active')
        .order('employee_id')
        .order('app_id')
        .range(offset, offset + limit - 1);
      return { data, error };
    });
  },

  async getAll(signal?: AbortSignal) {
    const PAGE_SIZE = 1000;
    type EmployeeRow = Record<string, unknown> & {
      employee_apps?: Array<{
        apps?: { id: string; name: string; brand_color?: string | null; text_color?: string | null } | null;
      }> | null;
    };

    const allRows: EmployeeRow[] = [];
    let offset = 0;
    let hasMore = true;

    while (hasMore) {
      let query = supabase
        .from('employees')
        // Explicit columns instead of `*`: exactly what the Employees page
        // table, profile and edit modal read from these rows (Employee,
        // profile Employee and EmployeeData types). Audit/meta columns
        // (allowances, role/department/position ids, telegram usage stats,
        // created_*/updated_*) are never read from the list.
        .select('id, name, name_en, job_title, phone, email, national_id, bank_account_number, iban, city, cities, join_date, birth_date, dob, residency_expiry, health_insurance_expiry, probation_end_date, license_status, license_expiry, sponsorship_status, id_photo_url, iqama_photo_url, license_photo_url, personal_photo_url, status, salary_type, base_salary, qiwa_contract_value, qiwa_basic_salary, qiwa_housing_allowance, qiwa_transport_allowance, qiwa_other_cash_allowances, nationality, preferred_language, commercial_record, telegram_chat_id, telegram_username, telegram_notifications_enabled, employee_apps(app_id, apps(id, name, brand_color, text_color))')
        .order('name', { ascending: true })
        // Two employees can share a name; `id` breaks the tie so paging is
        // deterministic instead of silently dropping or duplicating an
        // employee row across the page boundary.
        .order('id', { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);
      if (signal) query = query.abortSignal(signal);

      const { data, error } = await query;
      if (error) throw toServiceError(error, 'employeeService.getAll');

      const pageRows = (data ?? []) as EmployeeRow[];
      allRows.push(...pageRows);
      hasMore = pageRows.length === PAGE_SIZE;
      offset += PAGE_SIZE;
    }

    // Transform employee_apps to platform_apps
    const transformed = allRows.map(emp => ({
      ...emp,
      platform_apps: (emp.employee_apps || [])
        .map((assignment) => assignment.apps)
        .filter((app): app is NonNullable<typeof app> => app != null)
    }));
    
    return transformed;
  },

  /**
   * Server-side list for large volumes (pagination + filters).
   * Notes:
   * - Branch filter is derived from employees.city (makkah/jeddah).
   * - Search matches common identifiers (name, national_id, phone).
   */
  async getPaged(params: {
    page: number; // 1-based
    pageSize: number;
    filters?: {
      branch?: 'makkah' | 'jeddah';
      search?: string;
      status?: 'active' | 'inactive' | 'ended';
    };
  }) {
    const { page, pageSize, filters = {} } = params;
    const fromIdx = (page - 1) * pageSize;
    const toIdx = fromIdx + pageSize - 1;

    let query = supabase
      .from('employees')
      .select(
        'id, name, national_id, phone, city, cities, commercial_record, qiwa_contract_value, status, sponsorship_status, license_status, residency_expiry, join_date, job_title',
        { count: 'exact' }
      )
      .order('name', { ascending: true })
      // Two employees can share a name; `id` keeps pages from overlapping.
      .order('id', { ascending: true })
      .range(fromIdx, toIdx);

    if (filters.branch) query = query.eq('city', filters.branch);
    if (filters.status) query = query.eq('status', filters.status);
    const searchFilter = employeeSearchFilter(filters.search);
    if (searchFilter) query = query.or(searchFilter);

    const { data, error, count } = await query;
    if (error) throw toServiceError(error, 'employeeService.getPaged');
    return createPagedResult({
      rows: data,
      total: count,
      page,
      pageSize,
    });
  },

  /** Export helper for large datasets (chunked). */
  async exportEmployees(params: {
    filters?: {
      branch?: 'makkah' | 'jeddah';
      search?: string;
      status?: 'active' | 'inactive' | 'ended';
    };
    chunkSize?: number;
    maxRows?: number;
  }) {
    const filters = params.filters ?? {};
    const chunkSize = params.chunkSize ?? 1000;
    const maxRows = params.maxRows ?? 5_000;

    const all: unknown[] = [];
    for (let page = 1; page <= Math.ceil(maxRows / chunkSize); page++) {
      const res = await employeeService.getPaged({ page, pageSize: chunkSize, filters });
      all.push(...res.rows);
      if (res.rows.length < chunkSize) break;
    }
    return all;
  },

  async updateCity(employeeId: string, city: string) {
    const { error } = await supabase
      .from('employees')
      .update({ city })
      .eq('id', employeeId);
    if (error) throw toServiceError(error, 'employeeService.updateCity');
  },

  async getById(employeeId: string) {
    const { data, error } = await supabase
      .from('employees')
      .select('*')
      .eq('id', employeeId)
      .single();
    if (error) throw toServiceError(error, 'employeeService.getById');
    return data;
  },

  async findByNationalId(nationalId: string) {
    const { data, error } = await supabase
      .from('employees')
      .select('id')
      .eq('national_id', nationalId)
      .maybeSingle();
    if (error) throw toServiceError(error, 'employeeService.findByNationalId');
    return data;
  },

  async deleteById(employeeId: string) {
    if (await employeeHasBlockingOperationalRecords(employeeId)) {
      throw new ServiceError(EMPLOYEE_DELETE_BLOCKED_MESSAGE);
    }
    const { error } = await supabase
      .from('employees')
      .delete()
      .eq('id', employeeId);
    if (error) throw toServiceError(error, 'employeeService.deleteById');
  },

  async deleteEmployeeDocument(employeeId: string, docType: 'personal_photo_url' | 'id_photo_url' | 'iqama_photo_url' | 'license_photo_url') {
    const { data: employee, error: fetchError } = await supabase
      .from('employees')
      .select(docType)
      .eq('id', employeeId)
      .single();
    if (fetchError) throw toServiceError(fetchError, 'employeeService.deleteEmployeeDocument.fetch');

    const employeeDocuments = employee as Partial<Record<typeof docType, string | null>>;
    const filePath = employeeDocuments[docType];

    const documentUpdate = {
      personal_photo_url: { personal_photo_url: null },
      id_photo_url: { id_photo_url: null },
      iqama_photo_url: { iqama_photo_url: null },
      license_photo_url: { license_photo_url: null },
    } satisfies Record<typeof docType, TablesUpdate<'employees'>>;

    // Null the DB reference first so a failed DB update never leaves a dangling link.
    const { error: updateError } = await supabase
      .from('employees')
      .update(documentUpdate[docType])
      .eq('id', employeeId);
    if (updateError) throw toServiceError(updateError, 'employeeService.deleteEmployeeDocument.update');

    await removeEmployeeFile(filePath);
  },

  async getActiveForSalaryContext() {
    // FIX: paginate to bypass Supabase's default 1000-row limit.
    // The salary page needs every employee — companies with 1000+ employees
    // were silently losing employees beyond row 1000.
    const PAGE_SIZE = 1000;
    type EmployeeSalaryContextRow = {
      id: string;
      name: string;
      job_title: string | null;
      national_id: string | null;
      salary_type: string | null;
      base_salary: number | null;
      iban: string | null;
      bank_account_number: string | null;
      residency_expiry: string | null;
      city: string | null;
      preferred_language: string | null;
      phone: string | null;
      sponsorship_status: string | null;
      probation_end_date: string | null;
      status: string | null;
      qiwa_contract_value: number | null;
      qiwa_basic_salary: number | null;
      qiwa_housing_allowance: number | null;
      qiwa_transport_allowance: number | null;
      qiwa_other_cash_allowances: number | null;
    };
    const allRows: EmployeeSalaryContextRow[] = [];
    let offset = 0;
    let hasMore = true;
    while (hasMore) {
      const { data, error } = await supabase
        .from('employees')
        .select(
          'id, name, job_title, national_id, salary_type, base_salary, iban, bank_account_number, residency_expiry, city, preferred_language, phone, sponsorship_status, probation_end_date, status, qiwa_contract_value, qiwa_basic_salary, qiwa_housing_allowance, qiwa_transport_allowance, qiwa_other_cash_allowances'
        )
        .order('name')
        // Two employees can share a name; `id` makes offset paging deterministic.
        .order('id')
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) throw toServiceError(error, 'employeeService.getActiveForSalaryContext');
      const rows = (data ?? []) as EmployeeSalaryContextRow[];
      allRows.push(...rows);
      hasMore = rows.length === PAGE_SIZE;
      offset += PAGE_SIZE;
    }
    return allRows;
  },

  async getActiveSalarySchemes() {
    const { data, error } = await supabase
      .from('salary_schemes')
      .select('id, name')
      .eq('status', 'active')
      .order('name');
    if (error) throw toServiceError(error, 'employeeService.getActiveSalarySchemes');
    return (data || []) as SalarySchemeOption[];
  },

  async getActiveApps() {
    const { data, error } = await supabase
      .from('apps')
      .select('id, name, brand_color, text_color')
      .eq('is_active', true)
      .order('name');
    if (error) throw toServiceError(error, 'employeeService.getActiveApps');
    return (data || []) as EmployeeAppOption[];
  },

  async getEmployeeAssignedAppNames(employeeId: string) {
    const { data, error } = await supabase
      .from('employee_apps')
      .select('apps(name)')
      .eq('employee_id', employeeId);
    if (error) throw toServiceError(error, 'employeeService.getEmployeeAssignedAppNames');

    return (data || [])
      .map((row: { apps?: { name?: string | null } | null }) => row.apps?.name)
      .filter((name): name is string => Boolean(name));
  },

  async createEmployee(payload: Record<string, unknown>) {
    const safePayload = sanitizeEmployeePayload(payload);

    // Supabase generated types require exact shape — payload comes from dynamic forms
    // so we validate at the DB level (NOT NULL constraints + RLS) rather than compile-time.
    const { data, error } = await supabase
      .from('employees')
      .insert(safePayload as TablesInsert<'employees'>)
      .select()
      .single();
    if (error) throw toServiceError(error, 'employeeService.createEmployee');
    return data;
  },

  async updateEmployee(employeeId: string, payload: Record<string, unknown>) {
    const safePayload = sanitizeEmployeePayload(payload);

    const { error } = await supabase
      .from('employees')
      .update(safePayload as TablesInsert<'employees'>)
      .eq('id', employeeId);
    if (error) throw toServiceError(error, 'employeeService.updateEmployee');
  },

  async updateInlineEmployeeField(employeeId: string, update: InlineEmployeeFieldUpdate): Promise<void> {
    if (update.field === 'platform_apps') {
      if (!Array.isArray(update.value) || !update.value.every(app => app && typeof app.id === 'string' && app.id.length > 0)) {
        rejectInlineEmployeeUpdate(employeeId, update.field, 'platforms must contain valid app IDs');
      }
      const { error } = await supabase.rpc('save_employee_platform_assignments', {
        p_employee_id: employeeId,
        p_app_ids: [...new Set(update.value.map(app => app.id))],
      });
      if (error) throw toServiceError(error, 'employeeService.updateInlineEmployeeField');
    } else {
      const patch = buildInlineEmployeePatch(employeeId, update);
      const { error } = await supabase
        .from('employees')
        .update(patch)
        .eq('id', employeeId);
      if (error) throw toServiceError(error, 'employeeService.updateInlineEmployeeField');
    }
  },

  async uploadEmployeeDocument(storagePath: string, file: File) {
    const safePath = sanitizeStoragePath(storagePath);
    if (!safePath) throw toServiceError(new Error('Invalid storage path'), 'employeeService.uploadEmployeeDocument.path');
    // Extra in-place guard to satisfy SAST checks before sink call.
    if (safePath.includes('..') || safePath.startsWith('/') || !/^[A-Za-z0-9/_\-.]+$/.test(safePath)) {
      throw toServiceError(new Error('Unsafe storage path'), 'employeeService.uploadEmployeeDocument.path');
    }
    const { data, error } = await supabase.storage
      .from('employee-documents')
      .upload(safePath, file, { upsert: true });
    if (error) throw toServiceError(error, 'employeeService.uploadEmployeeDocument');
    return data;
  },

  async updateEmployeeDocumentPaths(
    employeeId: string,
    updates: Partial<TablesUpdate<'employees'>>,
  ) {
    const { error } = await supabase
      .from('employees')
      .update(updates)
      .eq('id', employeeId);
    if (error) throw toServiceError(error, 'employeeService.updateEmployeeDocumentPaths');
  },

  async deleteEmployeeDocuments(paths: string[]) {
    const validPaths = paths
      .map((rawPath) => sanitizeStoragePath(rawPath))
      .filter((safePath): safePath is string => (
        safePath !== null
        && !safePath.includes('..')
        && !safePath.startsWith('/')
        && /^[A-Za-z0-9/_\-.]+$/.test(safePath)
      ));
    if (validPaths.length === 0) return;
    const { error } = await supabase.storage
      .from('employee-documents')
      .remove(validPaths);
    if (error) throw toServiceError(error, 'employeeService.deleteEmployeeDocuments');
  },

  async replaceEmployeeApps(employeeId: string, appIds: string[]) {
    const uniqueIds = [...new Set(appIds)];
    const { error: rpcError } = await supabase.rpc('save_employee_platform_assignments' as never, {
      p_employee_id: employeeId,
      p_app_ids: uniqueIds,
    } as never);
    if (!rpcError) return;
    if (!isMissingRpcError(rpcError)) {
      throw toServiceError(rpcError, 'employeeService.replaceEmployeeApps');
    }

    await replaceLegacyAssignments(employeeId, uniqueIds);
  },

  async upsertEmployeeApp(employeeId: string, appId: string) {
    const { error } = await supabase
      .from('employee_apps')
      .upsert({ employee_id: employeeId, app_id: appId, status: 'active' }, { onConflict: 'employee_id,app_id' });
    if (error) throw toServiceError(error, 'employeeService.upsertEmployeeApp');
  },
};


