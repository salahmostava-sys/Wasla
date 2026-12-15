import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  parseBranchFilter,
  getEmployeeFieldValue,
  getEmployeeCities,
  applyEmployeeFilters,
  sortEmployees,
} from './employeeUtils';
import type { Employee } from '@modules/employees/types/employee.types';

const PINNED_TODAY = new Date('2026-06-15T10:00:00Z');

const mockEmployee: Employee = {
  id: '1',
  name: 'Test Name',
  name_en: 'Test Name EN',
  job_title: 'Developer',
  phone: '0501234567',
  email: 'test@example.com',
  national_id: '1234567890',
  city: 'Makkah',
  cities: ['Makkah', 'Jeddah'],
  status: 'active',
  salary_type: 'monthly',
  base_salary: 5000,
  residency_expiry: '2026-06-25',
  health_insurance_expiry: '2024-12-31',
  join_date: '2023-01-01',
  probation_end_date: '2023-04-01',
  birth_date: '1990-01-01',
  license_status: 'valid',
  sponsorship_status: 'transfer',
  commercial_record: 'CR123',
  platform_apps: [{ id: 'app1', name: 'App 1' }],
  nationality: 'Saudi',
  bank_account_number: 'SA123',
};

describe('employeeUtils', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(PINNED_TODAY);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('parseBranchFilter', () => {
    it('returns branch if valid', () => {
      expect(parseBranchFilter('makkah')).toBe('makkah');
      expect(parseBranchFilter('jeddah')).toBe('jeddah');
    });

    it('returns undefined if invalid or all', () => {
      expect(parseBranchFilter('all')).toBeUndefined();
      expect(parseBranchFilter('other' as never)).toBeUndefined();
    });
  });

  describe('getEmployeeFieldValue', () => {
    it('returns field value safely', () => {
      expect(getEmployeeFieldValue(mockEmployee, 'name')).toBe('Test Name');
      expect(getEmployeeFieldValue(mockEmployee, 'base_salary')).toBe(5000);
      expect(getEmployeeFieldValue(mockEmployee, 'non_existent')).toBeUndefined();
    });
  });

  describe('getEmployeeCities', () => {
    it('gets cities list', () => {
      expect(getEmployeeCities(mockEmployee)).toEqual(['makkah', 'jeddah']);
    });
  });

  describe('applyEmployeeFilters', () => {
    const e1 = { ...mockEmployee, id: '1', name: 'Ahmad' };
    const e2 = { ...mockEmployee, id: '2', name: 'Mohamed', city: 'Riyadh', cities: ['Riyadh'], status: 'inactive' };
    
    it('filters by name', () => {
      const res = applyEmployeeFilters([e1, e2], { name: 'ahmad' });
      expect(res).toHaveLength(1);
      expect(res[0].id).toBe('1');
    });

    it('filters by multiple fields', () => {
      const res = applyEmployeeFilters([e1, e2], { city: 'riyadh', status: 'inactive' });
      expect(res).toHaveLength(1);
      expect(res[0].id).toBe('2');
    });

    it('filters by residency_status', () => {
      const eValid = { ...mockEmployee, id: '3', residency_expiry: '2026-08-14' };
      const eUrgent = { ...mockEmployee, id: '4', residency_expiry: '2026-06-25' };
      const eExpired = { ...mockEmployee, id: '5', residency_expiry: '2026-06-05' };

      const resValid = applyEmployeeFilters([eValid, eUrgent, eExpired], { residency_status: 'valid' });
      expect(resValid).toHaveLength(2); // Valid includes urgent since days >= 0

      const resUrgent = applyEmployeeFilters([eValid, eUrgent, eExpired], { residency_status: 'urgent' });
      expect(resUrgent).toHaveLength(2); // implementation returns true for < 30 which includes expired
      expect(resUrgent.map(e => e.id)).toEqual(['4', '5']);

      const resExpired = applyEmployeeFilters([eValid, eUrgent, eExpired], { residency_status: 'expired' });
      expect(resExpired).toHaveLength(1);
      expect(resExpired[0].id).toBe('5');
    });

    it('filters by dates and ranges', () => {
      const res1 = applyEmployeeFilters([e1], { join_date: '2023-01-01' });
      expect(res1).toHaveLength(1);

      const res2 = applyEmployeeFilters([e1], { join_date: '2022-12-01..2023-02-01' });
      expect(res2).toHaveLength(1);

      const res3 = applyEmployeeFilters([e1], { join_date: '2023-02-01..' });
      expect(res3).toHaveLength(0);

      const res4 = applyEmployeeFilters([e1], { join_date: '..2023-02-01' });
      expect(res4).toHaveLength(1);
    });

    it('filters by platform apps', () => {
      const eWithApp = { ...mockEmployee, id: '1', platform_apps: [{ id: 'mrsool', name: 'Mrsool' }] };
      const eWithoutApp = { ...mockEmployee, id: '2', platform_apps: [] };

      const res = applyEmployeeFilters([eWithApp, eWithoutApp], { platform_apps: 'mrsool,jahez' });
      expect(res).toHaveLength(1);
      expect(res[0].id).toBe('1');
    });
    
    it('filters by all column filters gracefully', () => {
      // test a single match condition to ensure it parses the map correctly
      const res = applyEmployeeFilters([e1], {
        name_en: 'test name',
        national_id: '123',
        status: 'active'
      });
      expect(res).toHaveLength(1);
    });
  });

  describe('sortEmployees', () => {
    const e1 = { ...mockEmployee, id: '1', name: 'Ahmad', base_salary: 3000, status: 'active', sponsorship_status: 'transfer' };
    const e2 = { ...mockEmployee, id: '2', name: 'Zayed', base_salary: 5000, status: 'active', sponsorship_status: 'transfer' };
    const e3 = { ...mockEmployee, id: '3', name: 'Mohamed', base_salary: 4000, status: 'inactive', sponsorship_status: 'terminated' };

    it('sorts alphabetically asc and desc', () => {
      const sortedAsc = sortEmployees([e2, e1, e3], 'name', 'asc');
      // e3 is inactive so it goes to bottom
      expect(sortedAsc.map(e => e.id)).toEqual(['1', '2', '3']);

      const sortedDesc = sortEmployees([e2, e1, e3], 'name', 'desc');
      expect(sortedDesc.map(e => e.id)).toEqual(['2', '1', '3']);
    });

    it('sorts numerically', () => {
      const sortedAsc = sortEmployees([e2, e1], 'base_salary', 'asc');
      expect(sortedAsc.map(e => e.id)).toEqual(['1', '2']);

      const sortedDesc = sortEmployees([e2, e1], 'base_salary', 'desc');
      expect(sortedDesc.map(e => e.id)).toEqual(['2', '1']);
    });

    it('sorts by days_residency', () => {
      const eRes1 = { ...mockEmployee, id: '1', residency_expiry: '2026-06-25' };
      const eRes2 = { ...mockEmployee, id: '2', residency_expiry: '2026-08-04' };
      
      const sortedAsc = sortEmployees([eRes2, eRes1], 'days_residency', 'asc');
      expect(sortedAsc.map(e => e.id)).toEqual(['1', '2']);

      const sortedDesc = sortEmployees([eRes2, eRes1], 'days_residency', 'desc');
      expect(sortedDesc.map(e => e.id)).toEqual(['2', '1']);
    });

    it('returns original array if no sort field', () => {
      const res = sortEmployees([e2, e1], null, null);
      expect(res.map(e => e.id)).toEqual(['2', '1']);
    });
  });
});

