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

  it('accepts an optional Qiwa contract value with up to two decimal places', () => {
    const valid = employeeFormSchema.safeParse({
      name: 'محمد علي',
      phone: '050-123-4567',
      national_id: '1012345678',
      residency_expiry: '2025-12-31',
      license_status: 'has_license' as const,
      sponsorship_status: 'sponsored' as const,
      cities: [],
      qiwa_contract_value: '8500.75',
    });
    const zero = employeeFormSchema.safeParse({
      name: 'محمد علي',
      phone: '050-123-4567',
      national_id: '1012345678',
      residency_expiry: '2025-12-31',
      license_status: 'has_license' as const,
      sponsorship_status: 'sponsored' as const,
      cities: [],
      qiwa_contract_value: '0',
    });
    const negative = employeeFormSchema.safeParse({
      name: 'محمد علي',
      phone: '050-123-4567',
      national_id: '1012345678',
      residency_expiry: '2025-12-31',
      license_status: 'has_license' as const,
      sponsorship_status: 'sponsored' as const,
      cities: [],
      qiwa_contract_value: '-1',
    });
    const overPrecision = employeeFormSchema.safeParse({
      name: 'محمد علي',
      phone: '050-123-4567',
      national_id: '1012345678',
      residency_expiry: '2025-12-31',
      license_status: 'has_license' as const,
      sponsorship_status: 'sponsored' as const,
      cities: [],
      qiwa_contract_value: '8500.755',
    });

    expect(valid.success).toBe(true);
    expect(zero.success).toBe(true);
    expect(negative.success).toBe(false);
    expect(overPrecision.success).toBe(false);
  });

  const baseValid = {
    name: 'محمد علي',
    phone: '050-123-4567',
    national_id: '1012345678',
    residency_expiry: '2025-12-31',
    license_status: 'has_license' as const,
    sponsorship_status: 'sponsored' as const,
    cities: [],
  };

  it('accepts Qiwa components whose sum matches the stored contract total', () => {
    const result = employeeFormSchema.safeParse({
      ...baseValid,
      qiwa_basic_salary: '2000',
      qiwa_housing_allowance: '300',
      qiwa_transport_allowance: '100',
      qiwa_other_cash_allowances: '100',
      qiwa_contract_value: '2500',
    });
    expect(result.success).toBe(true);
  });

  it('rejects Qiwa components whose sum disagrees with the stored contract total', () => {
    const result = employeeFormSchema.safeParse({
      ...baseValid,
      qiwa_basic_salary: '2000',
      qiwa_housing_allowance: '300',
      qiwa_transport_allowance: '100',
      qiwa_other_cash_allowances: '100',
      qiwa_contract_value: '3000',
    });
    expect(result.success).toBe(false);
  });

  it('does not enforce consistency when components are incomplete', () => {
    const result = employeeFormSchema.safeParse({
      ...baseValid,
      qiwa_basic_salary: '2000',
      qiwa_contract_value: '2500',
    });
    expect(result.success).toBe(true);
  });

  it('accepts explicit zero components (distinct from unknown)', () => {
    const result = employeeFormSchema.safeParse({
      ...baseValid,
      qiwa_basic_salary: '2500',
      qiwa_housing_allowance: '0',
      qiwa_transport_allowance: '0',
      qiwa_other_cash_allowances: '0',
      qiwa_contract_value: '2500',
    });
    expect(result.success).toBe(true);
  });
});
