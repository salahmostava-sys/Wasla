import { describe, expect, it } from 'vitest';
import type { Employee } from '@modules/employees/types/employee.types';
import { buildEmployeeKpiStats } from './employeeKpiViewModel';

function employee(id: string, overrides: Partial<Employee> = {}): Employee {
  return {
    id,
    name: `Employee ${id}`,
    status: 'active',
    salary_type: 'shift',
    base_salary: 3000,
    sponsorship_status: 'sponsored',
    license_status: 'has_license',
    ...overrides,
  };
}

describe('buildEmployeeKpiStats', () => {
  it('keeps raw totals while excluding non-operational employees from alerts and distributions', () => {
    const stats = buildEmployeeKpiStats([
      employee('active', {
        residency_expiry: '2026-08-20',
        city: 'makkah',
        nationality: 'سعودي',
        job_title: 'مندوب',
      }),
      employee('inactive', {
        status: 'inactive',
        residency_expiry: '2020-01-01',
        city: 'jeddah',
      }),
      employee('absconded', {
        sponsorship_status: 'absconded',
        residency_expiry: '2020-01-01',
      }),
    ], new Date('2026-08-08T12:00:00Z'));

    expect(stats.total).toBe(3);
    expect(stats.active).toBe(2);
    expect(stats.inactive).toBe(1);
    expect(stats.activeCount).toBe(1);
    expect(stats.residencyExpiring30).toBe(1);
    expect(stats.residencyExpired).toBe(0);
    expect(stats.cityCount).toEqual({ makkah: 1 });
    expect(stats.absconded).toBe(1);
  });

  it('calculates joins, age, and expiry boundaries against an injected date', () => {
    const stats = buildEmployeeKpiStats([
      employee('one', {
        join_date: '2026-08-01',
        birth_date: '1996-08-08',
        residency_expiry: '2026-09-07',
        health_insurance_expiry: '2026-08-08',
        probation_end_date: '2026-08-15',
      }),
      employee('two', {
        join_date: '2026-07-31',
        birth_date: '1986-08-08',
        residency_expiry: '2026-09-09',
      }),
    ], new Date('2026-08-08T12:00:00Z'));

    expect(stats.newThisMonth).toBe(1);
    expect(stats.avgAge).toBe(35);
    expect(stats.residencyExpiring30).toBe(1);
    expect(stats.residencyExpiring60).toBe(1);
    expect(stats.insuranceExpiring30).toBe(1);
    expect(stats.probationExpiring7).toBe(1);
  });
});
