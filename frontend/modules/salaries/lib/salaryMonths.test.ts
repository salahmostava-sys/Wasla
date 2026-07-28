import { describe, expect, it } from 'vitest';
import { generateMonths, getMonths, months } from './salaryMonths';

describe('salaryMonths utility', () => {
  it('generates array of 6 months', () => {
    const list = generateMonths();
    expect(list).toHaveLength(6);
    expect(list[0]).toHaveProperty('v');
    expect(list[0]).toHaveProperty('l');
    expect(list[0].v).toMatch(/^\d{4}-\d{2}$/);
  });

  it('getMonths caches results for current calendar month', () => {
    const m1 = getMonths();
    const m2 = getMonths();
    expect(m1).toBe(m2);
  });

  it('months Proxy mirrors getMonths array operations seamlessly', () => {
    expect(months.length).toBe(6);
    expect(months[0].v).toBe(getMonths()[0].v);
    expect(months.map((m) => m.v)).toEqual(getMonths().map((m) => m.v));
  });
});
