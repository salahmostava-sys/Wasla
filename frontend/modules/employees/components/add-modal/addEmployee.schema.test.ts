import { describe, it, expect } from 'vitest';
import { employeeFormSchema } from './addEmployee.schema';

describe('addEmployee.schema', () => {
  it('validates a valid employee payload', () => {
    const payload = {
      name: 'محمد علي',
      phone: '050-123-4567',
      national_id: '1012345678',
      email: 'employee@wasla.com',
      residency_expiry: '2025-12-31',
      license_status: 'has_license' as const,
      sponsorship_status: 'sponsored' as const,
      status: 'active' as const,
      preferred_language: 'ar' as const,
      cities: [],
    };

    const result = employeeFormSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('rejects employee payload with invalid phone or national ID', () => {
    const invalidPhone = {
      name: 'علي أحمد',
      phone: '123456',
      national_id: '1012345678',
      residency_expiry: '2025-12-31',
      license_status: 'has_license' as const,
      sponsorship_status: 'sponsored' as const,
      cities: [],
    };

    const resultPhone = employeeFormSchema.safeParse(invalidPhone);
    expect(resultPhone.success).toBe(false);

    const invalidNationalId = {
      name: 'علي أحمد',
      phone: '050-123-4567',
      national_id: '999',
      residency_expiry: '2025-12-31',
      license_status: 'has_license' as const,
      sponsorship_status: 'sponsored' as const,
      cities: [],
    };

    const resultId = employeeFormSchema.safeParse(invalidNationalId);
    expect(resultId.success).toBe(false);
  });
});
