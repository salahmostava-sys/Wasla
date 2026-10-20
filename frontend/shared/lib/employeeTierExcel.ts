import { todayISO, toLocalISODate } from './formatters';

/** أعمدة استيراد/تصدير الاتصالات (employee_tiers) مع إبقاء المعرّفات الداخلية كما هي. */
export const EMPLOYEE_TIER_IO_COLUMNS = [
  { key: 'sim_number', labelAr: 'رقم الشريحة', labelEn: 'SIM Number' },
  { key: 'employee_name', labelAr: 'المندوب', labelEn: 'Rider' },
  { key: 'package_type', labelAr: 'نوع الباقة', labelEn: 'Package Type' },
  { key: 'delivery_status', labelAr: 'الحالة', labelEn: 'Status' },
  { key: 'platforms', labelAr: 'المنصات', labelEn: 'Platforms' },
  { key: 'notes', labelAr: 'الملاحظات', labelEn: 'Notes' },
] as const;

export const EMPLOYEE_TIER_TEMPLATE_HEADERS = EMPLOYEE_TIER_IO_COLUMNS.map((column) => column.labelAr);
export const EMPLOYEE_TIER_TEMPLATE_HEADERS_EN = EMPLOYEE_TIER_IO_COLUMNS.map((column) => column.labelEn);

type TierImportColumnKey = typeof EMPLOYEE_TIER_IO_COLUMNS[number]['key'] | 'renewal_date';
export type TierImportColumns = Partial<Record<TierImportColumnKey, number>>;

const HEADER_ALIASES: Readonly<Record<TierImportColumnKey, readonly string[]>> = {
  sim_number: ['رقم الشريحة', 'SIM Number'],
  employee_name: ['المندوب', 'اسم المندوب', 'Rider'],
  package_type: ['نوع الباقة', 'Package Type'],
  delivery_status: ['الحالة', 'حالة التسليم', 'Status', 'Delivery Status'],
  platforms: ['المنصات', 'Platforms'],
  notes: ['الملاحظات', 'Notes'],
  renewal_date: ['تاريخ التجديد', 'Renewal Date'],
};

const normalizeHeader = (value: unknown) => toSafeText(value).trim().toLocaleLowerCase('en-US');

/**
 * Resolves both the new user-facing template and the previous Arabic template.
 * Returning null keeps validation all-or-nothing before any row is written.
 */
export function resolveTierImportColumns(headers: readonly unknown[]): TierImportColumns | null {
  const aliases = new Map<string, TierImportColumnKey>();
  Object.entries(HEADER_ALIASES).forEach(([key, values]) => {
    values.forEach((value) => aliases.set(normalizeHeader(value), key as TierImportColumnKey));
  });

  const resolved: TierImportColumns = {};
  for (let index = 0; index < headers.length; index++) {
    const normalized = normalizeHeader(headers[index]);
    if (!normalized) continue;
    const key = aliases.get(normalized);
    if (!key || resolved[key] !== undefined) return null;
    resolved[key] = index;
  }

  const required: TierImportColumnKey[] = [
    'sim_number',
    'employee_name',
    'package_type',
    'delivery_status',
    'platforms',
  ];
  if (!required.every((key) => resolved[key] !== undefined)) return null;
  if (resolved.notes === undefined && resolved.renewal_date === undefined) return null;
  return resolved;
}

const STATUS_DELIVERED = 'delivered';
const STATUS_NOT_DELIVERED = 'not_delivered';
const DELIVERED_VALUES = new Set(['delivered', 'yes', 'نعم', '1', 'true', 'مسلّمة', 'مسلمة']);
const NOT_DELIVERED_VALUES = new Set([
  'not_delivered',
  'not delivered',
  'no',
  'لا',
  '0',
  'false',
  'غير مسلم',
  'غير مسلمة',
  'غير مسلّمة',
]);

function toSafeText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
}

/** تحويل تاريخ من Excel (رقم تسلسلي) أو نص إلى yyyy-MM-dd */
export function parseTierRenewalDate(value: unknown): string {
  if (value === undefined || value === null || value === '') {
    return todayISO();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const utcMs = (value - 25569) * 86400 * 1000;
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const s = toSafeText(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parsed = Date.parse(s);
  // Date.parse reads non-ISO strings (e.g. 10/15/2026) as LOCAL midnight, so
  // format the local calendar date rather than the UTC one.
  if (!Number.isNaN(parsed)) return toLocalISODate(new Date(parsed));
  return todayISO();
}

function normalizeDeliveryStatus(value: unknown): string {
  return toSafeText(value).trim().toLocaleLowerCase('en-US');
}

export function isTierDeliveryStatusSupported(value: unknown): boolean {
  const status = normalizeDeliveryStatus(value);
  return !status || DELIVERED_VALUES.has(status) || NOT_DELIVERED_VALUES.has(status);
}

export function parseTierDeliveryStatus(value: unknown): typeof STATUS_DELIVERED | typeof STATUS_NOT_DELIVERED {
  const status = normalizeDeliveryStatus(value);
  return NOT_DELIVERED_VALUES.has(status) ? STATUS_NOT_DELIVERED : STATUS_DELIVERED;
}

export function splitTierPlatformNames(raw: unknown): string[] {
  return toSafeText(raw)
    .split(/[,،;؛]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export type TierExcelEmployee = { id: string; name: string };
export type TierExcelApp = { id: string; name: string };

export function findEmployeeIdByName(employees: TierExcelEmployee[], name: string): string | null {
  const n = name.trim();
  if (!n) return null;
  const exact = employees.find((e) => e.name.trim() === n);
  if (exact) return exact.id;
  const partial = employees.find(
    (e) => e.name.trim().includes(n) || n.includes(e.name.trim())
  );
  return partial?.id ?? null;
}

export function mapPlatformNamesToIds(
  names: string[],
  apps: TierExcelApp[]
): string[] {
  const ids: string[] = [];
  const lowerMap = new Map(apps.map((a) => [a.name.trim().toLowerCase(), a.id]));
  for (const raw of names) {
    const key = raw.trim().toLowerCase();
    const id = lowerMap.get(key);
    if (id) ids.push(id);
  }
  return ids;
}

export function isTierMatrixRowEmpty(values: unknown[]): boolean {
  return values.every((v) => v === '' || v === undefined || v === null);
}
