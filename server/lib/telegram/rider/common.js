/** Helpers shared by the rider self-service modules: number and date formatting, the expiry line, the query-result unwrapper, and the current-vehicle read. */

import { telegramT } from '../core/i18n.js';

export function throwIfError(queryResponse) {
  if (queryResponse.error) throw new Error(queryResponse.error.message);
  return queryResponse.data;
}

/**
 * Translates a stored enum for display, or returns it unchanged.
 *
 * Passing an unknown value through is the point: a status the office added yesterday
 * should read as itself rather than as a blank or as the key, and the rider still sees
 * something true.
 */
export function translateStoredValue(locale, keys, storedValue) {
  const key = keys[storedValue];
  return key ? telegramT(locale, key) : String(storedValue ?? '');
}

export function addDays(isoDate, days) {
  const shiftedDate = new Date(`${isoDate}T12:00:00.000Z`);
  shiftedDate.setUTCDate(shiftedDate.getUTCDate() + days);
  return shiftedDate.toISOString().slice(0, 10);
}

export const formatNumber = (quantity, digits = 0) => Number(quantity ?? 0).toLocaleString('en-US', {
  minimumFractionDigits: digits,
  maximumFractionDigits: digits,
});

export const formatDate = (isoDate, locale) => (isoDate
  ? isoDate.split('-').reverse().join('-')
  : telegramT(locale, 'rider.value.not_recorded'));

export function daysUntil(isoDate, today) {
  return Math.round((Date.parse(`${isoDate}T00:00:00.000Z`) - Date.parse(`${today}T00:00:00.000Z`)) / 86_400_000);
}

/**
 * One document-expiry line.
 *
 * `labelKey` rather than a label, so the caller names the document and this function
 * renders it — that keeps the four shapes (unknown / expired / today / remaining) in one
 * place instead of duplicated per document. The 30-day amber threshold is a business
 * rule and is unchanged.
 */
export function expiryLine(labelKey, isoDate, today, locale) {
  const label = telegramT(locale, labelKey);
  if (!isoDate) return telegramT(locale, 'rider.expiry.unknown', { label });
  const remaining = daysUntil(isoDate, today);
  const date = formatDate(isoDate, locale);
  if (remaining < 0) {
    return telegramT(locale, 'rider.expiry.expired', {
      label, date, days: formatNumber(Math.abs(remaining)),
    });
  }
  if (remaining === 0) return telegramT(locale, 'rider.expiry.today', { label, date });
  return telegramT(locale, 'rider.expiry.remaining', {
    label, date, days: formatNumber(remaining), marker: remaining <= 30 ? '🟠' : '🟢',
  });
}

export async function readCurrentVehicle(adminClient, employeeId) {
  const assignmentResponse = await adminClient
    .from('vehicle_assignments')
    .select('vehicle_id, start_date, vehicles(id, plate_number, plate_number_en, type, brand, model, year, status, insurance_expiry, registration_expiry, authorization_expiry)')
    .eq('employee_id', employeeId)
    .is('returned_at', null)
    .is('end_date', null)
    .order('start_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return throwIfError(assignmentResponse) ?? null;
}

export const telegramRiderInternals = {
  expiryLine,
};
