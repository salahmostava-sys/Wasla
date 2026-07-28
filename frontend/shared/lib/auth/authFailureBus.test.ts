import { describe, expect, it, vi } from 'vitest';
import {
  emitAuthFailure,
  isStrictUnauthenticatedError,
  onAuthFailure,
} from './authFailureBus';

describe('authFailureBus utility', () => {
  describe('isStrictUnauthenticatedError', () => {
    it('returns true for status 401 or 403 (direct or nested cause)', () => {
      expect(isStrictUnauthenticatedError({ status: 401 })).toBe(true);
      expect(isStrictUnauthenticatedError({ status: 403 })).toBe(true);
      expect(isStrictUnauthenticatedError({ cause: { status: 401 } })).toBe(true);
    });

    it('returns false for other status codes or null errors', () => {
      expect(isStrictUnauthenticatedError({ status: 500 })).toBe(false);
      expect(isStrictUnauthenticatedError(null)).toBe(false);
      expect(isStrictUnauthenticatedError(undefined)).toBe(false);
    });
  });

  describe('emitAuthFailure & onAuthFailure', () => {
    it('dispatches and receives auth failure custom events', () => {
      const handler = vi.fn();
      const unsubscribe = onAuthFailure(handler);

      emitAuthFailure({ source: 'query', reason: 'JWT expired' });

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith({
        source: 'query',
        reason: 'JWT expired',
      });

      unsubscribe();

      emitAuthFailure({ source: 'mutation', reason: 'Unauthorized' });
      expect(handler).toHaveBeenCalledTimes(1);
    });
  });
});
