import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { createQueryClientWrapper } from '@shared/test/authedQuerySetup';

const { tableResults, fromMock, rpcMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) => createQueryBuilder(tableResultsLocal[table] ?? { data: [], error: null })),
    rpcMock: vi.fn(),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: { from: fromMock, rpc: rpcMock },
}));

// The active-ids RPC is not deployed in these cases, so the hook uses the table reads.
const MISSING_RPC = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };

const mockAuth = vi.hoisted(() => ({
  user: { id: 'u1' },
  session: { access_token: 'tok' },
}));

vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  authQueryUserId: (uid: string | null | undefined) => uid ?? '__none__',
  useAuthQueryGate: () => ({
    enabled: true,
    authReady: true,
    userId: 'u1',
    authLoading: false,
  }),
}));

vi.mock('@shared/hooks/useQueryErrorToast', () => ({
  useQueryErrorToast: vi.fn(),
}));

import { useMonthlyActiveEmployeeIds } from './useMonthlyActiveEmployeeIds';

describe('useMonthlyActiveEmployeeIds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(tableResults)) Reflect.deleteProperty(tableResults, k);
    mockAuth.session = { access_token: 'tok' };
    mockAuth.user = { id: 'u1' };
    fromMock.mockImplementation((table: string) =>
      createQueryBuilder(tableResults[table] ?? { data: [], error: null }),
    );
    rpcMock.mockResolvedValue(MISSING_RPC);
  });

  it('merges employee ids from orders, attendance, and salaries when Supabase succeeds', async () => {
    tableResults.daily_orders = {
      data: [{ employee_id: 'e1' }, { employee_id: 'e2' }],
      error: null,
    };
    tableResults.attendance = {
      data: [{ employee_id: 'e2' }, { employee_id: 'e3' }],
      error: null,
    };
    tableResults.salary_records = {
      data: [{ employee_id: 'e3' }],
      error: null,
    };

    const { result } = renderHook(() => useMonthlyActiveEmployeeIds('2026-03'), { wrapper: createQueryClientWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeDefined();
    const ids = result.current.data?.employeeIds ?? new Set<string>();
    expect(ids.has('e1')).toBe(true);
    expect(ids.has('e2')).toBe(true);
    expect(ids.has('e3')).toBe(true);
    expect(fromMock).toHaveBeenCalledWith('daily_orders');
    expect(fromMock).toHaveBeenCalledWith('attendance');
    expect(fromMock).toHaveBeenCalledWith('salary_records');
  });

  it('uses the single RPC when it is deployed and reads no month table', async () => {
    rpcMock.mockResolvedValue({ data: { employee_ids: ['e1', 'e3'], order_employee_ids: ['e1'] }, error: null });

    const { result } = renderHook(() => useMonthlyActiveEmployeeIds('2026-03'), { wrapper: createQueryClientWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.employeeIds).toEqual(new Set(['e1', 'e3']));
    expect(result.current.data?.orderEmployeeIds).toEqual(new Set(['e1']));
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('surfaces error when daily_orders query fails', async () => {
    tableResults.daily_orders = { data: null, error: new Error('orders query failed') };
    tableResults.attendance = { data: [], error: null };
    tableResults.salary_records = { data: [], error: null };

    const { result } = renderHook(() => useMonthlyActiveEmployeeIds('2026-03'), { wrapper: createQueryClientWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toContain('orders query failed');
  });

  it('does not run query when session is null', async () => {
    mockAuth.session = null as any;

    const { result } = renderHook(() => useMonthlyActiveEmployeeIds('2026-03'), { wrapper: createQueryClientWrapper() });

    await waitFor(() => expect(result.current.fetchStatus).toBe('idle'));
    expect(fromMock).not.toHaveBeenCalled();
  });
});
