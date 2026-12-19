import { toCellText } from '@shared/lib/text';
import { getErrorMessage } from '@services/serviceError';
import { logError } from '@shared/lib/logger';
import {
  EMPLOYEE_TIER_IO_COLUMNS,
  findEmployeeIdByName,
  isTierMatrixRowEmpty,
  isTierDeliveryStatusSupported,
  mapPlatformNamesToIds,
  parseTierDeliveryStatus,
  parseTierRenewalDate,
  resolveTierImportColumns,
  splitTierPlatformNames,
  type TierImportColumns,
} from '@shared/lib/employeeTierExcel';
import {
  STATUS_DELIVERED,
  type AppRow,
  type Employee,
  type TierCreatePayload,
  type TierRow,
  type TierSortField,
} from '@modules/employees/types/tier.types';
import { todayISO } from '@shared/lib/formatters';

export const getTierFieldValue = (tier: TierRow, field: TierSortField): unknown => {
  return (tier as Record<string, unknown>)[field];
};

export interface ValidatedTierRow {
  rowIndex: number;
  payload: TierCreatePayload;
}

export interface TierImportMessages {
  headerMismatch: string;
  requiredFields: (rowNumber: number) => string;
  riderNotFound: (rowNumber: number, riderName: string) => string;
  unknownPlatforms: (rowNumber: number, platformNames: string) => string;
  unknownStatus: (rowNumber: number, status: string) => string;
  saveFailed: string;
  saveFailure: (rowNumber: number, errorMessage: string) => string;
}

const DEFAULT_IMPORT_MESSAGES: TierImportMessages = {
  headerMismatch: 'صف العناوين لا يطابق قالب الاتصالات المدعوم',
  requiredFields: (rowNumber) => `سطر ${rowNumber}: اسم المندوب ونوع الباقة مطلوبان`,
  riderNotFound: (rowNumber, riderName) => `سطر ${rowNumber}: لم يُعثر على مندوب «${riderName}»`,
  unknownPlatforms: (rowNumber, platformNames) => `سطر ${rowNumber}: منصات غير معروفة: ${platformNames}`,
  unknownStatus: (rowNumber, status) => `سطر ${rowNumber}: حالة غير معروفة: ${status}`,
  saveFailed: 'فشل الحفظ',
  saveFailure: (rowNumber, errorMessage) => `سطر ${rowNumber}: ${errorMessage}`,
};

function getUnknownPlatformNames(platformNames: string[], apps: AppRow[]): string[] {
  const knownNames = new Set(apps.map((app) => app.name.trim().toLocaleLowerCase('en-US')));
  return platformNames.filter((name) => !knownNames.has(name.toLocaleLowerCase('en-US')));
}

function getTierImportRow(values: unknown[], columns: TierImportColumns): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  EMPLOYEE_TIER_IO_COLUMNS.forEach((column) => {
    const index = columns[column.key];
    row[column.key] = index === undefined ? undefined : values[index];
  });
  row.renewal_date = columns.renewal_date === undefined ? undefined : values[columns.renewal_date];
  return row;
}

interface TierImportRowContext {
  values: unknown[];
  matrixIndex: number;
  columns: TierImportColumns;
  apps: AppRow[];
  employees: Employee[];
  messages: TierImportMessages;
}

function validateTierImportRow(context: TierImportRowContext): ValidatedTierRow | string | null {
  if (isTierMatrixRowEmpty(context.values)) return null;
  const rowNumber = context.matrixIndex + 1;
  const row = getTierImportRow(context.values, context.columns);
  const employeeName = toCellText(row.employee_name).trim();
  const packageType = toCellText(row.package_type).trim();
  if (!employeeName || !packageType) return context.messages.requiredFields(rowNumber);

  const employeeId = findEmployeeIdByName(context.employees, employeeName);
  if (!employeeId) return context.messages.riderNotFound(rowNumber, employeeName);

  const rawStatus = toCellText(row.delivery_status).trim();
  if (!isTierDeliveryStatusSupported(rawStatus)) {
    return context.messages.unknownStatus(rowNumber, rawStatus);
  }

  const platformNames = splitTierPlatformNames(row.platforms);
  const unknownPlatforms = getUnknownPlatformNames(platformNames, context.apps);
  if (unknownPlatforms.length > 0) {
    return context.messages.unknownPlatforms(rowNumber, unknownPlatforms.join('، '));
  }

  const simNumber = toCellText(row.sim_number).trim();
  return {
    rowIndex: context.matrixIndex,
    payload: {
      sim_number: simNumber || null,
      employee_id: employeeId,
      package_type: packageType,
      renewal_date: parseTierRenewalDate(row.renewal_date),
      delivery_status: parseTierDeliveryStatus(row.delivery_status),
      app_ids: mapPlatformNamesToIds(platformNames, context.apps),
      notes: toCellText(row.notes).trim() || null,
      start_date: todayISO(),
    },
  };
}

