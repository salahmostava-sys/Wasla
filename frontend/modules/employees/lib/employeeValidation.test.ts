import { describe, expect, it } from 'vitest';
import { validateImportRow } from './employeeValidation';

describe('employeeValidation utility', () => {
  it('returns issues for missing required employee fields', () => {
    const issues = validateImportRow({} as never, 2);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.map((i) => i.issue)).toContain('الاسم مفقود');
    expect(issues.map((i) => i.issue)).toContain('رقم الهاتف مفقود');
    expect(issues.map((i) => i.issue)).toContain('رقم الهوية مفقود');
  });

  it('validates phone and national ID formats', () => {
    const invalidRow = {
      name: 'أحمد علي',
      phone: '12345',
      national_id: '9999',
    };

    const issues = validateImportRow(invalidRow as never, 3);
    expect(issues.map((i) => i.issue)).toContain('رقم الهاتف غير صالح');
    expect(issues.map((i) => i.issue)).toContain('رقم الهوية غير صالح');
  });

  it('passes validation for valid employee import rows', () => {
    const validRow = {
      name: 'أحمد علي',
      phone: '0501234567',
      national_id: '1012345678',
    };

    const issues = validateImportRow(validRow as never, 4);
    expect(issues).toEqual([]);
  });
});
