import { describe, expect, it } from 'vitest';
import {
  cycleSortState,
  sortArrowGlyph,
  sortArrowOrNeutral,
  sortTableRows,
} from './sortTableIndicators';

describe('sortTableIndicators utility', () => {
  describe('sortArrowGlyph', () => {
    it('returns empty string if activeSortKey does not match columnKey', () => {
      expect(sortArrowGlyph('name', 'age', 'asc')).toBe('');
    });

    it('returns ↑ for asc and ↓ for desc when column is active', () => {
      expect(sortArrowGlyph('name', 'name', 'asc')).toBe('↑');
      expect(sortArrowGlyph('name', 'name', 'desc')).toBe('↓');
    });
  });

  describe('cycleSortState', () => {
    it('starts with asc when clicking a new column', () => {
      expect(cycleSortState('name', 'asc', 'age')).toEqual({
        sortField: 'age',
        sortDir: 'asc',
      });
    });

    it('cycles from asc -> desc -> null -> asc for the same column', () => {
      expect(cycleSortState('age', 'asc', 'age')).toEqual({
        sortField: 'age',
        sortDir: 'desc',
      });

      expect(cycleSortState('age', 'desc', 'age')).toEqual({
        sortField: null,
        sortDir: null,
      });

      expect(cycleSortState(null, null, 'age')).toEqual({
        sortField: 'age',
        sortDir: 'asc',
      });
    });
  });

  describe('sortArrowOrNeutral', () => {
    it('returns neutral string when column is not active sort key', () => {
      expect(sortArrowOrNeutral('name', 'age', 'asc', '↕')).toBe('↕');
    });

    it('returns arrow when column is active sort key', () => {
      expect(sortArrowOrNeutral('age', 'age', 'asc', '↕')).toBe('↑');
      expect(sortArrowOrNeutral('age', 'age', 'desc', '↕')).toBe('↓');
    });
  });

  describe('sortTableRows', () => {
    it('sorts values while keeping missing values last', () => {
      const rows = [{ value: 10 }, { value: null }, { value: 2 }];
      expect(sortTableRows(rows, 'asc', (row) => row.value).map((row) => row.value)).toEqual([2, 10, null]);
    });

    it('keeps the source order when values are equal', () => {
      const rows = [{ id: 'a', value: 'same' }, { id: 'b', value: 'same' }];
      expect(sortTableRows(rows, 'desc', (row) => row.value).map((row) => row.id)).toEqual(['a', 'b']);
    });
  });
});
