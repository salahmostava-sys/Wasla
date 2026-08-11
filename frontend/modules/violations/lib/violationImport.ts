import { normalizePlate, resolveEmployeeForPlateOnDate, findBestMatch } from '@core/fuelImportCore.js';
import type { VehicleAssignmentHistoryRow } from '@modules/fuel/lib/fuelSpreadsheetImport';
import type { TablesInsert } from '@services/supabase/types';

/**
 * Imports an official traffic-violations report (the Excel the traffic authority exports:
 * one row per ticket, with the ticket number, date, city, amount, description, plate and
 * vehicle brand).
 *
 * The report identifies the vehicle, never the rider — so each ticket is attributed by
 * asking who held that plate on that date, the same question the fuel import answers and
 * using the same assignment-history resolution. The rider-name column, when the report has
 * one, is only a fallback for tickets the plate cannot place.
 */

export type ViolationImportColumnKey =
  | 'number' | 'date' | 'time' | 'city' | 'amount'
  | 'description' | 'plate' | 'brand' | 'employeeName' | 'notes';

/** Header spellings seen across exports; compared after normalisation. */
const COLUMN_ALIASES: Record<ViolationImportColumnKey, string[]> = {
  number: ['الرقم', 'رقم المخالفة', 'رقم الاشعار', 'number', 'violation number'],
  date: ['التاريخ', 'تاريخ المخالفة', 'date'],
  time: ['الوقت', 'وقت المخالفة', 'time'],
  city: ['المدينة', 'مدينة', 'city'],
  amount: ['المبلغ', 'مبلغ المخالفة', 'القيمة', 'amount'],
  description: ['الوصف', 'وصف المخالفة', 'المخالفة', 'description'],
  plate: ['رقم اللوحة', 'اللوحة', 'لوحة', 'plate'],
  brand: ['ماركة المركبة', 'الماركة', 'ماركة', 'brand'],
  employeeName: ['اسم المندوب', 'المندوب', 'اسم السائق', 'الاسم', 'name'],
  notes: ['ملاحظات', 'ملاحظة', 'notes'],
};

const normalizeHeader = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFKC')
    .replace(/[ً-ٰٟ]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/ة/gu, 'ه')
    .replace(/ى/gu, 'ي')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLocaleLowerCase();

export function buildViolationImportColumnMap(headers: unknown[]): Partial<Record<ViolationImportColumnKey, number>> {
  const map: Partial<Record<ViolationImportColumnKey, number>> = {};
  headers.forEach((header, index) => {
    const normalized = normalizeHeader(header);
    if (!normalized) return;
    (Object.keys(COLUMN_ALIASES) as ViolationImportColumnKey[]).forEach((key) => {
      if (map[key] !== undefined) return;
      if (COLUMN_ALIASES[key].some((alias) => normalizeHeader(alias) === normalized)) map[key] = index;
    });
  });
  return map;
}

/** Excel gives dates as a Date, a serial number, or a string depending on the cell. */
export function toIsoDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const text = String(value).trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/u.exec(text);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  const slashed = /^(\d{1,2})[/](\d{1,2})[/](\d{4})/u.exec(text);
  if (slashed) return `${slashed[3]}-${slashed[2].padStart(2, '0')}-${slashed[1].padStart(2, '0')}`;
  return null;
}

const toText = (value: unknown): string | null => {
  const text = String(value ?? '').trim();
  return text === '' ? null : text;
};

/** Normalises the numeric and Date values Excel commonly uses for time cells. */
export function toViolationTime(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
  }

  const numeric = typeof value === 'number' ? value : Number.NaN;
  if (Number.isFinite(numeric) && numeric >= 0 && numeric < 1) {
    const minutes = Math.round(numeric * 24 * 60) % (24 * 60);
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }

  const text = String(value).trim();
  const compact = /^(\d{1,4})$/u.exec(text);
  if (compact) {
    const padded = compact[1].padStart(4, '0');
    const hours = Number(padded.slice(0, 2));
    const minutes = Number(padded.slice(2));
    if (hours < 24 && minutes < 60) return `${padded.slice(0, 2)}:${padded.slice(2)}`;
  }
  const clock = /^(\d{1,2}):(\d{1,2})/u.exec(text);
  if (clock && Number(clock[1]) < 24 && Number(clock[2]) < 60) {
    return `${clock[1].padStart(2, '0')}:${clock[2].padStart(2, '0')}`;
  }
  return text || null;
}

export type ViolationImportRow = {
  /** Spreadsheet row number (1-indexed, header included) so messages point at the real line. */
  row: number;
  violationNumber: string;
  incidentDate: string;
  time: string | null;
  city: string | null;
  amount: number;
  description: string | null;
  plateNumber: string | null;
  vehicleBrand: string | null;
  notes: string | null;
  employeeId: string | null;
  /** How the rider was identified, so the review dialog can show the basis. */
  resolvedBy: 'plate' | 'name' | null;
};

export type ViolationImportIssue = {
  row: number;
  plate: string | null;
  employeeName: string | null;
  reason: 'missing_number' | 'missing_date' | 'missing_amount' | 'no_identifier' | 'unresolved';
};

export type ParsedViolationImport = {
  rows: ViolationImportRow[];
  issues: ViolationImportIssue[];
  /** Ticket numbers already present in the database — skipped rather than duplicated. */
  duplicates: { row: number; violationNumber: string }[];
};

export type ViolationImportEmployee = { id: string; name: string };

