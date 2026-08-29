import { describe, expect, it, vi } from 'vitest';
import { fetchAllPages } from './supabaseUtils';

describe('supabaseUtils fetchAllPages', () => {
  it('returns an empty list when the first page is empty', async () => {
    const fetchPage = vi.fn().mockResolvedValue({ data: [], error: null });

    await expect(fetchAllPages(fetchPage)).resolves.toEqual([]);
    expect(fetchPage).toHaveBeenCalledOnce();
  });

  it.each([1002, 2001])('loads all %i rows in deterministic pages', async (rowCount) => {
    const sourceRows = Array.from({ length: rowCount }, (_, index) => ({ id: index + 1 }));
    const fetchPage = vi.fn((offset: number, limit: number) => Promise.resolve({
      data: sourceRows.slice(offset, offset + limit),
      error: null,
    }));

    const rows = await fetchAllPages(fetchPage, {
      order: { column: 'id', ascending: true },
    });

    expect(rows).toEqual(sourceRows);
    expect(fetchPage).toHaveBeenCalledTimes(Math.ceil(rowCount / 1000));
    expect(fetchPage).toHaveBeenNthCalledWith(
      1,
      0,
      1000,
      { column: 'id', ascending: true },
    );
  });

  it('supports a configurable page size', async () => {
    const sourceRows = Array.from({ length: 5 }, (_, index) => ({ id: index + 1 }));
    const fetchPage = vi.fn((offset: number, limit: number) => Promise.resolve({
      data: sourceRows.slice(offset, offset + limit),
      error: null,
    }));

    await expect(fetchAllPages(fetchPage, { pageSize: 2 })).resolves.toEqual(sourceRows);
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it('propagates a failure from the second page', async () => {
    const secondPageError = new Error('second page failed');
    const fetchPage = vi.fn()
      .mockResolvedValueOnce({ data: [{ id: 1 }, { id: 2 }], error: null })
      .mockResolvedValueOnce({ data: null, error: secondPageError });

    await expect(fetchAllPages(fetchPage, { pageSize: 2 })).rejects.toBe(secondPageError);
  });

  it('stops with an explicit error when maxPages is exhausted', async () => {
    const fetchPage = vi.fn().mockResolvedValue({
      data: [{ id: 1 }, { id: 2 }],
      error: null,
    });

    await expect(fetchAllPages(fetchPage, { pageSize: 2, maxPages: 2 }))
      .rejects.toThrow('Pagination exceeded maxPages (2)');
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });
});
