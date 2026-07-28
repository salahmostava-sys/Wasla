import { describe, expect, it } from 'vitest';
import { shortName, toCellText } from './text';

describe('text utility', () => {
  describe('shortName', () => {
    it('returns first two words for long names', () => {
      expect(shortName('عبدالله محمد علي الأحمد')).toBe('عبدالله محمد');
    });

    it('returns original name if 2 words or fewer', () => {
      expect(shortName('علي حسن')).toBe('علي حسن');
    });
  });

  describe('toCellText', () => {
    it('converts null or undefined to empty string', () => {
      expect(toCellText(null)).toBe('');
      expect(toCellText(undefined)).toBe('');
    });

    it('returns string or stringified primitives', () => {
      expect(toCellText('hello')).toBe('hello');
      expect(toCellText(100)).toBe('100');
      expect(toCellText(true)).toBe('true');
    });

    it('serializes objects to JSON', () => {
      expect(toCellText({ a: 1 })).toBe('{"a":1}');
    });
  });
});