/**
 * Turns a loaded sheet matrix into ready-to-insert rows. Nothing is written here and
 * nothing is silently dropped: every row lands in exactly one of `rows`, `issues` or
 * `duplicates`.
 */
export function parseViolationImportMatrix(params: {
  matrix: unknown[][];
  assignmentHistory: VehicleAssignmentHistoryRow[];
  employees: ViolationImportEmployee[];
  /** Ticket numbers already stored, so a re-import of the same report is a no-op. */
  existingViolationNumbers?: ReadonlySet<string>;
}): ParsedViolationImport | { error: 'empty_file' | 'header_mismatch' } {
  const { matrix, assignmentHistory, employees, existingViolationNumbers = new Set<string>() } = params;
  if (!matrix || matrix.length < 2) return { error: 'empty_file' };

  const columns = buildViolationImportColumnMap(matrix[0] ?? []);
  // A date and an amount are the minimum for a deduction; without a plate or a name there
  // is no one to attribute it to.
  if (columns.number === undefined || columns.date === undefined || columns.amount === undefined) return { error: 'header_mismatch' };
  if (columns.plate === undefined && columns.employeeName === undefined) return { error: 'header_mismatch' };

  const rows: ViolationImportRow[] = [];
  const issues: ViolationImportIssue[] = [];
  const duplicates: { row: number; violationNumber: string }[] = [];
  const seenInThisFile = new Set<string>();

  const readCell = (line: unknown[], key: ViolationImportColumnKey): unknown => {
    const index = columns[key];
    return index === undefined ? undefined : line[index];
  };

  matrix.slice(1).forEach((rawLine, index) => {
    const line = Array.isArray(rawLine) ? rawLine : [];
    const rowNumber = index + 2;
    const cell = (key: ViolationImportColumnKey) => readCell(line, key);

    const plateRaw = toText(cell('plate'));
    const employeeName = toText(cell('employeeName'));
    const violationNumber = toText(cell('number'));

    // Fully blank line — skip without complaint.
    if (!plateRaw && !employeeName && !violationNumber && !toText(cell('date'))) return;

    if (!violationNumber) {
      issues.push({ row: rowNumber, plate: plateRaw, employeeName, reason: 'missing_number' });
      return;
    }

    if (existingViolationNumbers.has(violationNumber) || seenInThisFile.has(violationNumber)) {
      duplicates.push({ row: rowNumber, violationNumber });
      return;
    }
    seenInThisFile.add(violationNumber);

    const outcome = classifyViolationRow({
      plateRaw, employeeName, assignmentHistory, employees,
      rawDate: cell('date'), rawAmount: cell('amount'),
    });
    if ('reason' in outcome && outcome.reason !== 'unresolved') {
      issues.push({ row: rowNumber, plate: plateRaw, employeeName, reason: outcome.reason });
      return;
    }

    rows.push({
      row: rowNumber,
      violationNumber,
      incidentDate: outcome.incidentDate,
      time: toViolationTime(cell('time')),
      city: toText(cell('city')),
      amount: outcome.amount,
      description: toText(cell('description')),
      plateNumber: plateRaw,
      vehicleBrand: toText(cell('brand')),
      notes: toText(cell('notes')),
      employeeId: outcome.employeeId,
      resolvedBy: outcome.resolvedBy,
    });
  });

  return { rows, issues, duplicates };
}

/** Validates one row and attributes it to a rider, or explains why it cannot be used. */
function classifyViolationRow(params: {
  plateRaw: string | null;
  employeeName: string | null;
  rawDate: unknown;
  rawAmount: unknown;
  assignmentHistory: VehicleAssignmentHistoryRow[];
  employees: ViolationImportEmployee[];
}):
  | { incidentDate: string; amount: number; employeeId: string; resolvedBy: 'plate' | 'name' }
  | { incidentDate: string; amount: number; employeeId: null; resolvedBy: null; reason: 'unresolved' }
  | { reason: Exclude<ViolationImportIssue['reason'], 'unresolved'> } {
  const { plateRaw, employeeName, rawDate, rawAmount, assignmentHistory, employees } = params;

  const incidentDate = toIsoDate(rawDate);
  if (!incidentDate) return { reason: 'missing_date' };

  const amount = Number(rawAmount);
  if (!Number.isFinite(amount) || amount <= 0) return { reason: 'missing_amount' };

  if (!plateRaw && !employeeName) return { reason: 'no_identifier' };

  // The report names the vehicle, not the rider, so the plate is the authoritative
  // identifier; the name column is only consulted for tickets it cannot place.
  if (plateRaw) {
    const byPlate = resolveEmployeeForPlateOnDate(normalizePlate(plateRaw), incidentDate, assignmentHistory);
    if (byPlate) return { incidentDate, amount, employeeId: byPlate, resolvedBy: 'plate' };
  }
  if (employeeName) {
    const match = findBestMatch(employeeName, employees);
    if (match.match) return { incidentDate, amount, employeeId: match.match.id, resolvedBy: 'name' };
  }
  return { incidentDate, amount, employeeId: null, resolvedBy: null, reason: 'unresolved' };
}

export function toViolationReviewPayload(row: ViolationImportRow): TablesInsert<'violation_review_queue'> {
  return {
    violation_number: row.violationNumber,
    incident_date: row.incidentDate,
    violation_time: row.time,
    violation_city: row.city,
    amount: row.amount,
    violation_description: row.description,
    violation_plate_number: row.plateNumber,
    violation_vehicle_brand: row.vehicleBrand,
    note: row.notes,
    assigned_employee_id: row.employeeId,
    assignment_source: row.resolvedBy,
  };
}
