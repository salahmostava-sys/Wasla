import { describe, expect, it } from 'vitest';
import {
  isCustomColumnAddition,
  isCustomColumnDeduction,
} from './customColumns';

describe('custom payroll column business classification', () => {
  it('classifies explicit metadata without consulting presentation tones', () => {
    expect(isCustomColumnAddition('bonus')).toBe(true);
    expect(isCustomColumnAddition('deduction')).toBe(false);
    expect(isCustomColumnDeduction('deduction')).toBe(true);
    expect(isCustomColumnDeduction(undefined)).toBe(true);
  });
});
