/**
 * Letter numbers are allocated by the database on insert (trigger
 * `private.assign_letter_number`) as `YEAR/SEQ`, the sequence restarting each
 * year and padded to four digits. These helpers only format and read them.
 */

/** Shown on the page in place of a number until the letter is first saved. */
export const LETTER_NUMBER_PENDING = '—';

export function formatLetterNumber(year: number, seq: number): string {
  return `${year}/${String(seq).padStart(4, '0')}`;
}

export function parseLetterNumber(value: string): { year: number; seq: number } | null {
  const match = /^(\d{4})\/(\d+)$/.exec(value.trim());
  if (!match) return null;
  return { year: Number(match[1]), seq: Number(match[2]) };
}
