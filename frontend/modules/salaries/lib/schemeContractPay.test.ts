import { describe, expect, it } from 'vitest';
import { calculateSchemeContractPay } from './schemeContractPay';

describe('monthly salary contract preview', () => {
  const target = { targetSalary: 3000, extraRate: 8, shortfallMode: 'prorate' } as const;

  it.each([[0, 0], [-10, 0], [10.5, 0], [300, 2250], [400, 3000], [450, 3400]])(
    'prices %d orders with prorated shortfall', (orders, expected) => {
      expect(calculateSchemeContractPay(target, orders, 400)).toBe(expected);
    },
  );

  it.each([
    [0, 0],
    [50, 0],
    [300, 2000],
    [400, 3000],
    [450, 3400],
  ])('prices %d orders with fixed shortfall deduction and zero floor', (orders, expected) => {
    const rule = { ...target, shortfallMode: 'deduct', shortfallRate: 10 } as const;
    expect(calculateSchemeContractPay(rule, orders, 400)).toBe(expected);
  });

  it('returns zero for invalid or non-finite target contract inputs', () => {
    expect(calculateSchemeContractPay(target, 300, 0)).toBe(0);
    expect(calculateSchemeContractPay(target, 300, Number.NaN)).toBe(0);
    expect(calculateSchemeContractPay(target, 300, 400.5)).toBe(0);
    expect(calculateSchemeContractPay({ ...target, targetSalary: Number.NaN }, 300, 400)).toBe(0);
    expect(calculateSchemeContractPay({ ...target, shortfallMode: 'deduct' }, 300, 400)).toBe(0);
    expect(calculateSchemeContractPay({ ...target, extraRate: 0 }, 450, 400)).toBe(3000);
  });

  it.each([
    [{ platformRate: 10, shareMode: 'fixed', companyShare: 1000 } as const, 500, 4000],
    [{ platformRate: 10, shareMode: 'fixed', companyShare: 1000 } as const, 50, 0],
    [{ platformRate: 10, shareMode: 'fixed', companyShare: 1000 } as const, 0, 0],
    [{ platformRate: 10, shareMode: 'percentage', companyShare: 15 } as const, 500, 4250],
    [{ platformRate: 10, shareMode: 'percentage', companyShare: 0 } as const, 100, 1000],
    [{ platformRate: 10, shareMode: 'percentage', companyShare: 100 } as const, 100, 0],
    [{ platformRate: 10, shareMode: 'percentage', companyShare: 105 } as const, 100, 0],
    [{ platformRate: Number.NaN, shareMode: 'fixed', companyShare: 0 } as const, 100, 0],
    [{ platformRate: 10, shareMode: 'fixed', companyShare: -50 } as const, 100, 0],
  ])('computes revenue share %o for %d orders -> %d', (rule, orders, expected) => {
    expect(calculateSchemeContractPay(rule, orders)).toBe(expected);
  });

  it('rounds decimal halves up the same way as the payroll engine', () => {
    expect(calculateSchemeContractPay({ platformRate: 4.1, shareMode: 'fixed', companyShare: 0 }, 15)).toBe(62);
    expect(calculateSchemeContractPay({ platformRate: 3, shareMode: 'percentage', companyShare: 50 }, 1)).toBe(2);
    expect(calculateSchemeContractPay({ targetSalary: 5, extraRate: 0, shortfallMode: 'prorate' }, 1, 2)).toBe(3);
  });
});
