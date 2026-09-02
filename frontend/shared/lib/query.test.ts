import { describe, expect, it, vi } from 'vitest';
import { toast } from '@shared/components/ui/sonner';
import { defaultQueryRetry, toastMutationError, toastQueryError } from './query';
import { ServiceError } from '@services/serviceError';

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

    it.each([400, 401, 403, 404, 409, 422, 429])('does not retry HTTP %s responses', (status) => {
      expect(defaultQueryRetry(0, { status })).toBe(false);
    });

    it.each([500, 502, 503, 504])('allows at most one retry for transient HTTP %s', (status) => {
      expect(defaultQueryRetry(0, { status })).toBe(true);
      expect(defaultQueryRetry(1, { status })).toBe(false);
    });

    it('does not retry nested client responses or bounded ServiceError causes', () => {
      expect(defaultQueryRetry(0, { response: { status: 429 } })).toBe(false);
      expect(defaultQueryRetry(0, new ServiceError('wrapped', { status: 403 }))).toBe(false);
    });

    it('does not retry AbortError and caps network failures at one retry', () => {
      expect(defaultQueryRetry(0, Object.assign(new Error('cancelled'), { name: 'AbortError' }))).toBe(false);
      expect(defaultQueryRetry(0, new TypeError('network unavailable'))).toBe(true);
      expect(defaultQueryRetry(1, new TypeError('network unavailable'))).toBe(false);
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
