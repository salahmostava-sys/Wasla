/**
 * Contact links for a rider's phone number. Numbers are stored as typed (local Saudi
 * `05…`, bare `5…`, or international with `+`/`00`), so they are normalised here.
 * Anything too short to be a real number yields `null` and the action is hidden.
 */

const MIN_DIGITS = 8;
const SAUDI_CODE = '966';

const digitsOf = (phone: string) => phone.replace(/\D/g, '');

/** International digits (no `+`), or null when the number is unusable. */
function toInternationalDigits(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = digitsOf(phone);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length < MIN_DIGITS) return null;
  if (/^05\d{8}$/.test(digits)) return SAUDI_CODE + digits.slice(1);
  if (/^5\d{8}$/.test(digits)) return SAUDI_CODE + digits;
  return digits;
}

export function toWhatsAppUrl(phone: string | null | undefined): string | null {
  const digits = toInternationalDigits(phone);
  return digits ? `https://wa.me/${digits}` : null;
}

export function toTelUrl(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = digitsOf(phone);
  if (digits.length < MIN_DIGITS) return null;
  return `tel:${phone.trim().startsWith('+') ? '+' : ''}${digits}`;
}
