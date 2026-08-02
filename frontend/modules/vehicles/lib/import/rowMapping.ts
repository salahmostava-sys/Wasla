import { toCellText } from '@shared/lib/text';
import type { VehicleStatus } from '@modules/vehicles/types';
import { cell, parseBool, parseVehicleStatus, parseVehicleType } from './coercions';

export interface MotorcycleImportPayload {
  plate_number: string;
  plate_number_en: string | null;
  type: 'motorcycle' | 'car';
  brand: string | null;
  model: string | null;
  year: number | null;
  status: VehicleStatus;
  has_fuel_chip: boolean;
  insurance_expiry: string | null;
  registration_expiry: string | null;
  authorization_expiry: string | null;
  chassis_number: string | null;
  serial_number: string | null;
  notes: string | null;
}

export type MotorcycleRowValidation = { isValid: boolean; plate: string | null };

/** A row is importable only if it carries a non-blank plate number. */
export const validateMotorcycleRow = (row: Record<string, unknown>): MotorcycleRowValidation => {
  const plate = cell(row, 'plate_number', 'رقم اللوحة ar', 'رقم اللوحة');
  if (!plate) return { isValid: false, plate: null };
  const normalized = toCellText(plate).trim();
  if (!normalized) return { isValid: false, plate: null };
  return { isValid: true, plate: normalized };
};

const toNullableText = (value: unknown, trim = false): string | null => {
  if (value === undefined || value === null) return null;
  const text = trim ? toCellText(value).trim() : toCellText(value);
  return text || null;
};

export const mapRowToVehiclePayload = (
  row: Record<string, unknown>,
  plate: string,
): MotorcycleImportPayload => {
  const rawYear = cell(row, 'year', 'سنة الصنع');
  const yearNum = rawYear === undefined ? Number.NaN : Number.parseInt(toCellText(rawYear), 10);

  return {
    plate_number: plate,
    plate_number_en: toNullableText(cell(row, 'plate_number_en', 'رقم اللوحة en', 'لوحة en'), true),
    type: parseVehicleType(cell(row, 'type', 'النوع')),
    brand: toNullableText(cell(row, 'brand', 'الماركة')),
    model: toNullableText(cell(row, 'model', 'الموديل')),
    year: Number.isFinite(yearNum) ? yearNum : null,
    status: parseVehicleStatus(cell(row, 'status', 'الحالة')),
    has_fuel_chip: parseBool(cell(row, 'has_fuel_chip', 'شريحة البنزين', 'fuel_chip')),
    insurance_expiry: toNullableText(cell(row, 'insurance_expiry', 'انتهاء التأمين')),
    registration_expiry: toNullableText(cell(row, 'registration_expiry', 'انتهاء التسجيل')),
    authorization_expiry: toNullableText(cell(row, 'authorization_expiry', 'انتهاء التفويض')),
    chassis_number: toNullableText(cell(row, 'chassis_number', 'رقم الهيكل'), true),
    serial_number: toNullableText(cell(row, 'serial_number', 'الرقم التسلسلي'), true),
    notes: toNullableText(cell(row, 'notes', 'ملاحظات')),
  };
};

/** Maps every valid row to a payload; rows without a usable plate are counted, not thrown. */
export function collectMotorcycleImportPayloads(rows: Record<string, unknown>[]): {
  payloads: MotorcycleImportPayload[];
  skippedRows: number;
} {
  let skippedRows = 0;
  const payloads: MotorcycleImportPayload[] = [];
  for (const row of rows) {
    const validation = validateMotorcycleRow(row);
    if (!validation.isValid || !validation.plate) {
      skippedRows++;
      continue;
    }
    payloads.push(mapRowToVehiclePayload(row, validation.plate));
  }
  return { payloads, skippedRows };
}
