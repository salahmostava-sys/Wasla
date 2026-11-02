import { SAUDI_BANK_NAMES } from '@shared/lib/saudiBank';

/** Arabic bank names by IBAN bank code, from the shared catalog in `saudiBank.ts`. */
export const SAUDI_BANKS: Record<string, string> = Object.fromEntries(
  Object.entries(SAUDI_BANK_NAMES).map(([code, name]) => [code, name.ar]),
);

/* ui-audit-ignore-file raw-palette -- categorical bank identity (one hue per bank), not decoration */
export const SAUDI_BANK_COLORS: Record<string, string> = {
  '05': 'text-amber-700',
  '10': 'text-emerald-600',
  '15': 'text-yellow-700',
  '20': 'text-red-600',
  '30': 'text-sky-600',
  '40': 'text-emerald-600',
  '45': 'text-orange-600',
  '50': 'text-orange-600',
  '55': 'text-blue-500',
  '60': 'text-teal-600',
  '65': 'text-yellow-600',
  '71': 'text-red-600',
  '75': 'text-indigo-500',
  '76': 'text-blue-600',
  '80': 'text-blue-800',
  '90': 'text-red-500',
  '95': 'text-blue-600',
};

/**
 * Extracts the bank name from a Saudi IBAN.
 * @param iban - The IBAN string to check.
 * @returns The name of the bank in Arabic, or null if invalid or unknown.
 */
export function getSaudiBankName(iban: string | null | undefined): string | null {
  const bankCode = saudiBankCodeOf(iban);
  return bankCode ? SAUDI_BANKS[bankCode] ?? null : null;
}

/**
 * The 2-digit bank code of a Saudi IBAN. Also accepts the 22 digits typed without the
 * leading "SA", in case an account was typed that way.
 */
function saudiBankCodeOf(iban: string | null | undefined): string | null {
  if (!iban) return null;
  let cleanIban = iban.replace(/[\s-]+/gu, '').toUpperCase();
  if (/^\d{22}$/u.test(cleanIban)) cleanIban = `SA${cleanIban}`;
  if (!cleanIban.startsWith('SA') || cleanIban.length < 6) return null;
  return cleanIban.substring(4, 6);
}

/**
 * Extracts the bank color from a Saudi IBAN.
 * @param iban - The IBAN string to check.
 * @returns The Tailwind text color class for the bank, or a default color if unknown.
 */
export function getSaudiBankColor(iban: string | null | undefined): string {
  const DEFAULT_BANK_COLOR = 'text-muted-foreground';
  const bankCode = saudiBankCodeOf(iban);
  return (bankCode && SAUDI_BANK_COLORS[bankCode]) || DEFAULT_BANK_COLOR;
}

/**
 * Validates an IBAN using the standard MOD-97 algorithm.
 * @param iban - The IBAN string to check.
 * @returns true if valid, false otherwise.
 */
export function isValidIBAN(iban: string | null | undefined): boolean {
  if (!iban) return false;
  const cleanIban = iban.replace(/\s+/g, '').toUpperCase();
  
  // Saudi IBAN is exactly 24 chars. We can generalize if needed, but for now focus on SA.
  // Actually, standard IBAN validation handles any country if length is correct.
  // Let's just check if it matches basic alphanumeric format.
  if (!/^[A-Z]{2}\d{2}[A-Z\d]{4,30}$/.test(cleanIban)) return false;
  
  // For SA specifically, it must be 24 chars
  if (cleanIban.startsWith('SA') && cleanIban.length !== 24) return false;

  // Move first 4 characters to the end
  const rearranged = cleanIban.substring(4) + cleanIban.substring(0, 4);
  
  // Convert letters to numbers (A=10, B=11, ... Z=35)
  const numericString = rearranged.replace(/[A-Z]/g, (match) => {
    return ((match.codePointAt(0) ?? 0) - 55).toString();
  });
  
  try {
    return BigInt(numericString) % 97n === 1n;
  } catch {
    return false;
  }
}

/**
 * Formats an IBAN with spaces every 4 characters.
 * @param iban - The raw IBAN string.
 * @returns Formatted IBAN string.
 */
export function formatIBAN(iban: string | null | undefined): string {
  if (!iban) return '';
  const cleanIban = iban.replace(/\s+/g, '').toUpperCase();
  const match = cleanIban.match(/.{1,4}/g);
  return match ? match.join(' ') : cleanIban;
}
