import { describe, expect, it } from 'vitest';
import { FUEL_PAGE_MONTHS } from './fuelMonthOptions';

describe('fuelMonthOptions constants', () => {
  it('contains 12 month options with zero-padded values and Arabic labels', () => {
    expect(FUEL_PAGE_MONTHS).toHaveLength(12);
    expect(FUEL_PAGE_MONTHS[0]).toEqual({ v: '01', l: 'يناير' });
    expect(FUEL_PAGE_MONTHS[11]).toEqual({ v: '12', l: 'ديسمبر' });
  });
});
