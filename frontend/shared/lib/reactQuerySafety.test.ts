import { describe, expect, it, vi } from 'vitest';
import { safeRetry, withQueryTimeout } from './reactQuerySafety';

describe('reactQuerySafety utility', () => {
  describe('safeRetry', () => {
    it('returns false if error is null or undefined', () => {
      expect(safeRetry(0, null as unknown as Error)).toBe(false);
    });

    it.each([400, 401, 403, 404, 409, 422, 429])('does not retry HTTP %s responses', (status) => {
      const error = Object.assign(new Error('Client response'), { status });
      expect(safeRetry(0, error)).toBe(false);
    });

    it('allows one retry for a transient server error', () => {
      const err500 = Object.assign(new Error('Server error'), { status: 500 });

      expect(safeRetry(0, err500)).toBe(true);
      expect(safeRetry(1, err500)).toBe(false);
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
