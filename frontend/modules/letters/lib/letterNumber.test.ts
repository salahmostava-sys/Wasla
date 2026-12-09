import { describe, expect, it } from 'vitest';
import { formatLetterNumber, parseLetterNumber } from './letterNumber';

describe('formatLetterNumber', () => {
  it('pads the yearly sequence to four digits', () => {
    expect(formatLetterNumber(2026, 7)).toBe('2026/0007');
  });

  it('does not truncate sequences longer than four digits', () => {
    expect(formatLetterNumber(2026, 12345)).toBe('2026/12345');
  });
});

describe('parseLetterNumber', () => {
  it('round-trips a formatted number', () => {
    expect(parseLetterNumber(formatLetterNumber(2026, 7))).toEqual({ year: 2026, seq: 7 });
  });

  it('returns null for anything that is not YEAR/SEQ', () => {
    expect(parseLetterNumber('x')).toBeNull();
    expect(parseLetterNumber('2026-0007')).toBeNull();
  });
});
