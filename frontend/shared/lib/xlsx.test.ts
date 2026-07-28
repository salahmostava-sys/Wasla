import { describe, expect, it } from 'vitest';
import { loadXlsx } from './xlsx';

describe('loadXlsx utility', () => {
  it('dynamically loads xlsx module and caches the promise', async () => {
    const p1 = loadXlsx();
    const p2 = loadXlsx();
    expect(p1).toBe(p2);

    const xlsx = await p1;
    expect(xlsx).toBeDefined();
    expect(xlsx.utils).toBeDefined();
  });
});
