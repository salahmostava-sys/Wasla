import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useSpreadsheetGrid } from './useSpreadsheetGrid';

const APPS = [
  { id: 'app-1', name: 'Talabat' },
  { id: 'app-2', name: 'Jahez' },
];

// One stable object per mocked source: the point of the test is that the hook,
// not its inputs, is what keeps the references steady across renders.
const queries = vi.hoisted(() => ({
  loading: false,
  employees: [] as unknown[],
  apps: [] as unknown[],
  appEmployeeIds: {},
  spreadsheetMonthData: {},
  spreadsheetMonthLock: false,
  spreadsheetBaseError: null,
  spreadsheetMonthError: null,
  spreadsheetLockError: null,
  qk: { monthLock: () => ['lock'], monthRaw: () => ['month-raw'] },
}));
queries.apps = APPS;
const urlState = vi.hoisted(() => ({ platform: undefined as string | undefined }));

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: undefined }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: () => ({ permissions: { can_edit: true } }),
}));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, userId: 'u1' }),
  authQueryUserId: (id: string) => id,
}));
vi.mock('@shared/hooks/useUrlParamState', () => ({
  useUrlParamState: (key: string, initial = '') => [key === 'platform' ? urlState.platform ?? initial : initial, vi.fn()],
}));
vi.mock('@app/providers/TemporalContext', () => ({
  useTemporalContext: () => ({ selectedMonth: '2026-03', setSelectedMonth: vi.fn() }),
}));
vi.mock('@modules/orders/hooks/useSpreadsheetQueries', () => ({
  useSpreadsheetQueries: () => queries,
}));
vi.mock('@shared/components/ui/sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@services/orderService', () => ({ orderService: {} }));
vi.mock('@services/performanceService', () => ({ performanceService: {} }));
vi.mock('@services/bulkDeleteService', () => ({ bulkDeleteService: {} }));
vi.mock('@modules/salaries/lib/payrollFreshness', () => ({ payrollMonthChanged: vi.fn() }));

it('removes a zeroed platform count without changing other platforms or days', () => {
  const { result } = renderHook(() => useSpreadsheetGrid());
  act(() => result.current.handlePopoverApply('driver', 1, { first: 4, second: 9 }));
  act(() => result.current.handlePopoverApply('driver', 2, { first: 2 }));
  act(() => result.current.handlePopoverApply('driver', 1, { first: 0 }));
  expect(result.current.data).not.toHaveProperty('driver::first::1');
  expect(result.current.data['driver::first::2']).toBe(2);
  expect(result.current.data['driver::second::1']).toBe(9);
});

describe('useSpreadsheetGrid reference stability', () => {
  it('keeps visibleApps, dayArr and toggleExpand identical across re-renders with the same inputs', () => {
    const { result, rerender } = renderHook(() => useSpreadsheetGrid());
    const first = result.current;

    rerender();

    expect(result.current.visibleApps).toBe(first.visibleApps);
    expect(result.current.dayArr).toBe(first.dayArr);
    expect(result.current.toggleExpand).toBe(first.toggleExpand);
    expect(first.dayArr).toHaveLength(31);
    expect(first.visibleApps).toEqual(APPS);
  });

  it('keeps visibleApps identical across re-renders when a platform filter is active', () => {
    urlState.platform = 'app-1';
    try {
      const { result, rerender } = renderHook(() => useSpreadsheetGrid());
      const first = result.current.visibleApps;

      rerender();

      expect(first).toEqual([APPS[0]]);
      expect(result.current.visibleApps).toBe(first);
    } finally {
      urlState.platform = undefined;
    }
  });
});

describe('useSpreadsheetGrid handlePopoverApply', () => {
  it('writes positive counts and removes the cell when a count drops to zero', () => {
    const { result } = renderHook(() => useSpreadsheetGrid());

    act(() => result.current.handlePopoverApply('e1', 3, { 'app-1': 4, 'app-2': 2 }));
    expect(result.current.data['e1::app-1::3']).toBe(4);
    expect(result.current.data['e1::app-2::3']).toBe(2);

    act(() => result.current.handlePopoverApply('e1', 3, { 'app-1': 0 }));
    expect(result.current.data['e1::app-1::3']).toBeUndefined();
    expect(result.current.data['e1::app-2::3']).toBe(2);
  });
});
