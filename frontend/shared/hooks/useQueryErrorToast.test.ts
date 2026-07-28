import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { toastQueryError } from '@shared/lib/query';
import { useQueryErrorToast } from './useQueryErrorToast';

vi.mock('@shared/lib/query', () => ({
  getErrorMessage: vi.fn((err) => (err instanceof Error ? err.message : String(err))),
  toastQueryError: vi.fn(),
}));

describe('useQueryErrorToast hook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not trigger toast when isError is false or error is null', () => {
    renderHook(() => useQueryErrorToast(false, null));
    expect(toastQueryError).not.toHaveBeenCalled();
  });

  it('triggers toastQueryError when isError is true', () => {
    const error = new Error('Failed to load riders');
    renderHook(() => useQueryErrorToast(true, error, 'Custom Title'));

    expect(toastQueryError).toHaveBeenCalledWith(
      error,
      'Custom Title',
      undefined
    );
  });

  it('dedupes toast calls when error message remains unchanged across rerenders', () => {
    const error = new Error('Same error');
    const { rerender } = renderHook(
      ({ isError, err }) => useQueryErrorToast(isError, err),
      { initialProps: { isError: true, err: error } }
    );

    const initialCallCount = (toastQueryError as ReturnType<typeof vi.fn>).mock.calls.length;

    // Rerender with same error should not trigger duplicate toast
    rerender({ isError: true, err: error });
    expect((toastQueryError as ReturnType<typeof vi.fn>).mock.calls.length).toBe(initialCallCount);
  });
});
