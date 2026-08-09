import { describe, it, expect } from 'vitest';
import { schemeFormSchema } from './schemeForm.schema';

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
});
