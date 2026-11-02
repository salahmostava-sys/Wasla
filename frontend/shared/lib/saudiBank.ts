/**
 * Saudi IBAN helpers for WPS / Mudad wage files.
 *
 * A Saudi IBAN is exactly 24 chars: "SA" + 2 check digits + 2-digit bank code
 * + 18-digit account number. The 2-digit bank code is what WPS/SARIE files key
 * on, and it is derived mechanically from the IBAN (reliable). The bank *name*
 * map below is best-effort for display only — the exported file uses the code.
 */

const IBAN_CLEANUP = /[\s-]/gu;

export function normalizeIban(iban: string | null | undefined): string {
  return (iban ?? '').replace(IBAN_CLEANUP, '').toUpperCase();
}

export function isValidSaudiIban(iban: string | null | undefined): boolean {
  return /^SA\d{22}$/u.test(normalizeIban(iban));
}

/** The 2-digit bank code embedded in a Saudi IBAN, or null if the IBAN is invalid. */
export function deriveSaudiBankCode(iban: string | null | undefined): string | null {
  const clean = normalizeIban(iban);
  if (!isValidSaudiIban(clean)) return null;
  return clean.slice(4, 6);
}

// Bank code -> name. The one catalog for the app: the employees table, the company
// settings and the WPS export all read it. Codes checked against SAMA's published
// list (cross-checked with two independent lookups, 2026-10): 05 is Alinma and 15 is
// AlBilad, which an earlier copy of this table had swapped with each other and with
// Urpay. 40 (Samba) and 50 (Alawwal) are retired but still appear on old IBANs.
export const SAUDI_BANK_NAMES: Record<string, { ar: string; en: string }> = {
  '05': { ar: 'مصرف الإنماء', en: 'Alinma Bank' },
  '10': { ar: 'البنك الأهلي السعودي', en: 'Saudi National Bank' },
  '15': { ar: 'بنك البلاد', en: 'Bank AlBilad' },
  '20': { ar: 'بنك الرياض', en: 'Riyad Bank' },
  '30': { ar: 'البنك العربي الوطني', en: 'Arab National Bank' },
  '40': { ar: 'البنك الأهلي السعودي (سامبا سابقاً)', en: 'Saudi National Bank (formerly Samba)' },
  '45': { ar: 'البنك السعودي الأول', en: 'Saudi Awwal Bank (SAB)' },
  '50': { ar: 'البنك السعودي الأول (الأول سابقاً)', en: 'Saudi Awwal Bank (formerly Alawwal)' },
  '55': { ar: 'البنك السعودي الفرنسي', en: 'Banque Saudi Fransi' },
  '60': { ar: 'بنك الجزيرة', en: 'Bank AlJazira' },
  '65': { ar: 'البنك السعودي للاستثمار', en: 'The Saudi Investment Bank' },
  '71': { ar: 'بنك البحرين الوطني', en: 'National Bank of Bahrain' },
  '75': { ar: 'بنك الكويت الوطني', en: 'National Bank of Kuwait' },
  '76': { ar: 'بنك مسقط', en: 'Bank Muscat' },
  '78': { ar: 'بنك إس تي سي', en: 'STC Bank' },
  '80': { ar: 'مصرف الراجحي', en: 'Al Rajhi Bank' },
  '81': { ar: 'دويتشه بنك', en: 'Deutsche Bank' },
  '82': { ar: 'البنك الوطني الباكستاني', en: 'National Bank of Pakistan' },
  '84': { ar: 'بنك زراعات التركي', en: 'Ziraat Bank' },
  '85': { ar: 'بي إن بي باريبا', en: 'BNP Paribas' },
  '86': { ar: 'جي بي مورغان تشيس', en: 'JPMorgan Chase' },
  '90': { ar: 'بنك الخليج الدولي', en: 'Gulf International Bank' },
  '95': { ar: 'بنك الإمارات دبي الوطني', en: 'Emirates NBD' },
};

export function saudiBankName(code: string | null | undefined, lang: 'ar' | 'en' = 'ar'): string | null {
  if (!code) return null;
  return SAUDI_BANK_NAMES[code]?.[lang] ?? null;
}
