import { act, renderHook } from '@testing-library/react';
import { createRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Employee } from '../types/employee.types';

const { deleteById } = vi.hoisted(() => ({ deleteById: vi.fn() }));

vi.mock('@services/employeeService', () => ({
  EMPLOYEE_DELETE_BLOCKED_MESSAGE: 'blocked',
  employeeService: {
    deleteById,
    updateInlineEmployeeField: vi.fn(),
    updateEmployee: vi.fn(),
  },
}));

vi.mock('@shared/context/UndoContext', () => ({
  useUndo: () => ({ registerAction: vi.fn() }),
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
});
