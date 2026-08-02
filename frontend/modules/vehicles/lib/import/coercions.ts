import { toCellText } from '@shared/lib/text';
import { ALL_STATUSES, type VehicleStatus } from '@modules/vehicles/types';

/** Truthy tokens accepted for boolean columns, in both Arabic and English. */
export const parseBool = (value: unknown): boolean => {
  if (typeof value === 'boolean') return value;
  const s = toCellText(value).trim().toLowerCase();
  return s === '1' || s === 'true' || s === 'yes' || s === 'نعم' || s === 'y';
};

/**
 * Vehicle type column. Only 'car'/'سيارة' selects a car; every other value —
 * including the motorcycle aliases (motorcycle, bike, موتوسيكل, دباب, دراجة,
 * موتور) and anything unrecognised — resolves to 'motorcycle'.
 */
export const parseVehicleType = (value: unknown): 'motorcycle' | 'car' => {
  const raw = toCellText(value).trim();
  const s = raw.toLowerCase();
  if (s === 'car' || s === 'سيارة') return 'car';
  return 'motorcycle';
};

const STATUS_ALIASES: Record<string, VehicleStatus> = {
  active: 'active', نشطة: 'active', نشط: 'active',
  maintenance: 'maintenance', صيانة: 'maintenance',
  breakdown: 'breakdown', خربان: 'breakdown',
  rental: 'rental', إيجار: 'rental',
  ended: 'ended', منتهي: 'ended',
  inactive: 'inactive', 'غير نشطة': 'inactive',
};

/** Vehicle status column. Anything unrecognised falls back to 'active'. */
export const parseVehicleStatus = (value: unknown): VehicleStatus => {
  const raw = toCellText(value).trim();
  const alias = STATUS_ALIASES[raw.toLowerCase()];
  if (alias) return alias;
  if (ALL_STATUSES.includes(raw as VehicleStatus)) return raw as VehicleStatus;
  return 'active';
};

/**
 * Reads the first non-empty value among several candidate keys, so a row can be
 * addressed by either its canonical key or one of its Arabic header labels.
 */
export const cell = (row: Record<string, unknown>, ...keys: string[]): unknown => {
  for (const key of keys) {
    const value = row[key];
    if (value !== undefined && value !== null && toCellText(value).trim() !== '') return value;
  }
  return undefined;
};
