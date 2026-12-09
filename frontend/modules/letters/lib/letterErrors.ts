/**
 * i18n key for an error raised by the letters triggers / RLS, or null when the error
 * is something else (network, unexpected) and its own message should be shown.
 */
export function letterErrorKey(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const { message, code } = error as { message?: unknown; code?: unknown };
  const text = typeof message === 'string' ? message : '';
  if (text.includes('letter_locked')) return 'letterErrorLocked';
  if (text.includes('letter_year_mismatch')) return 'letterErrorYearMismatch';
  if (text.includes('letter_not_deleted')) return 'letterErrorDeleteDenied';
  if (code === '42501' || text.includes('row-level security')) return 'letterErrorDenied';
  return null;
}
