import { format, isValid, parseISO } from 'date-fns';
import { ADVANCE_IO_COLUMNS } from '@shared/constants/excelSchemas';
import { formatDate, normalizeArabicDigits } from '@shared/lib/formatters';
import type { AdvancePayload } from '@services/advanceService';

export interface AdvanceImportEmployee {
  id: string;
  name: string;
  national_id?: string | null;
}

export class AdvanceImportError extends Error {
  constructor(public readonly translationKey: string, public readonly row?: number) {
    super(translationKey);
  }
}

const cellText = (cell: unknown): string => cell == null ? '' : String(cell).trim();

function findEmployee(row: unknown[], employees: AdvanceImportEmployee[], rowNumber: number) {
  const name = cellText(row[0]);
  const nationalId = cellText(row[1]);
  const matches = employees.filter(employee => nationalId
    ? employee.national_id === nationalId
    : name !== '' && employee.name === name);
  if (matches.length !== 1 || (name && matches[0].name !== name)) {
    throw new AdvanceImportError('advanceImportRiderInvalid', rowNumber);
  }
  return matches[0];
}

function positiveAmount(cell: unknown, rowNumber: number) {
  const text = normalizeArabicDigits(cellText(cell));
  const amount = Number(text);
  if (!/^\d+(?:\.\d{1,2})?$/.test(text) || !Number.isFinite(amount) || amount <= 0 || amount > 99999999.99) {
    throw new AdvanceImportError('advanceImportAmountInvalid', rowNumber);
  }
  return amount;
}

function importDate(cell: unknown, fallback: string, rowNumber: number, precision: 'day' | 'month' = 'day') {
  if (cell instanceof Date && !isValid(cell)) throw new AdvanceImportError('advanceImportDateInvalid', rowNumber);
  const text = cell instanceof Date ? formatDate(cell) : normalizeArabicDigits(cellText(cell));
  if (!text) return fallback;
  const monthOnly = precision === 'month';
  const dateText = monthOnly && cell instanceof Date ? text.slice(0, 7) : text;
  const pattern = monthOnly ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/;
  if (!pattern.test(dateText) || dateText.startsWith('0000') || !isValid(parseISO(monthOnly ? `${dateText}-01` : dateText))) {
    throw new AdvanceImportError('advanceImportDateInvalid', rowNumber);
  }
  return dateText;
}

/** Validate the entire spreadsheet before dispatching any financial writes. */
export function prepareAdvanceImport(matrix: unknown[][], employees: AdvanceImportEmployee[], today = new Date()): AdvancePayload[] {
  const headers = [...(matrix[0] ?? [])].map(cellText);
  while (headers.at(-1) === '') headers.pop();
  if (headers.length !== ADVANCE_IO_COLUMNS.length || headers.some((header, index) => header !== ADVANCE_IO_COLUMNS[index].label)) {
    throw new AdvanceImportError('advanceImportHeadersInvalid');
  }
  const payloads: AdvancePayload[] = [];
  for (let index = 1; index < matrix.length; index++) {
    const row = matrix[index];
    if (row.every(cell => cellText(cell) === '')) continue;
    const rowNumber = index + 1;
    const employee = findEmployee(row, employees, rowNumber);
    const amount = positiveAmount(row[2], rowNumber);
    const monthly = cellText(row[3]) === '' ? amount : positiveAmount(row[3], rowNumber);
    // Both amounts have at most two decimals; integer cents avoid 0.07 / 0.01 rounding up to 8.
    const installments = Math.ceil(Math.round(amount * 100) / Math.round(monthly * 100));
    if (!Number.isSafeInteger(installments) || installments < 1 || installments > 2147483647) throw new AdvanceImportError('advanceImportAmountInvalid', rowNumber);
    payloads.push({
      employee_id: employee.id, amount, monthly_amount: monthly, total_installments: installments,
      disbursement_date: importDate(row[4], format(today, 'yyyy-MM-dd'), rowNumber),
      first_deduction_month: importDate(row[5], format(today, 'yyyy-MM'), rowNumber, 'month'),
      status: 'active',
    });
  }
  if (payloads.length === 0) throw new AdvanceImportError('advanceImportEmpty');
  return payloads;
}
