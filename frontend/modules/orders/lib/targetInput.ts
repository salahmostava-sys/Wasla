import { normalizeArabicDigits } from '@shared/lib/formatters';

export type ParsedTarget = { ok: true; value: number | null } | { ok: false };

/**
 * Parses a typed order target. Arabic-Indic digits and thousands separators are
 * accepted ("١٢٠٠", "1,200"); anything else that is not a whole number is
 * rejected instead of being saved as 0 or silently cleared.
 * An empty field is `emptyValue` (0 for the app target, null for the employee one).
 */
export function parseTargetInput(raw: string, emptyValue: number | null): ParsedTarget {
  const cleaned = normalizeArabicDigits(raw).replaceAll(/[,،٬\s]/g, '');
  if (cleaned === '') return { ok: true, value: emptyValue };
  if (!/^\d+$/.test(cleaned)) return { ok: false };
  return { ok: true, value: Number.parseInt(cleaned, 10) };
}
