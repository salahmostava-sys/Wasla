import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearStaleChunkReloadGuard,
  isLikelyStaleChunkError,
  isLikelyStaleChunkReason,
  reloadOnceForStaleChunk,
} from './chunkLoadRecovery';

describe('chunkLoadRecovery utility', () => {
  describe('isLikelyStaleChunkError', () => {
    it('detects common dynamic import failure messages', () => {
      expect(isLikelyStaleChunkError('Failed to fetch dynamically imported module: /assets/index.js')).toBe(true);
      expect(isLikelyStaleChunkError('ChunkLoadError: Loading chunk 5 failed')).toBe(true);
      expect(isLikelyStaleChunkError('Importing a module script failed')).toBe(true);
      expect(isLikelyStaleChunkError('Error loading dynamically imported module')).toBe(true);
      expect(isLikelyStaleChunkError('Failed to load module script: Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html"')).toBe(true);
    });

    it('returns false for unrelated errors', () => {
      expect(isLikelyStaleChunkError('NetworkError: Connection refused')).toBe(false);
      expect(isLikelyStaleChunkError('TypeError: Cannot read property of undefined')).toBe(false);
    });
  });

  describe('isLikelyStaleChunkReason', () => {
    it('handles Error instances, objects with message, strings, and null', () => {
      expect(isLikelyStaleChunkReason(new Error('Failed to fetch dynamically imported module'))).toBe(true);
      expect(isLikelyStaleChunkReason({ message: 'ChunkLoadError' })).toBe(true);
      expect(isLikelyStaleChunkReason('Loading chunk 1 failed')).toBe(true);
      expect(isLikelyStaleChunkReason(null)).toBe(false);
      expect(isLikelyStaleChunkReason(12345)).toBe(false);
    });
  });

  describe('reloadOnceForStaleChunk and clearStaleChunkReloadGuard', () => {
    const originalLocation = globalThis.location;

    beforeEach(() => {
      sessionStorage.clear();
      // Mock location.reload
      Object.defineProperty(globalThis, 'location', {
        configurable: true,
        value: { reload: vi.fn() },
      });
    });

    afterEach(() => {
      Object.defineProperty(globalThis, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('reloads page on first trigger and sets guard in sessionStorage', () => {
      const reloaded = reloadOnceForStaleChunk();
      expect(reloaded).toBe(true);
      expect(globalThis.location.reload).toHaveBeenCalledTimes(1);

      // Second trigger within 8s should not reload
      const secondCall = reloadOnceForStaleChunk();
      expect(secondCall).toBe(false);
      expect(globalThis.location.reload).toHaveBeenCalledTimes(1);
    });

    it('clears reload guard when clearStaleChunkReloadGuard is called', () => {
      reloadOnceForStaleChunk();
      clearStaleChunkReloadGuard();

      const callAfterClear = reloadOnceForStaleChunk();
      expect(callAfterClear).toBe(true);
    });
  });
});
