import { describe, expect, it } from 'vitest';
import { checkboxTriState } from './checkboxTriState';

describe('checkboxTriState utility', () => {
  it('returns true when allSelected is true', () => {
    expect(checkboxTriState(true, false)).toBe(true);
    expect(checkboxTriState(true, true)).toBe(true);
  });

  it('returns "indeterminate" when someSelected is true and allSelected is false', () => {
    expect(checkboxTriState(false, true)).toBe('indeterminate');
  });

  it('returns false when neither allSelected nor someSelected is true', () => {
    expect(checkboxTriState(false, false)).toBe(false);
  });
});