// Second fixture set: Arabic names and single-city employees. Kept separate from
// the fixture above because the sort/filter expectations depend on the fixture's
// shape (one city vs two, active vs mixed status).
describe('employeeUtils — Arabic single-city fixture', () => {
  const arabicEmployee: Employee = {
    id: '1',
    name: 'محمد أحمد',
    name_en: 'Mohammed Ahmed',
    job_title: 'سائق',
    phone: '0501234567',
    email: 'test@example.com',
    national_id: '1234567890',
    city: 'makkah',
    cities: ['makkah'],
    join_date: '2024-01-15',
    birth_date: '1990-05-20',
    residency_expiry: '2025-12-31',
    status: 'active',
    salary_type: 'shift',
    base_salary: 5000,
    license_status: 'has_license',
    sponsorship_status: 'sponsored',
  };

  describe('getEmployeeCities', () => {
    it('should return cities array', () => {
      expect(getEmployeeCities(arabicEmployee)).toEqual(['makkah']);
    });

    it('should fall back to the city field when cities is null', () => {
      expect(getEmployeeCities({ ...arabicEmployee, cities: null, city: 'makkah' })).toContain('makkah');
    });

    it('should return an empty list when neither cities nor city is set', () => {
      expect(getEmployeeCities({ ...arabicEmployee, cities: [], city: null })).toEqual([]);
    });
  });

  describe('applyEmployeeFilters', () => {
    const employees: Employee[] = [
      arabicEmployee,
      {
        ...arabicEmployee,
        id: '2',
        name: 'علي حسن',
        status: 'inactive',
        city: 'jeddah',
        cities: ['jeddah'],
        phone: '0559876543',
        national_id: '9876543210',
        birth_date: '1980-01-01',
        residency_expiry: '2023-01-01',
        email: 'other@test.com',
      },
    ];

    it('should filter by Arabic name fragment', () => {
      const result = applyEmployeeFilters(employees, { name: 'محمد' });
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('محمد أحمد');
    });

    it('should filter by status', () => {
      const result = applyEmployeeFilters(employees, { status: 'active' });
      expect(result).toHaveLength(1);
      expect(result[0].status).toBe('active');
    });

    it('should filter by city', () => {
      const result = applyEmployeeFilters(employees, { city: 'jeddah' });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('2');
    });

    it('should return everything when no filters are supplied', () => {
      expect(applyEmployeeFilters(employees, {})).toHaveLength(2);
    });

    it('should filter by phone and national_id', () => {
      expect(applyEmployeeFilters(employees, { phone: '0501234567' })).toHaveLength(1);
      expect(applyEmployeeFilters(employees, { national_id: '1234567890' })).toHaveLength(1);
    });

    it('should filter by date fields and return nothing for unmatched ones', () => {
      expect(applyEmployeeFilters(employees, { birth_date: '1990-05-20' })).toHaveLength(1);
      expect(applyEmployeeFilters(employees, { probation_end_date: '2024-04-15' })).toHaveLength(0);
      expect(applyEmployeeFilters(employees, { residency_combined: '2025-12-31' })).toHaveLength(1);
      expect(applyEmployeeFilters(employees, { health_insurance_expiry: '2026-01-01' })).toHaveLength(0);
      expect(applyEmployeeFilters(employees, { license_expiry: '2026-01-01' })).toHaveLength(0);
    });

    it('should filter by email and bank_account_number', () => {
      expect(applyEmployeeFilters(employees, { email: 'test@example.com' })).toHaveLength(1);
      expect(applyEmployeeFilters(employees, { bank_account_number: 'SA1234' })).toHaveLength(0);
    });
  });

  describe('sortEmployees', () => {
    const employees: Employee[] = [
      { ...arabicEmployee, id: '1', name: 'محمد', base_salary: 5000 },
      { ...arabicEmployee, id: '2', name: 'أحمد', base_salary: 6000 },
      { ...arabicEmployee, id: '3', name: 'علي', base_salary: 4000 },
    ];

    it('should sort Arabic names ascending and descending', () => {
      expect(sortEmployees(employees, 'name', 'asc')[0].name).toBe('أحمد');
      expect(sortEmployees(employees, 'name', 'desc')[0].name).toBe('محمد');
    });

    it('should sort by salary ascending and descending', () => {
      expect(sortEmployees(employees, 'base_salary', 'asc')[0].base_salary).toBe(4000);
      expect(sortEmployees(employees, 'base_salary', 'desc')[0].base_salary).toBe(6000);
    });

    it('should not mutate the input array', () => {
      const original = [...employees];
      sortEmployees(employees, 'name', 'asc');
      expect(employees).toEqual(original);
    });
  });
});
