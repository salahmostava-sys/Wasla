import { describe, expect, it } from 'vitest';
import { parseViolationNote } from './violationNote';

describe('parseViolationNote', () => {
  it('splits the note the app itself writes into plate, city and the free-text remainder', () => {
    expect(parseViolationNote('مخالفة مرورية - لوحة: 5504 أ د — مكان: جدة - ابريل')).toEqual({
      plateNumber: '5504 أ د',
      city: 'جدة',
      remainder: 'ابريل',
    });
  });

  it('keeps a multi-word plate intact rather than cutting it at the first space', () => {
    expect(parseViolationNote('مخالفة مرورية - لوحة: أ ب ج 1234 — مكان: مكة').plateNumber).toBe('أ ب ج 1234');
  });

  it('handles a note with no free-text tail', () => {
    expect(parseViolationNote('مخالفة مرورية - لوحة: ABC123 — مكان: جدة')).toEqual({
      plateNumber: 'ABC123',
      city: 'جدة',
      remainder: '',
    });
  });

  it('returns only what is present when the city was never filled in', () => {
    expect(parseViolationNote('مخالفة مرورية - لوحة: ABC123')).toEqual({
      plateNumber: 'ABC123',
      city: null,
      remainder: '',
    });
  });

  it('preserves an unrecognised note verbatim instead of dropping it', () => {
    // Hand-edited notes are common, and losing one would lose the only record of it.
    expect(parseViolationNote('تم السداد نقداً بواسطة المحاسب')).toEqual({
      plateNumber: null,
      city: null,
      remainder: 'تم السداد نقداً بواسطة المحاسب',
    });
  });

  it('keeps text appended after conversion to an advance', () => {
    const parsed = parseViolationNote('مخالفة مرورية - لوحة: ABC123 — مكان: جدة - حُوّلت إلى سلفة');
    expect(parsed.plateNumber).toBe('ABC123');
    expect(parsed.remainder).toBe('حُوّلت إلى سلفة');
  });

  it('treats a blank or missing note as empty rather than throwing', () => {
    expect(parseViolationNote(null)).toEqual({ plateNumber: null, city: null, remainder: '' });
    expect(parseViolationNote('   ')).toEqual({ plateNumber: null, city: null, remainder: '' });
  });
});
