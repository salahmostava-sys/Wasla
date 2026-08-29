import { describe, expect, it } from 'vitest';
import {
  getPayrollColumnTone,
  salaryTableFrozenLeft,
  salaryTableFrozenWidth,
} from './salaryTableLayout';

describe('getPayrollColumnTone', () => {
  it.each(['addition', 'allowance', 'bonus', 'extra', 'earning'] as const)(
    'classifies %s as a positive semantic column',
    (type) => {
      expect(getPayrollColumnTone(type)).toMatchObject({
        name: 'positive',
        headerClass: expect.stringContaining('bg-success'),
        cellClass: expect.stringContaining('bg-success'),
      });
    },
  );

  it('classifies deductions as destructive and unknown columns as neutral', () => {
    expect(getPayrollColumnTone('deduction')).toMatchObject({
      name: 'destructive',
      headerClass: expect.stringContaining('bg-destructive'),
      cellClass: expect.stringContaining('bg-destructive'),
    });
    expect(getPayrollColumnTone('neutral').name).toBe('neutral');
  });

  it('reserves enough width to show a three-part employee name', () => {
    expect(salaryTableFrozenWidth.name).toBeGreaterThanOrEqual(220);
    expect(salaryTableFrozenLeft.jobTitle).toBe(
      salaryTableFrozenWidth.index + salaryTableFrozenWidth.name,
    );
  });
});
