import { act, renderHook } from '@testing-library/react';
import { createRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Employee } from '../types/employee.types';

const { deleteById, updateInlineEmployeeField, updateEmployee, registerAction } = vi.hoisted(() => ({
  deleteById: vi.fn(), updateInlineEmployeeField: vi.fn(), updateEmployee: vi.fn(), registerAction: vi.fn(),
}));

vi.mock('@services/employeeService', () => ({
  EMPLOYEE_DELETE_BLOCKED_MESSAGE: 'blocked',
  employeeService: {
    deleteById,
    updateInlineEmployeeField,
    updateEmployee,
  },
}));

vi.mock('@shared/context/UndoContext', () => ({
  useUndo: () => ({ registerAction }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import { useEmployeeActions } from './useEmployeeTable';

const deferred = () => {
  let resolve!: () => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

const employee = { id: 'employee-a', name: 'Employee A' } as Employee;

const buildParams = () => ({
  data: [employee],
  setData: vi.fn(),
  filtered: [employee],
  sortField: null,
  setSortField: vi.fn(),
  sortDir: null,
  setSortDir: vi.fn(),
  toast: vi.fn(),
  deleteEmployee: employee,
  setDeleteEmployee: vi.fn(),
  setDeleting: vi.fn(),
  setActionLoading: vi.fn(),
  statusDateDialog: null,
  statusDate: '',
  setStatusDateSaving: vi.fn(),
  setStatusDateDialog: vi.fn(),
  tableRef: createRef<HTMLTableElement>(),
  colFilters: {},
  setColFilters: vi.fn(),
});

describe('useEmployeeActions destructive-operation guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['', { city: 'Jeddah' }],
    ['all', { city: 'Jeddah' }],
    ['active', { city: 'Jeddah', status: 'active' }],
  ])('updates only the requested column filter for "%s"', (value, expected) => {
    const params = buildParams();
    const { result } = renderHook(() => useEmployeeActions(params));
    const previous = Object.freeze({ city: 'Jeddah', status: 'inactive' });
    act(() => result.current.setColFilter('status', value));
    const update = params.setColFilters.mock.calls[0][0];
    expect(update(previous)).toEqual(expected);
  });

  it('executes a double-invoked employee delete only once and releases on success', async () => {
    const pending = deferred();
    deleteById.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(undefined);
    const params = buildParams();
    const { result } = renderHook(() => useEmployeeActions(params));

    let first!: Promise<void>;
    let duplicate!: Promise<void>;
    act(() => {
      first = result.current.handleDelete();
      duplicate = result.current.handleDelete();
    });
    await Promise.resolve();
    expect(deleteById).toHaveBeenCalledTimes(1);
    pending.resolve();
    await act(async () => { await Promise.all([first, duplicate]); });

    await act(async () => { await result.current.handleDelete(); });
    expect(deleteById).toHaveBeenCalledTimes(2);
  });

  it('releases the employee delete guard after an error', async () => {
    deleteById.mockRejectedValueOnce(new Error('delete failed')).mockResolvedValueOnce(undefined);
    const params = buildParams();
    const { result } = renderHook(() => useEmployeeActions(params));

    await act(async () => { await result.current.handleDelete(); });
    await act(async () => { await result.current.handleDelete(); });

    expect(deleteById).toHaveBeenCalledTimes(2);
  });

  it('refreshes payroll on status save and undo without changing sponsorship', async () => {
    updateInlineEmployeeField.mockResolvedValue(undefined);
    const onPayrollInputChanged = vi.fn(() => Promise.resolve());
    const params = { ...buildParams(), data: [{ ...employee, status: 'active' as const }], onPayrollInputChanged };
    const { result } = renderHook(() => useEmployeeActions(params));
    await act(async () => { await result.current.saveField(employee.id, { field: 'status', value: 'inactive' }); });
    expect(updateInlineEmployeeField).toHaveBeenCalledWith(employee.id, { field: 'status', value: 'inactive' });
    await act(async () => { await registerAction.mock.calls[0][0].undoCommand(); });
    expect(updateInlineEmployeeField).toHaveBeenLastCalledWith(employee.id, { field: 'status', value: 'active' });
    expect(onPayrollInputChanged).toHaveBeenCalledTimes(2);
  });

  it('refreshes dependent data after saving and undoing platform assignments', async () => {
    updateInlineEmployeeField.mockImplementation(() => Promise.resolve());
    const refreshDependentQueries = vi.fn(() => Promise.resolve());
    const params = { ...buildParams(), refreshDependentQueries };
    const { result } = renderHook(() => useEmployeeActions(params));
    await act(async () => {
      await result.current.saveField(employee.id, {
        field: 'platform_apps', value: [{ id: 'app-1', name: 'Wasla' }],
      });
    });
    expect(refreshDependentQueries).toHaveBeenCalledTimes(1);
    await act(async () => { await registerAction.mock.calls[0][0].undoCommand(); });
    expect(updateInlineEmployeeField).toHaveBeenLastCalledWith(employee.id, {
      field: 'platform_apps', value: [],
    });
    expect(refreshDependentQueries).toHaveBeenCalledTimes(2);
  });
  it('refreshes payroll after a city or platform edit is saved, not after a plain text edit', async () => {
    updateInlineEmployeeField.mockImplementation(() => Promise.resolve());
    const onPayrollInputChanged = vi.fn(() => Promise.resolve());
    const params = { ...buildParams(), onPayrollInputChanged };
    const { result } = renderHook(() => useEmployeeActions(params));

    await act(async () => { await result.current.saveField(employee.id, { field: 'nationality', value: 'SA' }); });
    expect(onPayrollInputChanged).not.toHaveBeenCalled();

    await act(async () => { await result.current.saveField(employee.id, { field: 'city', value: 'Riyadh', cities: ['Riyadh'] }); });
    expect(onPayrollInputChanged).toHaveBeenCalledTimes(1);

    updateInlineEmployeeField.mockRejectedValueOnce(new Error('save failed'));
    await act(async () => {
      await result.current.saveField(employee.id, { field: 'platform_apps', value: [] }).catch(() => {});
    });
    expect(onPayrollInputChanged).toHaveBeenCalledTimes(1);
  });

  it('refreshes payroll only after a status change is saved', async () => {
    const onStatusChanged = vi.fn(() => Promise.resolve());
    const statusDateDialog = { emp: employee, newStatus: 'terminated', label: 'Terminated' };
    const params = { ...buildParams(), statusDateDialog, statusDate: '2026-11-01', onStatusChanged };
    const { result } = renderHook(() => useEmployeeActions(params));

    updateEmployee.mockRejectedValueOnce(new Error('save failed'));
    await act(async () => { await result.current.handleSaveStatusWithDate(); });
    expect(onStatusChanged).not.toHaveBeenCalled();

    updateEmployee.mockResolvedValueOnce(undefined);
    await act(async () => { await result.current.handleSaveStatusWithDate(); });
    expect(updateEmployee).toHaveBeenLastCalledWith(employee.id, {
      sponsorship_status: 'terminated', probation_end_date: '2026-11-01',
    });
    expect(onStatusChanged).toHaveBeenCalledTimes(1);
  });
});

describe('useEmployeeActions column filters', () => {
  const applySetColFilter = (key: string, value: string, previous: Record<string, string>) => {
    const params = buildParams();
    const { result } = renderHook(() => useEmployeeActions(params as never));
    act(() => result.current.setColFilter(key, value));
    const updater = params.setColFilters.mock.calls[0][0] as (prev: Record<string, string>) => Record<string, string>;
    return updater(previous);
  };

  it('stores a non-empty filter value', () => {
    expect(applySetColFilter('city', 'jeddah', { name: 'x' })).toEqual({ name: 'x', city: 'jeddah' });
  });

  it('removes the key when the value is empty or "all"', () => {
    expect(applySetColFilter('city', '', { city: 'jeddah', name: 'x' })).toEqual({ name: 'x' });
    expect(applySetColFilter('city', 'all', { city: 'jeddah' })).toEqual({});
  });
});
