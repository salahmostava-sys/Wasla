import { describe, it, expect } from 'vitest';
import { hybridRuleFormSchema } from './hybridRuleForm.schema';

describe('hybridRuleForm.schema', () => {
  it('validates orders workType without shift constraints', () => {
    const payload = {
      workType: 'orders' as const,
      fallback_to_orders: true,
    };

    const result = hybridRuleFormSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('validates hybrid workType when shift hours and rate are provided', () => {
    const payload = {
      workType: 'hybrid' as const,
      min_hours_for_shift: 8,
      shift_rate: 150,
      fallback_to_orders: true,
    };

    const result = hybridRuleFormSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('rejects hybrid workType when shift hours or rate is missing', () => {
    const payload = {
      workType: 'hybrid' as const,
      fallback_to_orders: true,
    };

    const result = hybridRuleFormSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });
});
