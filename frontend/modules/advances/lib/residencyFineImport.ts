import { normalizeArabicDigits } from '@shared/lib/formatters';
import type { ResidencyFine, ResidencyFineInput } from '@services/residencyFineService';
import { AdvanceImportError, cellText, importDate, positiveAmount, validateHeaders, type AdvanceImportEmployee } from './advanceImport';

export const RESIDENCY_FINE_HEADERS = [
  'اسم الموظف', 'رقم الهوية', 'تاريخ التجديد', 'المبلغ', 'شهر الخصم', 'ملاحظات',
] as const;

export function residencyFineExportRow(fine: ResidencyFine) {
  return [
    fine.employees?.name ?? '', fine.employees?.national_id ?? '', fine.incident_date ?? '',
    Number(fine.amount), fine.apply_month, fine.note ?? '',
  ];
}

function findRiderByNationalId(
  nameCell: unknown,
  idCell: unknown,
  employees: readonly AdvanceImportEmployee[],
  row: number,
): AdvanceImportEmployee {
  const name = cellText(nameCell);
  const nationalId = normalizeArabicDigits(cellText(idCell));
  const matches = employees.filter((employee) =>
    nationalId && normalizeArabicDigits(cellText(employee.national_id)) === nationalId);
  if (matches.length !== 1 || (name && matches[0].name.trim() !== name)) {
    throw new AdvanceImportError('advanceImportRiderInvalid', row);
  }
  return matches[0];
}

function parseResidencyFineRow(
  cells: unknown[],
  row: number,
  employees: readonly AdvanceImportEmployee[],
): ResidencyFineInput {
  const [nameCell, idCell, dateCell, amountCell, monthCell, noteCell] = cells;
  const rider = findRiderByNationalId(nameCell, idCell, employees, row);
  const renewalDate = importDate(dateCell, '', row);
  const applyMonth = importDate(monthCell, '', row, 'month');
  if (!renewalDate || !applyMonth) throw new AdvanceImportError('advanceImportDateInvalid', row);

  return {
    employeeId: rider.id,
    renewalDate,
    applyMonth,
    amount: positiveAmount(amountCell, row, 'residencyFineImportAmountInvalid'),
    note: cellText(noteCell),
  };
}

export function prepareResidencyFineImport(
  matrix: unknown[][],
  employees: readonly AdvanceImportEmployee[],
): ResidencyFineInput[] {
  validateHeaders(matrix[0] ?? [], RESIDENCY_FINE_HEADERS);
  const rows = matrix.slice(1)
    .map((cells, index) => ({ cells, row: index + 2 }))
    .filter(({ cells }) => cells.some((cell) => cellText(cell) !== ''));
  if (rows.length === 0) throw new AdvanceImportError('residencyFineImportEmpty');
  if (rows.length > 500) throw new AdvanceImportError('residencyFineImportLimit');

  return rows.map(({ cells, row }) => parseResidencyFineRow(cells, row, employees));
}