/** Parses sheet matrix rows into validated tier payloads (Sonar: lowers cognitive complexity of import). */
export function collectTierImportValidatedRows(
  matrix: unknown[][],
  apps: AppRow[],
  employees: Employee[],
  messages: TierImportMessages = DEFAULT_IMPORT_MESSAGES,
): { validatedRows: ValidatedTierRow[]; rowErrors: string[] } {
  const validatedRows: ValidatedTierRow[] = [];
  const rowErrors: string[] = [];
  const columns = resolveTierImportColumns(Array.isArray(matrix[0]) ? matrix[0] : []);
  if (!columns) {
    return { validatedRows, rowErrors: [messages.headerMismatch] };
  }
  for (let matrixIndex = 1; matrixIndex < matrix.length; matrixIndex++) {
    const validationOutcome = validateTierImportRow({
      values: Array.isArray(matrix[matrixIndex]) ? matrix[matrixIndex] : [],
      matrixIndex,
      columns,
      apps,
      employees,
      messages,
    });
    if (typeof validationOutcome === 'string') rowErrors.push(validationOutcome);
    else if (validationOutcome) validatedRows.push(validationOutcome);
  }
  return { validatedRows, rowErrors };
}

function tierMatchesSearch(tier: TierRow, employee: Employee | undefined, search: string): boolean {
  const query = search.trim().toLowerCase();
  if (!query) return true;
  const name = (employee?.name ?? '').toLowerCase();
  return (tier.sim_number ?? '').toLowerCase().includes(query) || name.includes(query);
}

function tierMatchesStatus(tier: TierRow, employee: Employee | undefined, statusFilter: string): boolean {
  if (statusFilter === 'all') return true;
  if (statusFilter === 'absconded') {
    return tier.delivery_status === STATUS_DELIVERED && employee?.sponsorship_status === 'absconded';
  }
  return tier.delivery_status === statusFilter;
}

export function tierRowsMatchFilters(
  tier: TierRow,
  search: string,
  statusFilter: string,
  empMap: Record<string, Employee>,
): boolean {
  const employee = empMap[tier.employee_id];
  return tierMatchesSearch(tier, employee, search) && tierMatchesStatus(tier, employee, statusFilter);
}

export function compareTierRowsForSort(
  a: TierRow,
  b: TierRow,
  sortField: TierSortField,
  sortDir: 'asc' | 'desc',
  empMap: Record<string, Employee>,
): number {
  const va = sortField === 'employee_name'
    ? (empMap[a.employee_id]?.name ?? '')
    : toCellText(getTierFieldValue(a, sortField));
  const vb = sortField === 'employee_name'
    ? (empMap[b.employee_id]?.name ?? '')
    : toCellText(getTierFieldValue(b, sortField));
  if (va < vb) return sortDir === 'asc' ? -1 : 1;
  if (va > vb) return sortDir === 'asc' ? 1 : -1;
  return 0;
}

export function mergeTierImportFailures(
  results: PromiseSettledResult<unknown>[],
  validatedRows: ValidatedTierRow[],
  rowErrors: string[],
  messages: TierImportMessages = DEFAULT_IMPORT_MESSAGES,
): number {
  let success = 0;
  results.forEach((result, idx) => {
    if (result.status === 'fulfilled') {
      success++;
    } else {
      const { rowIndex } = validatedRows[idx];
      logError('[EmployeeTiers] import row failed', result.reason, { level: 'warn' });
      rowErrors.push(messages.saveFailure(
        rowIndex + 1,
        getErrorMessage(result.reason, messages.saveFailed),
      ));
    }
  });
  return success;
}
