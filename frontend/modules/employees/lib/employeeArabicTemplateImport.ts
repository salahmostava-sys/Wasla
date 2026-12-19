import { normalizeJobTitle, normalizeNationality } from '@modules/employees/lib/employeeLabels';
import { parseExcelDate } from '@shared/lib/excelDateParse';
import { toCellText } from '@shared/lib/text';
import { readExcelMatrix } from '@shared/lib/xlsx';
import { employeeService } from '@services/employeeService';
import { EMPLOYEE_IMPORT_COLUMNS } from '@shared/constants/excelSchemas';
import { normalizeEmployeeCities } from '@modules/employees/lib/employeeCity';

type DbKey =
  | 'name'
  | 'name_en'
  | 'national_id'
  | 'phone'
  | 'email'
  | 'cities'
  | 'nationality'
  | 'job_title'
  | 'join_date'
  | 'birth_date'
  | 'probation_end_date'
  | 'residency_expiry'
  | 'health_insurance_expiry'
  | 'license_expiry'
  | 'license_status'
  | 'sponsorship_status'
  | 'bank_account_number'
  | 'iban'
  | 'commercial_record'
  | 'salary_type'
  | 'status'
  | 'base_salary'
  | 'qiwa_contract_value'
  | 'qiwa_basic_salary'
  | 'qiwa_housing_allowance'
  | 'qiwa_transport_allowance'
  | 'qiwa_other_cash_allowances';

const QIWA_MONEY_KEYS = [
  'qiwa_contract_value',
  'qiwa_basic_salary',
  'qiwa_housing_allowance',
  'qiwa_transport_allowance',
  'qiwa_other_cash_allowances',
] as const;
type QiwaMoneyKey = (typeof QIWA_MONEY_KEYS)[number];
const isQiwaMoneyKey = (k: DbKey): k is QiwaMoneyKey =>
  (QIWA_MONEY_KEYS as readonly string[]).includes(k);

const HEADER_TO_DB: Record<string, DbKey> = Object.fromEntries(
  EMPLOYEE_IMPORT_COLUMNS.map((c) => [c.label, c.key])
);
export const EMPLOYEE_TEMPLATE_AR_HEADERS = EMPLOYEE_IMPORT_COLUMNS.map((column) => column.label) as readonly string[];

function normalizeHeaderCell(raw: unknown): string {
  return toCellText(raw)
    .replaceAll('\uFEFF', '')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

function strVal(v: unknown): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const s = toCellText(v).trim();
  return s === '' ? undefined : s;
}

export type EmployeeArabicCell = string | number | string[] | null;
export type EmployeeArabicRow = Partial<Record<DbKey, EmployeeArabicCell>>;

const DATE_DB_KEYS = new Set<DbKey>([
  'join_date',
  'birth_date',
  'probation_end_date',
  'residency_expiry',
  'health_insurance_expiry',
  'license_expiry',
]);

function isDateDbKey(key: DbKey): boolean {
  return DATE_DB_KEYS.has(key);
}

function parseEnumValue(key: DbKey, raw: unknown): string | undefined {
  const v = toCellText(raw).trim().toLowerCase();
  if (key === 'salary_type') return v === 'orders' || v === 'shift' ? v : undefined;
  if (key === 'status') return v === 'active' || v === 'inactive' || v === 'ended' ? v : undefined;
  if (key === 'license_status') return v === 'has_license' || v === 'no_license' || v === 'applied' ? v : undefined;
  if (key === 'sponsorship_status') {
    return ['sponsored', 'not_sponsored', 'absconded', 'terminated'].includes(v) ? v : undefined;
  }
  return undefined;
}

function parseCellByDbKey(key: DbKey, raw: unknown): EmployeeArabicCell | undefined {
  if (isDateDbKey(key)) return parseExcelDate(raw) ?? undefined;
  if (key === 'cities') {
    const parsed = normalizeEmployeeCities([strVal(raw)]);
    return parsed.length > 0 ? parsed : undefined;
  }
  const enumValue = parseEnumValue(key, raw);
  if (enumValue !== undefined) return enumValue;
  if (isQiwaMoneyKey(key)) {
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : strVal(raw);
  }
  return strVal(raw);
}

async function resolveEmployeeIdByKeys(
  row: EmployeeArabicRow,
  svc: typeof employeeService
): Promise<string | null> {
  const nid = strVal(row.national_id);
  if (!nid) return null;
  const existingByNid = await svc.findByNationalId(nid);
  return existingByNid?.id ?? null;
}

