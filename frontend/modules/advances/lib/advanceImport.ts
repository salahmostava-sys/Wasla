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

export const cellText = (cell: unknown): string => cell == null ? '' : String(cell).trim();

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

export function positiveAmount(cell: unknown, rowNumber: number, errorKey = 'advanceImportAmountInvalid') {
  const text = normalizeArabicDigits(cellText(cell));
  const amount = Number(text);
  if (!/^\d+(?:\.\d{1,2})?$/.test(text) || !Number.isFinite(amount) || amount <= 0 || amount > 99999999.99) {
    throw new AdvanceImportError(errorKey, rowNumber);
  }
  return amount;
}

type DatePrecision = 'day' | 'month';
const DATE_PATTERNS = { day: /^\d{4}-\d{2}-\d{2}$/, month: /^\d{4}-\d{2}$/ };

function dateCellText(cell: unknown, rowNumber: number): string {
  if (cell instanceof Date && !isValid(cell)) throw new AdvanceImportError('advanceImportDateInvalid', rowNumber);
  return cell instanceof Date ? formatDate(cell) : normalizeArabicDigits(cellText(cell));
}

function dateAtPrecision(cell: unknown, text: string, precision: DatePrecision): string {
  return precision === 'month' && cell instanceof Date ? text.slice(0, 7) : text;
}

function isValidImportDate(text: string, precision: DatePrecision): boolean {
  return DATE_PATTERNS[precision].test(text) && !text.startsWith('0000')
    && isValid(parseISO(precision === 'month' ? `${text}-01` : text));
}

export function importDate(cell: unknown, fallback: string, rowNumber: number, precision: DatePrecision = 'day') {
  const text = dateCellText(cell, rowNumber);
  if (!text) return fallback;
  const dateText = dateAtPrecision(cell, text, precision);
  if (!isValidImportDate(dateText, precision)) {
    throw new AdvanceImportError('advanceImportDateInvalid', rowNumber);
  }
  return dateText;
}

export function validateHeaders(row: unknown[], expected: readonly string[]) {
  const headers = [...row].map(cellText);
  while (headers.at(-1) === '') headers.pop();
  if (headers.length !== expected.length || headers.some((header, index) => header !== expected[index])) {
    throw new AdvanceImportError('advanceImportHeadersInvalid');
  }
}

function installmentCount(amount: number, monthly: number, rowNumber: number): number {
  // Both amounts have at most two decimals; integer cents avoid 0.07 / 0.01 rounding up to 8.
  const installments = Math.ceil(Math.round(amount * 100) / Math.round(monthly * 100));
  if (!Number.isSafeInteger(installments) || installments < 1 || installments > 2147483647) throw new AdvanceImportError('advanceImportAmountInvalid', rowNumber);
  return installments;
}

function prepareAdvanceRow(row: unknown[], employees: AdvanceImportEmployee[], rowNumber: number, today: Date): AdvancePayload {
  const employee = findEmployee(row, employees, rowNumber);
  const amount = positiveAmount(row[2], rowNumber);
  const monthly = cellText(row[3]) === '' ? amount : positiveAmount(row[3], rowNumber);
  const installments = installmentCount(amount, monthly, rowNumber);
  return {
    employee_id: employee.id, amount, monthly_amount: monthly, total_installments: installments,
    disbursement_date: importDate(row[4], format(today, 'yyyy-MM-dd'), rowNumber),
    first_deduction_month: importDate(row[5], format(today, 'yyyy-MM'), rowNumber, 'month'),
    status: 'active',
  };
}

/** Validate the entire spreadsheet before dispatching any financial writes. */
export function prepareAdvanceImport(matrix: unknown[][], employees: AdvanceImportEmployee[], today = new Date()): AdvancePayload[] {
  validateHeaders(matrix[0] ?? [], ADVANCE_IO_COLUMNS.map((column) => column.label));
  const payloads: AdvancePayload[] = [];
  for (let index = 1; index < matrix.length; index++) {
    const row = matrix[index];
    if (row.every(cell => cellText(cell) === '')) continue;
    const rowNumber = index + 1;
    payloads.push(prepareAdvanceRow(row, employees, rowNumber, today));
  }
  if (payloads.length === 0) throw new AdvanceImportError('advanceImportEmpty');
  return payloads;
}
