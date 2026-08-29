/**
 * Qiwa contractual wage components + official WPS/Mudad field mapping.
 *
 * Business background (authoritative, per MHRSD Wage Protection documentation):
 *   BAS-MOL = Basic Salary
 *   HALI-MOL = Housing Allowance
 *   OEA-MOL = Other entitlements due during the period
 *   ALL-MOL = Total employee entitlements = BAS-MOL + HALI-MOL + OEA-MOL
 *   AMT-B32 = Actual amount paid/transferred to the employee
 *
 * Qiwa contractual components (stored per employee, may be NULL = unknown):
 *   qiwa_basic_salary          -> BAS-MOL
 *   qiwa_housing_allowance     -> HALI-MOL
 *   qiwa_transport_allowance   -> part of OEA-MOL
 *   qiwa_other_cash_allowances -> part of OEA-MOL
 *
 * NULL means "not entered" and MUST NOT be treated as zero. Zero is a valid,
 * explicit value. Missing required components fail export closed (see wpsExport).
 *
 * This module is pure/decimal-safe and does not touch payroll calculations.
 */

/** Money rounded to 2 decimals (decimal-safe half-up on cents). */
export const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

/** The four authoritative Qiwa contractual components (NULL = unknown). */
export interface QiwaComponents {
  basic: number | null;
  housing: number | null;
  transport: number | null;
  otherCash: number | null;
}

export const QIWA_COMPONENT_KEYS = ['basic', 'housing', 'transport', 'otherCash'] as const;

/** True only when every component has an explicit (non-null) value. */
export function hasAllQiwaComponents(c: QiwaComponents): boolean {
  return QIWA_COMPONENT_KEYS.every((k) => c[k] !== null && c[k] !== undefined);
}

/** The component key names that are still unknown (NULL). */
export function missingQiwaComponentKeys(c: QiwaComponents): Array<keyof QiwaComponents> {
  return QIWA_COMPONENT_KEYS.filter((k) => c[k] === null || c[k] === undefined);
}

/**
 * Sum of the four contractual components. Requires all four to be present;
 * returns null when any component is unknown (cannot fabricate a total).
 */
export function qiwaComponentsTotal(c: QiwaComponents): number | null {
  if (!hasAllQiwaComponents(c)) return null;
  return round2((c.basic ?? 0) + (c.housing ?? 0) + (c.transport ?? 0) + (c.otherCash ?? 0));
}

export type QiwaConsistency =
  | { status: 'ok' }
  | { status: 'incomplete'; missing: Array<keyof QiwaComponents> }
  | { status: 'no-total' }
  | { status: 'mismatch'; componentsTotal: number; storedTotal: number };

/**
 * Validate the stored contract total against the sum of components.
 * - Only meaningful when all four components are present.
 * - Only compared when a stored total is provided.
 * Decimal-safe (2dp) comparison.
 */
export function validateQiwaContractConsistency(
  c: QiwaComponents,
  storedTotal: number | null | undefined,
): QiwaConsistency {
  const missing = missingQiwaComponentKeys(c);
  if (missing.length > 0) return { status: 'incomplete', missing };
  if (storedTotal === null || storedTotal === undefined) return { status: 'no-total' };
  const componentsTotal = qiwaComponentsTotal(c) ?? 0;
  const stored = round2(storedTotal);
  if (Math.abs(componentsTotal - stored) > 0.005) {
    return { status: 'mismatch', componentsTotal, storedTotal: stored };
  }
  return { status: 'ok' };
}
