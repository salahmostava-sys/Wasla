import { describe, expect, it } from 'vitest';

import { quickAdvanceFieldErrors, quickAdvanceValidationError } from './advanceForms';

const valid = { amount: '500', disbursement_date: '2026-10-21', first_deduction_month: '2026-11', note: '' };

describe('quickAdvanceFieldErrors', () => {
  it('reports nothing for a complete form', () => {
    expect(quickAdvanceFieldErrors(valid)).toEqual({});
  });

  it('names every missing field, not just the first', () => {
    expect(quickAdvanceFieldErrors({ ...valid, amount: '', disbursement_date: '', first_deduction_month: '' })).toEqual({
      amount: 'required', disbursement_date: 'required', first_deduction_month: 'required',
    });
  });

  it('separates an invalid amount from a missing one', () => {
    expect(quickAdvanceFieldErrors({ ...valid, amount: '-5' })).toEqual({ amount: 'invalid' });
  });

  it('agrees with the single-message validator on whether the form is valid', () => {
    for (const form of [valid, { ...valid, amount: '' }, { ...valid, amount: '-5' }, { ...valid, first_deduction_month: '' }]) {
      expect(Object.keys(quickAdvanceFieldErrors(form)).length === 0).toBe(quickAdvanceValidationError(form) === null);
    }
  });
});
