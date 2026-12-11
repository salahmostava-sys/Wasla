import { expect, it } from 'vitest';
import { prepareResidencyFineImport, RESIDENCY_FINE_HEADERS } from './residencyFineImport';

const employees = [{ id: 'e1', name: 'Ahmed Ali', national_id: '2400000000' }];
const validRow = ['Ahmed Ali', '٢٤٠٠٠٠٠٠٠٠', '2026-12-10', '١٢٥.٥٠', '2027-01', 'Late renewal'];

it('uses the national ID and preserves the chosen payroll month', () => {
  expect(prepareResidencyFineImport([[...RESIDENCY_FINE_HEADERS], validRow], employees)).toEqual([{
    employeeId: 'e1', renewalDate: '2026-12-10', amount: 125.5, applyMonth: '2027-01', note: 'Late renewal',
  }]);
});

it.each([
  [1, 'wrong ID', 'advanceImportRiderInvalid'],
  [2, '2026-02-30', 'advanceImportDateInvalid'],
  [3, '0', 'residencyFineImportAmountInvalid'],
  [4, '', 'advanceImportDateInvalid'],
])('rejects the whole file and identifies the invalid row for column %s', (column, value, key) => {
  const invalidRow = [...validRow];
  invalidRow[column] = value;
  expect(() => prepareResidencyFineImport([[...RESIDENCY_FINE_HEADERS], validRow, invalidRow], employees))
    .toThrow(expect.objectContaining({ translationKey: key, row: 3 }));
});