function isMatrixRowEmpty(line: unknown[] | undefined): boolean {
  if (!line) return true;
  return line.every((cell) => cell === '' || cell === null || cell === undefined);
}

function mapHeadersToDbKeysStrict(
  headerRow: string[],
  headerErrors: string[]
): (DbKey | null)[] {
  if (headerRow.length !== EMPLOYEE_IMPORT_COLUMNS.length) {
    headerErrors.push(`عدد الأعمدة غير مطابق: المتوقع ${EMPLOYEE_IMPORT_COLUMNS.length}، الموجود ${headerRow.length}`);
    return [];
  }
  return headerRow.map((h, idx) => {
    const expected = EMPLOYEE_IMPORT_COLUMNS[idx].label;
    if (h !== expected) {
      headerErrors.push(`العمود رقم ${idx + 1} غير مطابق: المتوقع "${expected}" والموجود "${h || 'فارغ'}"`);
      return null;
    }
    return HEADER_TO_DB[h] ?? null;
  });
}

function parseEmployeeDataRow(
  line: unknown[],
  colIndexToKey: (DbKey | null)[]
): EmployeeArabicRow | null {
  const obj: EmployeeArabicRow = {};
  let hasAny = false;
  for (let c = 0; c < colIndexToKey.length; c++) {
    const key = colIndexToKey[c];
    if (!key) continue;
    const raw = line[c];
    if (raw === '' || raw === null || raw === undefined) continue;
    hasAny = true;
    const parsed = parseCellByDbKey(key, raw);
    if (parsed !== undefined) obj[key] = parsed;
  }
  return hasAny ? obj : null;
}

/**
 * Read first sheet: row 0 = headers (Arabic), following rows = data.
 * Maps Arabic headers to DB field keys.
 */
export async function parseEmployeeArabicWorkbook(buffer: ArrayBuffer): Promise<{
  rows: EmployeeArabicRow[];
  headerErrors: string[];
}> {
  const headerErrors: string[] = [];
  let matrix: unknown[][];
  try {
    matrix = await readExcelMatrix(buffer);
  } catch {
    return { rows: [], headerErrors: ['تعذر قراءة ملف Excel'] };
  }
  if (matrix.length < 2) return { rows: [], headerErrors: ['لا توجد صفوف بيانات'] };

  const headerRow = matrix[0].map(normalizeHeaderCell);
  const colIndexToKey = mapHeadersToDbKeysStrict(headerRow, headerErrors);
  if (headerErrors.length > 0 || !colIndexToKey.every(Boolean)) {
    return { rows: [], headerErrors: headerErrors.length > 0 ? headerErrors : ['رؤوس الأعمدة غير صالحة للاستيراد'] };
  }

  const rows: EmployeeArabicRow[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r];
    if (isMatrixRowEmpty(line)) continue;
    const parsedRow = parseEmployeeDataRow(line, colIndexToKey);
    if (!parsedRow) continue;
    rows.push(parsedRow);
  }

  return { rows, headerErrors: [...new Set(headerErrors)] };
}

function extractCities(row: EmployeeArabicRow): string[] {
  const raw = row.cities;
  if (Array.isArray(raw)) return normalizeEmployeeCities(raw);
  return normalizeEmployeeCities([strVal(raw)]);
}

const QIWA_MONEY_LABEL: Record<QiwaMoneyKey, string> = {
  qiwa_contract_value: 'قيمة عقد قوى',
  qiwa_basic_salary: 'الأجر الأساسي في قوى',
  qiwa_housing_allowance: 'بدل السكن في قوى',
  qiwa_transport_allowance: 'بدل النقل في قوى',
  qiwa_other_cash_allowances: 'البدلات النقدية الأخرى في قوى',
};

/** Parse & validate a Qiwa money cell. Returns undefined when blank (unknown). */
function parseQiwaMoneyCell(key: QiwaMoneyKey, row: EmployeeArabicRow): number | undefined {
  const raw = row[key];
  if (raw === undefined || raw === null || raw === '') return undefined;

  const value = Array.isArray(raw) ? Number.NaN : Number(raw);
  const scaledValue = value * 100;
  const hasAtMostTwoDecimalPlaces = Math.abs(scaledValue - Math.round(scaledValue))
    <= Number.EPSILON * Math.max(1, Math.abs(scaledValue));
  if (!Number.isFinite(value) || value < 0 || value > 9_999_999_999.99 || !hasAtMostTwoDecimalPlaces) {
    throw new Error(`${QIWA_MONEY_LABEL[key]} يجب أن تكون رقماً غير سالب بمنزلتين عشريتين كحد أقصى`);
  }
  return value;
}

