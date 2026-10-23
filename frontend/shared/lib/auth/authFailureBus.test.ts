import { describe, expect, it, vi } from 'vitest';
import {
  emitAuthFailure,
  isStrictUnauthenticatedError,
  onAuthFailure,
} from './authFailureBus';

describe('authFailureBus utility', () => {
  describe('isStrictUnauthenticatedError', () => {
    it('returns true for status 401 (direct or nested cause)', () => {
      expect(isStrictUnauthenticatedError({ status: 401 })).toBe(true);
      expect(isStrictUnauthenticatedError({ cause: { status: 401 } })).toBe(true);
    });

    it('does not treat a permission answer (403) as a dead session', () => {
      expect(isStrictUnauthenticatedError({ status: 403 })).toBe(false);
      expect(isStrictUnauthenticatedError({ cause: { status: 403 } })).toBe(false);
    });

    it('ignores a 401 from an internal /api function', () => {
      expect(isStrictUnauthenticatedError({ name: 'ServerFunctionError', status: 401 })).toBe(false);
      expect(isStrictUnauthenticatedError({ cause: { name: 'ServerFunctionError', status: 401 } })).toBe(false);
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
