import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useAdvanceTable } from './useAdvanceTable';
import type { Advance } from '../types/advance.types';

it('keeps active and written-off advances for one employee in their respective views', () => {
  const advances = [
    { id: 'old', employee_id: 'emp', amount: 100, status: 'completed', is_written_off: true, employees: { name: 'Rider', national_id: null } },
    { id: 'current', employee_id: 'emp', amount: 200, status: 'active', is_written_off: false, employees: { name: 'Rider', national_id: null } },
  ] as Advance[];
  const props = { advances, employees: [{ id: 'emp', name: 'Rider' }], search: '', statusFilter: 'all', showWrittenOff: false, filters: {}, refetchAdvancesData: vi.fn(), deleteEmployeeAdvancesId: null, setDeleteEmployeeAdvancesId: vi.fn(), setDeletingEmployeeAdvances: vi.fn() };
  const { result, rerender } = renderHook(({ writtenOff }) => useAdvanceTable({ ...props, showWrittenOff: writtenOff }), { initialProps: { writtenOff: false } });
  expect(result.current.filtered.map(summary => summary.allAdvances.map(advance => advance.id))).toEqual([['current']]);
  expect(result.current.grandTotals.totalDebt).toBe(200);
  rerender({ writtenOff: true });
  expect(result.current.filtered.map(summary => summary.allAdvances.map(advance => advance.id))).toEqual([['old']]);
  expect(result.current.grandTotals.totalDebt).toBe(100);
});
