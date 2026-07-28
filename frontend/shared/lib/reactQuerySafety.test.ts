import { describe, expect, it, vi } from 'vitest';
import { safeRetry, withQueryTimeout } from './reactQuerySafety';

describe('reactQuerySafety utility', () => {
  describe('safeRetry', () => {
    it('returns false if error is null or undefined', () => {
      expect(safeRetry(0, null as unknown as Error)).toBe(false);
    });

    it('returns false for auth errors (401, 403)', () => {
      const err401 = Object.assign(new Error('Unauthorized'), { status: 401 });
      const err403 = Object.assign(new Error('Forbidden'), { status: 403 });

      expect(safeRetry(0, err401)).toBe(false);
      expect(safeRetry(0, err403)).toBe(false);
    });

    it('allows retry up to 2 times for non-auth errors', () => {
      const err500 = Object.assign(new Error('Server error'), { status: 500 });

      expect(safeRetry(0, err500)).toBe(true);
      expect(safeRetry(1, err500)).toBe(true);
      expect(safeRetry(2, err500)).toBe(false);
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
