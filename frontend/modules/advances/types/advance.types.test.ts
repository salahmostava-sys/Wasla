import { describe, expect, it } from 'vitest';

import { buildInstallmentsPayload } from './advance.types';

describe('advance installment scheduling', () => {
  it.each([
    { total: 0.07, count: 7, amounts: [0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01] },
    { total: 1, count: 3, amounts: [0.33, 0.33, 0.34] },
    { total: 0.05, count: 4, amounts: [0.01, 0.01, 0.01, 0.02] },
  ])('preserves $total across $count positive installments in cents', ({ total, count, amounts }) => {
    const installments = buildInstallmentsPayload('advance-1', '2026-10', total, count);

    expect(installments.map(installment => installment.amount)).toEqual(amounts);
    expect(installments.every(installment => installment.amount > 0)).toBe(true);
    expect(installments.reduce((sum, installment) => sum + Math.round(installment.amount * 100), 0))
      .toBe(Math.round(total * 100));
  });

  it.each([
    { scenario: 'more installments than available cents', month: '2026-10', total: 0.02, count: 3 },
    { scenario: 'a fractional installment count', month: '2026-10', total: 1, count: 1.5 },
    { scenario: 'an invalid deduction month', month: '2026-13', total: 1, count: 1 },
  ])('rejects $scenario instead of creating an invalid schedule', ({ month, total, count }) => {
    expect(() => buildInstallmentsPayload('advance-1', month, total, count)).toThrow(RangeError);
  });

  it('rolls December into the following year while preserving the final cent remainder', () => {
    const installments = buildInstallmentsPayload('advance-1', '2026-12', 10, 3);

    expect(installments).toEqual([
      { advance_id: 'advance-1', month_year: '2026-12', amount: 3.33, status: 'pending' },
      { advance_id: 'advance-1', month_year: '2027-01', amount: 3.33, status: 'pending' },
      { advance_id: 'advance-1', month_year: '2027-02', amount: 3.34, status: 'pending' },
    ]);
  });

  it.each([0, -1])('keeps an empty schedule for a nonpositive total of %s', total => {
    expect(buildInstallmentsPayload('advance-1', '2026-10', total, 3)).toEqual([]);
  });
});
