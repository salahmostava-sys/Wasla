const LETTER_ERROR_MAP: ReadonlyArray<readonly [string, string]> = [
  ['letter_locked', 'letterErrorLocked'],
  ['letter_year_mismatch', 'letterErrorYearMismatch'],
  ['letter_not_deleted', 'letterErrorDeleteDenied'],
  ['letter_not_restored', 'letterErrorRestoreDenied'],
  ['letter_stamp_approve_denied', 'letterErrorStampApproveDenied'],
  ['letter_stamp_wrong_approver', 'letterErrorStampWrongApprover'],
  ['letter_approver_invalid', 'letterErrorApproverInvalid'],
  ['letter_rejection_reason_required', 'letterErrorRejectionReasonRequired'],
  ['letter_stamp_not_pending', 'letterErrorStampNotPending'],
  ['letter_stamp_already_approved', 'letterErrorStampAlreadyApproved'],
  ['letter_cancelled', 'letterErrorCancelled'],
];

/**
 * i18n key for an error raised by the letters triggers / RLS, or null when the error
 * is something else (network, unexpected) and its own message should be shown.
 */
export function letterErrorKey(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const { message, code } = error as { message?: unknown; code?: unknown };
  const text = typeof message === 'string' ? message : '';
  for (const [token, key] of LETTER_ERROR_MAP) {
    if (text.includes(token)) return key;
  }
  if (code === '42501' || text.includes('row-level security')) return 'letterErrorDenied';
  return null;
}
