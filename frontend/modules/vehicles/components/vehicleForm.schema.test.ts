import { describe, it, expect } from 'vitest';
import { vehicleFormSchema } from './vehicleForm.schema';

describe('vehicleForm.schema', () => {
  it('validates active vehicle payload', () => {
    const payload = {
      plate_number: 'أ ب ج 1234',
      type: 'motorcycle',
      status: 'active',
      has_fuel_chip: true,
    };

    const result = vehicleFormSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('requires rental start date and monthly amount for rental status', () => {
    const invalidRental = {
      plate_number: 'أ ب ج 1234',
      type: 'car',
      status: 'rental',
      has_fuel_chip: false,
    };

    const resultInvalid = vehicleFormSchema.safeParse(invalidRental);
    expect(resultInvalid.success).toBe(false);

    const validRental = {
      plate_number: 'أ ب ج 1234',
      type: 'car',
      status: 'rental',
      has_fuel_chip: false,
      rental_start_date: '2025-01-01',
      rental_monthly_amount: 1500,
    };

    const resultValid = vehicleFormSchema.safeParse(validRental);
    expect(resultValid.success).toBe(true);
  });
});
