import { describe, it, expect } from 'vitest';
import { getSchemeContractRule, schemeFormSchema, type SchemeFormValues } from './schemeForm.schema';

describe('schemeForm.schema', () => {
  it('validates fixed monthly salary scheme', () => {
    const payload = {
      name: 'سكيمة راتب ثابت',
      schemeType: 'fixed_monthly',
      monthlyAmount: 4000,
      tiers: [],
      hasTarget: false,
    };

    const result = schemeFormSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('validates order based scheme with tier bands', () => {
    const payload = {
      name: 'سكيمة شرائح الطلبات',
      schemeType: 'order_based',
      tiers: [
        {
          from: 1,
          to: 100,
          pricePerOrder: 12,
          tierType: 'per_order_band',
        },
      ],
      hasTarget: true,
      targetOrders: 150,
      targetBonus: 500,
    };

    const result = schemeFormSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('rejects order based scheme with empty tiers', () => {
    const payload = {
      name: 'سكيمة بدون شرائح',
      schemeType: 'order_based',
      tiers: [],
      hasTarget: false,
    };

    const result = schemeFormSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it('validates target_salary and ignores stale hidden shortfallRate/tiers when inactive', () => {
    const validProrate = schemeFormSchema.safeParse({
      name: 'عقد تارجت',
      schemeType: 'target_salary',
      tiers: [{ from: 500, to: 100, pricePerOrder: -1, tierType: 'per_order_band' }],
      hasTarget: false,
      targetOrders: 400,
      targetSalary: 3000,
      extraRate: 8,
      shortfallMode: 'prorate',
      shortfallRate: -5,
    });
    expect(validProrate.success).toBe(true);

    const fractionalTarget = schemeFormSchema.safeParse({
      name: 'عقد تارجت',
      schemeType: 'target_salary',
      tiers: [],
      hasTarget: false,
      targetOrders: 400.5,
      targetSalary: 3000,
      extraRate: 8,
      shortfallMode: 'prorate',
    });
    expect(fractionalTarget.success).toBe(false);

    const missingDeductRate = schemeFormSchema.safeParse({
      name: 'عقد خصم',
      schemeType: 'target_salary',
      tiers: [],
      hasTarget: false,
      targetOrders: 400,
      targetSalary: 3000,
      extraRate: 8,
      shortfallMode: 'deduct',
      shortfallRate: 0,
    });
    expect(missingDeductRate.success).toBe(false);
  });

  it('enforces revenue_share percentage bounds and allows fixed share above 100', () => {
    const overPercent = schemeFormSchema.safeParse({
      name: 'حصة نسبة',
      schemeType: 'revenue_share',
      tiers: [],
      hasTarget: false,
      platformRate: 10,
      shareMode: 'percentage',
      companyShare: 105,
    });
    expect(overPercent.success).toBe(false);

    const fixedShare = schemeFormSchema.safeParse({
      name: 'حصة ثابتة',
      schemeType: 'revenue_share',
      tiers: [],
      hasTarget: false,
      platformRate: 10,
      shareMode: 'fixed',
      companyShare: 1000,
    });
    expect(fixedShare.success).toBe(true);
  });

  describe('hours_target', () => {
    const base = { name: 'أمازون ساعات', schemeType: 'hours_target', tiers: [], hasTarget: false } as const;

    it('accepts an hourly shortfall with a rate', () => {
      const result = schemeFormSchema.safeParse({
        ...base, targetSalary: 2100, extraRate: 8, shortfallMode: 'hourly', shortfallRate: 6,
      });
      expect(result.success).toBe(true);
    });

    it('accepts none and prorate without a rate', () => {
      for (const shortfallMode of ['none', 'prorate'] as const) {
        expect(schemeFormSchema.safeParse({ ...base, targetSalary: 2100, extraRate: 8, shortfallMode }).success).toBe(true);
      }
    });

    it('rejects a missing target salary', () => {
      const result = schemeFormSchema.safeParse({ ...base, extraRate: 8, shortfallMode: 'prorate' });
      expect(result.success).toBe(false);
    });

    it('rejects hourly without a rate', () => {
      const result = schemeFormSchema.safeParse({ ...base, targetSalary: 2100, extraRate: 8, shortfallMode: 'hourly' });
      expect(result.success).toBe(false);
    });

    it('rejects hourly and none on an orders target_salary scheme', () => {
      for (const shortfallMode of ['hourly', 'none'] as const) {
        const result = schemeFormSchema.safeParse({
          name: 'عقد تارجت', schemeType: 'target_salary', tiers: [], hasTarget: false,
          targetOrders: 400, targetSalary: 3000, extraRate: 8, shortfallMode, shortfallRate: 6,
        });
        expect(result.success).toBe(false);
      }
    });

    it('builds the hours rule, keeping the rate only for deduct and hourly', () => {
      const values = { ...base, targetSalary: 2100, extraRate: 8, shortfallRate: 6 } as unknown as SchemeFormValues;
      expect(getSchemeContractRule({ ...values, shortfallMode: 'hourly' }))
        .toEqual({ targetSalary: 2100, extraRate: 8, shortfallMode: 'hourly', shortfallRate: 6 });
      expect(getSchemeContractRule({ ...values, shortfallMode: 'none' }))
        .toEqual({ targetSalary: 2100, extraRate: 8, shortfallMode: 'none' });
    });
  });
});
