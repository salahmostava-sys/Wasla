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
  it('excludes departed sponsorships from the summary and inactive staff from operational metrics', () => {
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

    expect(stats.total).toBe(2);
    expect(stats.active).toBe(1);
    expect(stats.inactive).toBe(1);
    expect(stats.activeCount).toBe(1);
    expect(stats.residencyExpiring30).toBe(1);
    expect(stats.residencyExpired).toBe(0);
    expect(stats.cityCount).toEqual({ makkah: 1 });
    expect(stats.absconded).toBe(1);
  });

  it('excludes absconded and terminated staff from all summary lists but retains sponsorship counts', () => {
    const current = employee('current');
    const stats = buildEmployeeKpiStats([
      current,
      employee('a', { sponsorship_status: 'absconded', status: 'inactive' }),
      employee('b', { sponsorship_status: 'terminated', status: 'ended' }),
      employee('c', { sponsorship_status: 'terminated', join_date: '2026-08-04', birth_date: '1996-01-01' }),
    ], new Date('2026-08-08T12:00:00Z'));

    expect(stats).toMatchObject({
      total: 1, active: 1, inactive: 0, ended: 0, newThisMonth: 0, avgAge: null,
      absconded: 1, terminated: 2,
    });
    expect(stats.lists.all).toEqual([current]);
    expect(stats.lists.activeRaw).toEqual([current]);
    expect(stats.lists.inactive).toEqual([]);
    expect(stats.lists.ended).toEqual([]);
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
