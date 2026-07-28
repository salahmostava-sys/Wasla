import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useSafeAction, type SafeActionOptions } from './useSafeAction';

describe('useSafeAction hook', () => {
  // Only `error` is exercised here; the cast keeps the fixture minimal while
  // still typing `mockToast.error` as a spy rather than collapsing it to `never`.
  const mockToast = {
    error: vi.fn(),
  } as unknown as SafeActionOptions['toast'] & { error: ReturnType<typeof vi.fn> };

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

    expect(mockToast.error).toHaveBeenCalledWith('فشل العملية', {
      description: 'شبكة غير متصلة',
    });
  });
});
