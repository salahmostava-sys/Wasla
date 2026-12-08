import { describe, expect, it } from 'vitest';
import { formatLetterDates } from './letterDates';

describe('formatLetterDates', () => {
  it('gives the Gregorian date with the year', () => {
    expect(formatLetterDates('2026-12-08').gregorian).toContain('2026');
  });

  it('gives the Umm al-Qura Hijri date marked هـ', () => {
    const { hijri } = formatLetterDates('2026-12-08');
    expect(hijri).toMatch(/1448/);
    expect(hijri).toContain('هـ');
  });

  it('does not shift the day for a date-only ISO string', () => {
    expect(formatLetterDates('2026-01-01').gregorian).toMatch(/^0?1\D/);
  });

  it('returns empty strings for an invalid date', () => {
    expect(formatLetterDates('not-a-date')).toEqual({ gregorian: '', hijri: '' });
  });
});
