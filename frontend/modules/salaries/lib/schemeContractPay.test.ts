import { describe, expect, it } from 'vitest';
import { calculateSchemeContractPay } from './schemeContractPay';

describe('monthly salary contract preview', () => {
  const target = { targetSalary: 3000, extraRate: 8, shortfallMode: 'prorate' } as const;

  it.each([[0, 0], [300, 2250], [400, 3000], [450, 3400]])(
    'prices %d orders with prorated shortfall', (orders, expected) => {
      expect(calculateSchemeContractPay(target, orders, 400)).toBe(expected);
    },
  );

  it('deducts the price of missing orders and floors at zero', () => {
    const rule = { ...target, shortfallMode: 'deduct', shortfallRate: 10 } as const;
    expect(calculateSchemeContractPay(rule, 300, 400)).toBe(2000);
    expect(calculateSchemeContractPay(rule, 50, 400)).toBe(0);
  });

  it('leaves the balance after the monthly fixed amount or company percentage', () => {
    expect(calculateSchemeContractPay({ platformRate: 10, shareMode: 'fixed', companyShare: 1000 }, 500)).toBe(4000);
    expect(calculateSchemeContractPay({ platformRate: 10, shareMode: 'percentage', companyShare: 15 }, 500)).toBe(4250);
    expect(calculateSchemeContractPay({ platformRate: 10, shareMode: 'fixed', companyShare: 1000 }, 50)).toBe(0);
  });

  it('rounds a decimal half up the same way as the payroll engine', () => {
    expect(calculateSchemeContractPay({ platformRate: 4.1, shareMode: 'fixed', companyShare: 0 }, 15)).toBe(62);
  });
});
