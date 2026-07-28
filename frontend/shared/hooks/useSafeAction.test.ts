import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useSafeAction, type SafeActionOptions } from './useSafeAction';

describe('useSafeAction hook', () => {
  const mockToastError = vi.fn();
  const mockToast = {
    error: mockToastError,
  } as unknown as SafeActionOptions['toast'];

  it('runs async function and tracks loading state', async () => {
    const { result } = renderHook(() =>
      useSafeAction({ toast: mockToast, errorTitle: 'فشل الإجراء' })
    );

    let resolveFn!: (val: string) => void;
    const asyncTask = new Promise<string>((resolve) => {
      resolveFn = resolve;
    });

    let runPromise: Promise<string | undefined>;
    act(() => {
      runPromise = result.current.run(() => asyncTask);
    });

    expect(result.current.loading).toBe(true);

    await act(async () => {
      resolveFn('success');
      await runPromise;
    });

    expect(result.current.loading).toBe(false);
  });

  it('catches thrown error and shows error toast', async () => {
    const { result } = renderHook(() =>
      useSafeAction({ toast: mockToast, errorTitle: 'فشل العملية' })
    );

    await act(async () => {
      const res = await result.current.run(async () => {
        throw new Error('شبكة غير متصلة');
      });
      expect(res).toBeUndefined();
    });

    expect(mockToastError).toHaveBeenCalledWith('فشل العملية', {
      description: 'شبكة غير متصلة',
    });
  });
});
