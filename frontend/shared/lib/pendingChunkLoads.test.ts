import { describe, expect, it, vi } from 'vitest';
import { getPendingChunkLoadCount, subscribePendingChunkLoads, trackChunkLoad } from './pendingChunkLoads';

describe('pendingChunkLoads', () => {
  it('counts a load until it settles, whether it resolves or fails', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribePendingChunkLoads(listener);
    let resolveLoad: (value: string) => void = () => {};
    let rejectLoad: (error: Error) => void = () => {};

    const resolving = trackChunkLoad(new Promise<string>((resolve) => { resolveLoad = resolve; }));
    const failing = trackChunkLoad(new Promise<string>((_, reject) => { rejectLoad = reject; }));
    await Promise.resolve();
    expect(getPendingChunkLoadCount()).toBe(2);

    resolveLoad('page');
    await expect(resolving).resolves.toBe('page');
    rejectLoad(new Error('chunk 404'));
    await expect(failing).rejects.toThrow('chunk 404');

    expect(getPendingChunkLoadCount()).toBe(0);
    expect(listener).toHaveBeenCalledTimes(4);
    unsubscribe();
  });

  it('never goes negative for a load that has already settled', async () => {
    await trackChunkLoad(Promise.resolve('cached'));
    await Promise.resolve();
    expect(getPendingChunkLoadCount()).toBe(0);
  });
});
