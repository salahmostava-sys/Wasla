import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Employee } from '@modules/employees/types/employee.types';
import { useEmployeeTableView } from './useEmployeeTableView';

const employee = (id: string, name: string, city: string): Employee => ({
  id,
  name,
  city,
  status: 'active',
  salary_type: 'fixed',
  base_salary: 4000,
});

describe('useEmployeeTableView', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('filters and sorts employees from the persisted table criteria', () => {
    localStorage.setItem('table:employees:filters:v1', JSON.stringify({ city: 'jeddah' }));
    const employees = [
      employee('2', 'Ø²ÙŠØ¯', 'jeddah'),
      employee('1', 'Ø£Ø­Ù…Ø¯', 'jeddah'),
      employee('3', 'Ø¹Ù…Ø±', 'makkah'),
    ];

    const { result } = renderHook(() => useEmployeeTableView(employees));

    expect(result.current.filtered.map((row) => row.id)).toEqual(['1', '2']);
    expect(result.current.hasActiveFilters).toBe(true);
  });

  it('ignores a persisted English name column filter with no control to clear it', () => {
    localStorage.setItem('table:employees:filters:v1', JSON.stringify({ name_en: 'Zaid' }));
    const employees = [employee('1', 'Ahmed', 'jeddah'), employee('2', 'Zaid', 'jeddah')];

    const { result } = renderHook(() => useEmployeeTableView(employees));

    expect(result.current.filtered.map((row) => row.id)).toEqual(['1', '2']);
    expect(result.current.hasActiveFilters).toBe(false);
  });

  it('keeps typed search text and finds a departed employee outside the monthly list', () => {
    const employees = [employee('1', 'أحمد', 'jeddah'), { ...employee('2', 'هاشم', 'jeddah'), status: 'ended' } as Employee];
    const { result } = renderHook(() => useEmployeeTableView(employees, new Set<string>()));
    act(() => result.current.setColFilters({ name: 'هاشم' }));
    expect(result.current.colFilters.name).toBe('هاشم');
    expect(result.current.filtered.map((row) => row.id)).toEqual(['2']);
  });

  it('paginates without mixing page state into the page component', () => {
    const employees = Array.from({ length: 30 }, (_, index) => (
      employee(String(index + 1), `Ù…ÙˆØ¸Ù ${String(index + 1).padStart(2, '0')}`, 'jeddah')
    ));
    const { result } = renderHook(() => useEmployeeTableView(employees));

    act(() => {
      result.current.setPageSize(25);
      result.current.setPage(2);
    });

    expect(result.current.totalPages).toBe(2);
    expect(result.current.paginated).toHaveLength(5);
  });

  describe('departed employees', () => {
    const rows: Employee[] = [
      employee('active', 'Active', 'jeddah'),
      { ...employee('absconded', 'Absconded', 'jeddah'), sponsorship_status: 'absconded' },
      { ...employee('terminated', 'Terminated', 'jeddah'), sponsorship_status: 'terminated' },
      { ...employee('ended', 'Ended', 'jeddah'), status: 'ended' },
    ];

    it('hides departed employees without activity this month by default', () => {
      const { result } = renderHook(() => useEmployeeTableView(rows, new Set<string>()));

      expect(result.current.filtered.map((row) => row.id)).toEqual(['active']);
    });

    it('keeps a departed employee who has activity this month', () => {
      const { result } = renderHook(() => useEmployeeTableView(rows, new Set(['absconded'])));

      expect(result.current.filtered.map((row) => row.id)).toEqual(['active', 'absconded']);
    });

    it.each([
      [{ sponsorship_status: 'absconded' }, ['absconded']],
      [{ sponsorship_status: 'terminated' }, ['terminated']],
      [{ sponsorship_status: 'absconded,terminated' }, ['absconded', 'terminated']],
      [{ status: 'ended' }, ['ended']],
    ])('shows departed employees when the filter %o asks for them', (filters, expected) => {
      localStorage.setItem('table:employees:filters:v1', JSON.stringify(filters));
      const { result } = renderHook(() => useEmployeeTableView(rows, new Set<string>()));

      expect(result.current.filtered.map((row) => row.id).sort()).toEqual([...expected].sort());
    });
  });
});
