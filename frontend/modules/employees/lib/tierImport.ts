import { toCellText } from '@shared/lib/text';
import { getErrorMessage } from '@services/serviceError';
import { logError } from '@shared/lib/logger';
import {
  EMPLOYEE_TIER_IO_COLUMNS,
  findEmployeeIdByName,
  isTierMatrixRowEmpty,
  mapPlatformNamesToIds,
  parseTierDeliveryStatus,
  parseTierRenewalDate,
  resolveTierImportColumns,
  splitTierPlatformNames,
  type TierImportColumns,
} from '@shared/lib/employeeTierExcel';
import type { AppRow, Employee, TierCreatePayload, TierRow, TierSortField } from '@modules/employees/types/tier.types';

export const getTierFieldValue = (tier: TierRow, field: TierSortField): unknown => {
  return (tier as Record<string, unknown>)[field];
};

export interface ValidatedTierRow {
  rowIndex: number;
  payload: TierCreatePayload;
}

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

/** Parses sheet matrix rows into validated tier payloads (Sonar: lowers cognitive complexity of import). */
export function collectTierImportValidatedRows(
  matrix: unknown[][],
  apps: AppRow[],
  employees: Employee[],
): { validatedRows: ValidatedTierRow[]; rowErrors: string[] } {
  const validatedRows: ValidatedTierRow[] = [];
  const rowErrors: string[] = [];
  const columns = resolveTierImportColumns(Array.isArray(matrix[0]) ? matrix[0] : []);
  if (!columns) {
    return { validatedRows, rowErrors: ['صف العناوين لا يطابق قالب الاتصالات المدعوم'] };
  }
  for (let i = 1; i < matrix.length; i++) {
    const line = matrix[i];
    const values = Array.isArray(line) ? line : [];
    if (isTierMatrixRowEmpty(values)) continue;
    const row = getTierImportRow(values, columns);
    const employeeName = toCellText(row.employee_name).trim();
    const packageType = toCellText(row.package_type).trim();
    if (!employeeName || !packageType) {
      rowErrors.push(`سطر ${i + 1}: اسم المندوب ونوع الباقة مطلوبان`);
      continue;
    }
    const empId = findEmployeeIdByName(employees, employeeName);
    if (!empId) {
      rowErrors.push(`سطر ${i + 1}: لم يُعثر على مندوب «${employeeName}»`);
      continue;
    }
    const renewal = parseTierRenewalDate(row.renewal_date);
    const delivery = parseTierDeliveryStatus(row.delivery_status);
    const platformNames = splitTierPlatformNames(row.platforms);
    const unknownPlatformNames = getUnknownPlatformNames(platformNames, apps);
    if (unknownPlatformNames.length > 0) {
      rowErrors.push(`سطر ${i + 1}: منصات غير معروفة: ${unknownPlatformNames.join('، ')}`);
      continue;
    }
    const appIds = mapPlatformNamesToIds(platformNames, apps);
    const simRaw = row.sim_number;
    const simText = toCellText(simRaw).trim();
    const simStr = simText === '' ? null : simText;
    validatedRows.push({
      rowIndex: i,
      payload: {
        sim_number: simStr,
        employee_id: empId,
        package_type: packageType,
        renewal_date: renewal,
        delivery_status: delivery,
        app_ids: appIds,
        notes: toCellText(row.notes).trim() || null,
        start_date: new Date().toISOString().slice(0, 10),
      },
    });
  }
  return { validatedRows, rowErrors };
}

export function tierRowsMatchFilters(
  tier: TierRow,
  search: string,
  statusFilter: string,
  empMap: Record<string, Employee>,
): boolean {
  const name = empMap[tier.employee_id]?.name ?? '';
  const matchSearch = !search || (tier.sim_number ?? '').includes(search) || name.includes(search);
  const matchStatus = statusFilter === 'all' || tier.delivery_status === statusFilter;
  return matchSearch && matchStatus;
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
): number {
  let success = 0;
  results.forEach((result, idx) => {
    if (result.status === 'fulfilled') {
      success++;
    } else {
      const { rowIndex } = validatedRows[idx];
      logError('[EmployeeTiers] import row failed', result.reason, { level: 'warn' });
      rowErrors.push(`سطر ${rowIndex + 1}: ${getErrorMessage(result.reason, 'فشل الحفظ')}`);
    }
  });
  return success;
}