/** Contract-total vs component consistency (throws on mismatch when all present). */
function assertQiwaConsistency(values: Partial<Record<QiwaMoneyKey, number>>): void {
  const components = [
    values.qiwa_basic_salary,
    values.qiwa_housing_allowance,
    values.qiwa_transport_allowance,
    values.qiwa_other_cash_allowances,
  ];
  const present = components.filter((part): part is number => part !== undefined);
  const total = values.qiwa_contract_value;
  if (total === undefined || present.length !== components.length) return;
  const sum = Math.round(present.reduce((acc, part) => acc + part, 0) * 100) / 100;
  const storedTotal = Math.round(total * 100) / 100;
  if (Math.abs(sum - storedTotal) > 0.005) {
    throw new Error(
      `إجمالي قيمة العقد في قوى (${storedTotal.toFixed(2)}) لا يساوي مجموع مكوّناته (${sum.toFixed(2)})`,
    );
  }
}

const PAYLOAD_TEXT_KEYS: Array<Exclude<DbKey, 'cities' | 'base_salary' | QiwaMoneyKey>> = [
  'name',
  'name_en',
  'national_id',
  'phone',
  'email',
  'nationality',
  'job_title',
  'join_date',
  'birth_date',
  'probation_end_date',
  'residency_expiry',
  'health_insurance_expiry',
  'license_expiry',
  'license_status',
  'sponsorship_status',
  'bank_account_number',
  'iban',
  'commercial_record',
  'salary_type',
  'status',
];

const hasCellValue = (value: unknown) => value !== undefined && value !== null && value !== '';

function copyTextColumns(row: EmployeeArabicRow, out: Record<string, unknown>) {
  for (const k of PAYLOAD_TEXT_KEYS) {
    if (hasCellValue(row[k])) out[k] = row[k];
  }
  // Spelling variants of the same nationality or job title would split filters and counts.
  if (typeof out.nationality === 'string') out.nationality = normalizeNationality(out.nationality);
  if (typeof out.job_title === 'string') out.job_title = normalizeJobTitle(out.job_title);
}

function salaryTypeOf(value: unknown): 'orders' | 'shift' {
  return value === 'orders' ? 'orders' : 'shift';
}

function baseSalaryOf(value: unknown): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

/** Qiwa contract amounts that parsed, checked against each other before they are saved. */
function qiwaMoneyOf(row: EmployeeArabicRow): Partial<Record<QiwaMoneyKey, number>> {
  const values: Partial<Record<QiwaMoneyKey, number>> = {};
  for (const key of QIWA_MONEY_KEYS) {
    const parsed = parseQiwaMoneyCell(key, row);
    if (parsed !== undefined) values[key] = parsed;
  }
  assertQiwaConsistency(values);
  return values;
}

function copyPayFields(row: EmployeeArabicRow, out: Record<string, unknown>) {
  out.salary_type = salaryTypeOf(row.salary_type);
  out.base_salary = baseSalaryOf(row.base_salary);
  Object.assign(out, qiwaMoneyOf(row));
}

function buildPayload(row: EmployeeArabicRow): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  copyTextColumns(row, out);

  const cities = extractCities(row);
  out.cities = cities;
  out.city = cities[0] ?? null;

  copyPayFields(row, out);
  out.status ||= 'active';
  out.sponsorship_status ||= 'not_sponsored';
  return out;
}

/**
 * Upsert rows: match by national_id; otherwise insert.
 */
export async function upsertEmployeeArabicRows(
  rows: EmployeeArabicRow[],
  svc: typeof employeeService = employeeService
): Promise<{ processed: number; failures: { name: string; error: string }[] }> {
  const failures: { name: string; error: string }[] = [];
  let processed = 0;

  for (const row of rows) {
    const nameHint = strVal(row.name) ?? strVal(row.national_id) ?? '-';
    try {
      const nm = strVal(row.name);
      if (!nm) {
        failures.push({ name: nameHint, error: 'الاسم مطلوب' });
        continue;
      }

      const payload = buildPayload({ ...row, name: nm });
      const empId = await resolveEmployeeIdByKeys(row, svc);

      if (empId) {
        await svc.updateEmployee(empId, payload);
      } else {
        await svc.createEmployee(payload);
      }
      processed++;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      failures.push({ name: nameHint, error: msg });
    }
  }

  return { processed, failures };
}
