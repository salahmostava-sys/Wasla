import type { LeaveTranslator } from '../types/leave.types';

/** Keep the Arabic fallback and optional interpolation identical for every leave verdict. */
export function leaveText(
  translate: LeaveTranslator | undefined,
  key: string,
  fallback: string,
  ...values: [] | [Record<string, string | number>]
): string {
  return translate?.(key, ...values) ?? fallback;
}
