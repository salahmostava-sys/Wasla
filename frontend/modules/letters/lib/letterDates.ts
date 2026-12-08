/**
 * Letter dates: Gregorian `dd/MM/yyyy م` and Umm al-Qura Hijri `dd/MM/yyyy هـ`,
 * both with Latin digits, as Saudi official letters usually print them.
 */

const hijriFormatter = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Parses `yyyy-MM-dd` as a UTC calendar date so no timezone shifts the day. */
function parseIsoDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `yyyy-MM-dd` → `dd/MM/yyyy`; empty string when not a valid ISO date. */
export function formatIsoDateNumeric(iso: string): string {
  const date = parseIsoDate(iso);
  if (!date) return '';
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${date.getUTCFullYear()}`;
}

export function formatLetterDates(iso: string): { gregorian: string; hijri: string } {
  const date = parseIsoDate(iso);
  if (!date) return { gregorian: '', hijri: '' };
  const parts = hijriFormatter.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    gregorian: `${formatIsoDateNumeric(iso)} م`,
    hijri: `${part('day')}/${part('month')}/${part('year')} هـ`,
  };
}
