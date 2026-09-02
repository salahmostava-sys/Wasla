import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEmployees } from './useEmployees';
import { employeeService } from '@services/employeeService';
import { createQueryClientWrapper } from '@shared/test/authedQuerySetup';

vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' }, session: { access_token: 'tok' } }),
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ userId: 'user-1', authReady: true }),
  authQueryUserId: (id: string) => id,
}));

vi.mock('@shared/hooks/useQueryErrorToast', () => ({
  useQueryErrorToast: vi.fn(),
}));

vi.mock('@services/employeeService', () => ({
  employeeService: {
    getAll: vi.fn(),
  },
}));

describe('useEmployees', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns employees when service succeeds', async () => {
    vi.mocked(employeeService.getAll).mockResolvedValue([
      { id: 'e1', name: 'Ahmed' },
    ] as unknown as Awaited<ReturnType<typeof employeeService.getAll>>);

    const { result } = renderHook(() => useEmployees(), { wrapper: createQueryClientWrapper({ queries: { retryDelay: 1 } }) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([{ id: 'e1', name: 'Ahmed' }]);
  });

  it('returns error when service fails', async () => {
    vi.mocked(employeeService.getAll).mockRejectedValue(new Error('db down'));

    const { result } = renderHook(() => useEmployees(), { wrapper: createQueryClientWrapper({ queries: { retryDelay: 1 } }) });

    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 4000 });
    expect(result.current.error?.message).toContain('db down');
  });

  it('returns empty list when service returns no rows', async () => {
    vi.mocked(employeeService.getAll).mockResolvedValue(
      [],
    );

    const { result } = renderHook(() => useEmployees(), { wrapper: createQueryClientWrapper({ queries: { retryDelay: 1 } }) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([]);
  });

  it('returns loading state initially', () => {
    vi.mocked(employeeService.getAll).mockReturnValue(new Promise(() => {}));

    const { result } = renderHook(() => useEmployees(), { wrapper: createQueryClientWrapper({ queries: { retryDelay: 1 } }) });
    expect(result.current.isLoading).toBe(true);
    expect(result.current.data).toBeUndefined();
  });

  it('fetches when session exists (calls getAll)', async () => {
    vi.mocked(employeeService.getAll).mockResolvedValue([
      { id: 'e1', name: 'Test' },
    ] as unknown as Awaited<ReturnType<typeof employeeService.getAll>>);

    const { result } = renderHook(() => useEmployees(), { wrapper: createQueryClientWrapper({ queries: { retryDelay: 1 } }) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(employeeService.getAll).toHaveBeenCalledTimes(1);
  });

  it('passes React Query cancellation to the Supabase request', async () => {
    let requestSignal: AbortSignal | undefined;
    vi.mocked(employeeService.getAll).mockImplementation((signal?: AbortSignal) => {
      requestSignal = signal;
      return new Promise(() => {});
    });

    const { unmount } = renderHook(() => useEmployees(), {
      wrapper: createQueryClientWrapper({ queries: { retry: false } }),
    });

    await waitFor(() => expect(employeeService.getAll).toHaveBeenCalledTimes(1));
    expect(requestSignal).toBeInstanceOf(AbortSignal);
    expect(requestSignal?.aborted).toBe(false);

    unmount();
    expect(requestSignal?.aborted).toBe(true);
  });

  it('aborts the Supabase request when the 12-second employee deadline expires', async () => {
    vi.useFakeTimers();
    let requestSignal: AbortSignal | undefined;
    vi.mocked(employeeService.getAll).mockImplementation((signal?: AbortSignal) => {
      requestSignal = signal;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
      });
    });

    renderHook(() => useEmployees(), {
      wrapper: createQueryClientWrapper({ queries: { retry: false } }),
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12_000);
    });

    expect(requestSignal?.aborted).toBe(true);
  });

});
