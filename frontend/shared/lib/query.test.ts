import { describe, expect, it, vi } from 'vitest';
import { toast } from '@shared/components/ui/sonner';
import { defaultQueryRetry, toastMutationError, toastQueryError } from './query';

vi.mock('@shared/components/ui/sonner', () => ({
  toast: {
    error: vi.fn(),
  },
}));

describe('query utility', () => {
  describe('defaultQueryRetry', () => {
    it('returns false for null or non-object errors', () => {
      expect(defaultQueryRetry(0, null)).toBe(false);
    });

    it('returns false for auth errors (401, 403)', () => {
      expect(defaultQueryRetry(0, { status: 401 })).toBe(false);
      expect(defaultQueryRetry(0, { status: 403 })).toBe(false);
    });

    it('allows retries up to 2 times for non-auth errors', () => {
      expect(defaultQueryRetry(0, { status: 500 })).toBe(true);
      expect(defaultQueryRetry(1, { status: 500 })).toBe(true);
      expect(defaultQueryRetry(2, { status: 500 })).toBe(false);
    });
  });

  describe('toastQueryError & toastMutationError', () => {
    it('triggers toast.error for query error with retry action when provided', () => {
      const onRetry = vi.fn();
      toastQueryError(new Error('Network error'), 'Failed', { onRetry });

      expect(toast.error).toHaveBeenCalled();
    });

    it('triggers toast.error for mutation error', () => {
      toastMutationError(new Error('Update failed'));
      expect(toast.error).toHaveBeenCalled();
    });
  });
});
