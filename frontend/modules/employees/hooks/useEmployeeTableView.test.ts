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
});
