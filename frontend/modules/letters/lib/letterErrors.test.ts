import { describe, expect, it } from 'vitest';
import { letterErrorKey } from './letterErrors';

describe('letterErrorKey', () => {
  it('maps the database guard codes to readable messages', () => {
    expect(letterErrorKey({ message: 'letter_locked', code: 'P0001' })).toBe('letterErrorLocked');
    expect(letterErrorKey(new Error('letter_year_mismatch'))).toBe('letterErrorYearMismatch');
    expect(letterErrorKey(new Error('letter_not_deleted'))).toBe('letterErrorDeleteDenied');
    expect(letterErrorKey(new Error('letter_not_restored'))).toBe('letterErrorRestoreDenied');
    expect(letterErrorKey(new Error('letter_stamp_approve_denied'))).toBe('letterErrorStampApproveDenied');
    expect(letterErrorKey(new Error('letter_stamp_wrong_approver'))).toBe('letterErrorStampWrongApprover');
    expect(letterErrorKey(new Error('letter_approver_invalid'))).toBe('letterErrorApproverInvalid');
    expect(letterErrorKey(new Error('letter_rejection_reason_required'))).toBe('letterErrorRejectionReasonRequired');
    expect(letterErrorKey({ message: 'new row violates row-level security policy', code: '42501' })).toBe('letterErrorDenied');
  });

  it('returns null for anything else, so the raw message is shown', () => {
    expect(letterErrorKey(new Error('Failed to fetch'))).toBeNull();
    expect(letterErrorKey(null)).toBeNull();
  });
});
