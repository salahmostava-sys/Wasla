import { describe, it, expect } from 'vitest';
import { commercialRecordFormSchema } from './commercialRecord.schema';

describe('commercialRecord.schema', () => {
  it('validates commercial record with valid cost', () => {
    const payload = {
      name: 'شركة مهمة التوصيل',
      registrationNumber: '1010123456',
      residencyRenewalMonthlyCost: '500',
      residencyRenewalCostPeriod: 'monthly' as const,
    };

    const result = commercialRecordFormSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('rejects commercial record when name is missing', () => {
    const payload = {
      name: '',
      residencyRenewalMonthlyCost: '500',
      residencyRenewalCostPeriod: 'monthly' as const,
    };

    const result = commercialRecordFormSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it('rejects commercial record when monthly cost is negative', () => {
    const payload = {
      name: 'شركة التوصيل',
      residencyRenewalMonthlyCost: '-100',
      residencyRenewalCostPeriod: 'monthly' as const,
    };

    const result = commercialRecordFormSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });
});
