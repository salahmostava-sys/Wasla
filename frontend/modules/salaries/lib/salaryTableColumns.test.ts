import { describe, expect, it } from 'vitest';
import {
  buildSalaryTableColumns,
  customSalaryColumnId,
  getSalaryStickyOffsets,
  platformSalaryColumnId,
  SALARY_COLUMN_IDS,
} from './salaryTableColumns';

describe('salary table column definitions', () => {
  it('includes fixed, platform, addition, and deduction columns from current metadata', () => {
    const columns = buildSalaryTableColumns(['HungerStation'], {
      HungerStation: [
        { key: 'bonus', label: 'Bonus', column_type: 'bonus' },
        { key: 'uniform', label: 'Uniform', column_type: 'deduction' },
      ],
    });

    expect(columns.map((column) => column.id)).toEqual(expect.arrayContaining([
      SALARY_COLUMN_IDS.employeeName,
      platformSalaryColumnId('HungerStation'),
      customSalaryColumnId('HungerStation___bonus'),
      customSalaryColumnId('HungerStation___uniform'),
    ]));
    expect(columns.find((column) => column.id === customSalaryColumnId('HungerStation___bonus'))).toMatchObject({
      group: 'additions',
      label: 'Bonus',
    });
    expect(columns.find((column) => column.id === customSalaryColumnId('HungerStation___uniform'))).toMatchObject({
      group: 'deductions',
      label: 'Uniform',
    });
    expect(columns.find((column) => column.id === SALARY_COLUMN_IDS.employeeName)?.mandatory).toBe(true);
  });

  it('compacts sticky offsets when preceding sticky columns are hidden', () => {
    const visible = new Set([
      SALARY_COLUMN_IDS.employeeName,
      SALARY_COLUMN_IDS.nationalId,
    ]);

    expect(getSalaryStickyOffsets(visible)).toEqual({
      employeeName: 0,
      nationalId: 220,
    });
  });
});
