import { describe, expect, it, vi } from 'vitest';
import { fetchAllPages } from './supabaseUtils';

describe('supabaseUtils fetchAllPages', () => {
  it('aggregates all pages until returned row count is less than PAGE_SIZE (1000)', async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => ({ id: `row-${i}` }));
    const page2 = Array.from({ length: 250 }, (_, i) => ({ id: `row-${1000 + i}` }));

    const fetchPage = vi.fn().mockImplementation((offset: number) => {
      if (offset === 0) return Promise.resolve({ data: page1, error: null });
      if (offset === 1000) return Promise.resolve({ data: page2, error: null });
      return Promise.resolve({ data: [], error: null });
    });

    const results = await fetchAllPages(fetchPage);

    expect(results).toHaveLength(1250);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage).toHaveBeenNthCalledWith(1, 0, 1000);
    expect(fetchPage).toHaveBeenNthCalledWith(2, 1000, 1000);
  });

  it('throws error when fetchPage returns a Supabase error', async () => {
    const dbError = new Error('Database connection failed');
    const fetchPage = vi.fn().mockResolvedValue({ data: null, error: dbError });

    await expect(fetchAllPages(fetchPage)).rejects.toThrow('Database connection failed');
  });
});
