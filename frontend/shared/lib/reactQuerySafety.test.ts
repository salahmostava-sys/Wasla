import { describe, expect, it, vi } from 'vitest';
import { ServiceError } from '@services/serviceError';
import { getHttpStatus, safeRetry, withQueryTimeout } from './reactQuerySafety';

describe('reactQuerySafety utility', () => {
  describe('safeRetry', () => {
    it('returns false if error is null or undefined', () => {
      expect(safeRetry(0, null as unknown as Error)).toBe(false);
    });

    it.each([400, 401, 403, 404, 409, 422, 429])('does not retry HTTP %s responses', (status) => {
      const error = Object.assign(new Error('Client response'), { status });
      expect(safeRetry(0, error)).toBe(false);
    });

    it.each([500, 502, 503, 504])('allows at most one retry for transient HTTP %s', (status) => {
      const serverError = Object.assign(new Error('Server error'), { status });

      expect(safeRetry(0, serverError)).toBe(true);
      expect(safeRetry(1, serverError)).toBe(false);
    });

    it.each([401, 403, 404, 409, 422, 429])('does not retry response.status HTTP %s', (status) => {
      expect(safeRetry(0, Object.assign(new Error('response error'), { response: { status } }))).toBe(false);
    });

    it('reads a bounded ServiceError cause chain', () => {
      const error = new ServiceError('wrapped', new ServiceError('wrapped again', { status: 422 }));
      expect(getHttpStatus(error)).toBe(422);
      expect(safeRetry(0, error)).toBe(false);
    });

    it('does not repeat the SDK retry budget through service wrappers', () => {
      const error = new ServiceError('wrapped', new ServiceError('wrapped again', {
        status: 503, dataApiRetryHandled: true,
      }));
      expect(safeRetry(0, error)).toBe(false);
      expect(safeRetry(0, { status: 503, dataApiRetryHandled: false })).toBe(true);
    });

    it('never retries cancellation and retries a transient network error at most once', () => {
      const abortError = Object.assign(new Error('cancelled'), { name: 'AbortError' });
      expect(safeRetry(0, abortError)).toBe(false);
      expect(safeRetry(0, new TypeError('network unavailable'))).toBe(true);
      expect(safeRetry(1, new TypeError('network unavailable'))).toBe(false);
    });
  });

  describe('withQueryTimeout', () => {
    it('resolves successfully if promise finishes before timeout', async () => {
      const fastPromise = Promise.resolve('data');
      const result = await withQueryTimeout(fastPromise, 1000);
      expect(result).toBe('data');
    });

    it('rejects with timeout error if promise exceeds duration', async () => {
      vi.useFakeTimers();
      const slowPromise = new Promise<string>((resolve) => {
        setTimeout(() => resolve('slow'), 5000);
      });

      const pending = withQueryTimeout(slowPromise, 1000);

      vi.advanceTimersByTime(1001);

      await expect(pending).rejects.toThrow('انتهت مهلة تحميل البيانات. حاول مرة أخرى.');
      vi.useRealTimers();
    });
  });
});
