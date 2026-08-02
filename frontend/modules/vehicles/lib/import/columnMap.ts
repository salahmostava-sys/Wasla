import { toCellText } from '@shared/lib/text';
import { MOTORCYCLE_IO_COLUMNS } from '@shared/constants/excelSchemas';

export type MotorcycleColumnMap = { byKey: Record<string, number> };
export type MotorcycleColumnMapResult = MotorcycleColumnMap | { error: string };

/** Header keys are matched case-insensitively, BOM- and whitespace-normalised. */
export const normalizeHeaderKey = (header: string): string =>
  toCellText(header)
    .trim()
    .replaceAll('﻿', '')
    .replaceAll(/\s+/g, ' ')
    .toLowerCase();

export function findColIndex(normToIdx: Map<string, number>, ...candidates: string[]): number {
  for (const candidate of candidates) {
    const idx = normToIdx.get(normalizeHeaderKey(candidate));
    if (idx !== undefined) return idx;
  }
  return -1;
}

/** Extra header spellings accepted for columns whose label alone is ambiguous. */
const HEADER_ALIASES: Record<string, string[]> = {
  current_rider: ['المندوب الحالي', 'المندوب', 'current_rider', 'rider', 'المندوب الحالي للمركبة'],
  has_fuel_chip: ['شريحة البنزين', 'fuel chip', 'has fuel chip', 'has_fuel_chip'],
  type: ['نوع المركبة', 'vehicle type'],
};

/**
 * Flexible header matching — column order does not have to match the template.
 * Only the plate column is mandatory; a missing optional column maps to -1.
 */
export function buildMotorcycleImportColumnMap(headerRow: string[]): MotorcycleColumnMapResult {
  const normToIdx = new Map<string, number>();
  headerRow.forEach((raw, i) => {
    const n = normalizeHeaderKey(raw);
    if (n && !normToIdx.has(n)) normToIdx.set(n, i);
  });

  const plateIdx = findColIndex(normToIdx, 'رقم اللوحة ar', 'رقم اللوحة', 'plate_number');
  if (plateIdx < 0) {
    return { error: 'الصف الأول يجب أن يضم عمود رقم اللوحة (مثل «رقم اللوحة ar» أو «رقم اللوحة»).' };
  }

  const byKey: Record<string, number> = {};
  for (const col of MOTORCYCLE_IO_COLUMNS) {
    if (col.key === 'plate_number') {
      byKey[col.key] = plateIdx;
      continue;
    }
    byKey[col.key] = findColIndex(
      normToIdx,
      col.label,
      col.key.replaceAll('_', ' '),
      col.key,
      ...(HEADER_ALIASES[col.key] ?? []),
    );
  }
  return { byKey };
}

/** Projects a raw sheet matrix (header row + data rows) onto canonical column keys. */
export function buildMotorcycleRowsFromMatrix(
  matrix: unknown[][],
  byKey: MotorcycleColumnMap['byKey'],
): Record<string, unknown>[] {
  return matrix.slice(1).map((line) => {
    const values = Array.isArray(line) ? line : [];
    const row: Record<string, unknown> = {};
    for (const col of MOTORCYCLE_IO_COLUMNS) {
      const i = byKey[col.key];
      row[col.key] = i >= 0 && i < values.length ? values[i] : '';
    }
    return row;
  });
}
