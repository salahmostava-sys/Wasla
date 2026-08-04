import { toast } from '@shared/components/ui/sonner';
import { getErrorMessage } from '@services/serviceError';
import { logError } from '@shared/lib/logger';
import { loadXlsx } from '@shared/lib/xlsx';
import { matchEmployeeNames, type UnmatchedEmployeeName } from '@shared/lib/nameMatching';
import type { Employee, DailyRow } from '@modules/fuel/types/fuel.types';

export type FuelMetric = 'km' | 'fuel';

const PLATE_COLUMN_HEADER = 'رقم اللوحة';

/** Builds the strict header row for the fuel/km bulk-import template & validation. */
function buildFuelIoHeaders(dayArr: number[]): string[] {
  return ['اسم المندوب', PLATE_COLUMN_HEADER, ...dayArr.map((d) => `اليوم ${d}`)];
}

/** Normalises a plate string for lookup: trims and uppercases (plates carry Latin letters). */
function normalizePlate(value: unknown): string {
  return String(value ?? '').trim().toUpperCase();
}

/**
 * Maps each currently-assigned plate number to its rider's employee id. Used
 * only to pre-fill the downloaded template with a helpful starting guess —
 * NOT for resolving an upload, since "currently assigned" can be a different
 * rider than whoever actually held that plate on a specific day last month.
 * See `resolveEmployeeForPlateOnDate` for the resolution that import uses.
 */
export function buildPlateToEmployeeIndex(employees: Employee[]): Map<string, string> {
  const index = new Map<string, string>();
  employees.forEach((employee) => {
    const plate = employee.vehicle?.plate_number;
    if (!plate) return;
    const key = normalizePlate(plate);
    if (key) index.set(key, employee.id);
  });
  return index;
}

/** One vehicle_assignments row, overlapping some month, joined with its plate. */
export type VehicleAssignmentHistoryRow = {
  employee_id: string;
  start_date: string;
  end_date: string | null;
  plate_number: string;
};

/**
 * Resolves which rider held a given plate on a given day, from the month's
 * full assignment history (not just the current assignment) — a rider who
 * swapped through several motorcycles in one month gets each day attributed
 * to whoever actually had that specific motorcycle that day.
 */
export function resolveEmployeeForPlateOnDate(
  plate: string,
  date: string,
  history: VehicleAssignmentHistoryRow[],
): string | null {
  const candidates = (history ?? []).filter(
    (row) => normalizePlate(row.plate_number) === plate
      && row.start_date <= date
      && (row.end_date === null || row.end_date >= date),
  );
  if (candidates.length === 0) return null;
  // Overlapping assignments for the same plate shouldn't normally happen, but
  // if the data is ever inconsistent, the most recently started one wins.
  candidates.sort((a, b) => b.start_date.localeCompare(a.start_date));
  return candidates[0].employee_id;
}

export function buildFuelMetricTemplateRows(
  dayArr: number[],
  employees: Pick<Employee, 'id' | 'name' | 'vehicle'>[],
  metric: FuelMetric,
  dailyRows: DailyRow[],
): Array<Array<string | number>> {
  const valuesByEmployeeDay = new Map<string, number>();
  dailyRows.forEach((row) => {
    const day = Number(row.date.slice(8, 10));
    const metricAmount = metric === 'km' ? row.km_total : row.fuel_cost;
    valuesByEmployeeDay.set(`${row.employee_id}::${day}`, metricAmount);
  });
  const employeeRows = employees.map((employee) => [
    employee.name,
    // Pre-filled as a hint so the ops team can upload by plate unchanged, or
    // overwrite this column with a GPS/fuel-card export that only has plates.
    employee.vehicle?.plate_number ?? '',
    ...dayArr.map((day) => valuesByEmployeeDay.get(`${employee.id}::${day}`) || ''),
  ]);
  return [buildFuelIoHeaders(dayArr), ...employeeRows];
}

export async function downloadFuelMetricTemplate(
  dayArr: number[],
  metric: FuelMetric,
  employees: Pick<Employee, 'id' | 'name'>[],
  dailyRows: DailyRow[],
): Promise<void> {
  const XLSX = await loadXlsx();
  const rows = buildFuelMetricTemplateRows(dayArr, employees, metric, dailyRows);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 36 }, ...dayArr.map(() => ({ wch: 12 }))];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'قالب');
  const fileName = metric === 'km' ? 'template_km.xlsx' : 'template_fuel.xlsx';
  XLSX.writeFile(wb, fileName);
}

export type FuelImportRowPayload = {
  employee_id: string;
  date: string;
  km_total: number;
  fuel_cost: number;
  notes: string | null;
};

/** Builds an employee_id::date -> {km,fuel} lookup from already-loaded daily rows, used to merge the untouched metric so we never zero it out during a single-metric import. */
export function buildDailyLookup(dailyRows: DailyRow[]): Map<string, { km: number; fuel: number }> {
  const map = new Map<string, { km: number; fuel: number }>();
  dailyRows.forEach((row) => {
    map.set(`${row.employee_id}::${row.date}`, { km: row.km_total, fuel: row.fuel_cost });
  });
  return map;
}

function parseNumericCell(cell: unknown): number {
  if (cell === '' || cell === null || cell === undefined) return Number.NaN;
  const val = Number(cell);
  return val;
}

export type FuelPlateDayError = { row: number; plate: string; day: number };

/** A cell fully resolved to an employee id at parse time — a plate row can resolve to a different employee per day. */
export type PlateResolvedCell = { employeeId: string; date: string; value: number };

export type ParsedFuelImport = {
  rows: FuelImportRowPayload[];
  unmatched: UnmatchedEmployeeName[];
  matched: Map<string, { id: string; name: string; similarity: number }>;
  matrixByName: Map<string, { day: number; value: number }[]>;
  plateResolvedCells: PlateResolvedCell[];
  /** A plate-identified day with no rider assigned to that plate on that date. Excluded from import; shown to the user. */
  plateDayErrors: FuelPlateDayError[];
  errors: string[];
};

/** Parses an uploaded workbook into per-employee/day cell values, without resolving unmatched names yet. */
export async function parseFuelImportFile(params: {
  file: File;
  dayArr: number[];
  year: number;
  month: number;
  employees: Employee[];
  assignmentHistory?: VehicleAssignmentHistoryRow[];
}): Promise<ParsedFuelImport | null> {
  const { file, dayArr, year, month, employees, assignmentHistory = [] } = params;

  if (!file.name.endsWith('.xlsx') && !file.name.endsWith('.xls')) {
    toast.error('نوع الملف غير صحيح', { description: 'يرجى رفع ملف Excel بصيغة .xlsx أو .xls فقط' });
    return null;
  }

  const XLSX = await loadXlsx();
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    toast.error('ملف فارغ', { description: 'الملف لا يحتوي على أي ورقة عمل' });
    return null;
  }

  const ws = wb.Sheets[wb.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
  if (matrix.length < 2) {
    toast.error('ملف فارغ', { description: 'يجب أن يحتوي الملف على صف عناوين وصف بيانات واحد على الأقل' });
    return null;
  }

  const expectedHeaders = buildFuelIoHeaders(dayArr);
  const actualHeaders = (matrix[0] || []).map((h) => String(h ?? '').trim());
  if (actualHeaders.length !== expectedHeaders.length) {
    toast.error('هيكل الملف غير صحيح', {
      description: `عدد الأعمدة المتوقع: ${expectedHeaders.length}، والموجود: ${actualHeaders.length}. استخدم القالب الصحيح لهذا الشهر`,
    });
    return null;
  }

  const errors: string[] = [];
  const plateDayErrors: FuelPlateDayError[] = [];
  const plateResolvedCells: PlateResolvedCell[] = [];
  const matrixByName = new Map<string, { day: number; value: number }[]>();
  const importedNames: string[] = [];
  let hasAnyRow = false;

  matrix.slice(1).forEach((rawRow, idx) => {
    const line = Array.isArray(rawRow) ? rawRow : [];
    const name = String(line[0] ?? '').trim();
    const plate = normalizePlate(line[1]);
    if (!name && !plate) return;
    hasAnyRow = true;

    // A plate identifies the row by whoever actually held that specific
    // motorcycle each day, resolved from the month's assignment history — not
    // by name. This is authoritative per day: a day whose plate fails to
    // resolve is reported as an error rather than silently falling back to
    // the (possibly absent or unrelated) name column for that day.
    if (plate) {
      dayArr.forEach((day, colIdx) => {
        const raw = line[colIdx + 2];
        if (raw === '' || raw === null || raw === undefined) return;
        const val = parseNumericCell(raw);
        if (Number.isNaN(val)) {
          errors.push(`صف ${idx + 2}, اليوم ${day}: قيمة غير صحيحة "${String(raw)}"`);
          return;
        }
        if (val < 0) {
          errors.push(`صف ${idx + 2}, اليوم ${day}: القيمة لا يمكن أن تكون سالبة`);
          return;
        }
        const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        let employeeId = resolveEmployeeForPlateOnDate(plate, date, assignmentHistory);
        if (!employeeId && assignmentHistory.length === 0) {
          const emp = employees.find((e) => e.vehicle?.plate_number && normalizePlate(e.vehicle.plate_number) === plate);
          if (emp) employeeId = emp.id;
        }
        if (!employeeId) {
          plateDayErrors.push({ row: idx + 2, plate: String(line[1] ?? '').trim(), day });
          return;
        }
        plateResolvedCells.push({ employeeId, date, value: val });
      });
      return;
    }

    importedNames.push(name);
    const cells: { day: number; value: number }[] = [];
    dayArr.forEach((day, colIdx) => {
      const raw = line[colIdx + 2];
      if (raw === '' || raw === null || raw === undefined) return;
      const val = parseNumericCell(raw);
      if (Number.isNaN(val)) {
        errors.push(`صف ${idx + 2}, اليوم ${day}: قيمة غير صحيحة "${String(raw)}"`);
        return;
      }
      if (val < 0) {
        errors.push(`صف ${idx + 2}, اليوم ${day}: القيمة لا يمكن أن تكون سالبة`);
        return;
      }
      cells.push({ day, value: val });
    });
    matrixByName.set(name, [...(matrixByName.get(name) ?? []), ...cells]);
  });

  if (!hasAnyRow) {
    toast.error('لا توجد بيانات للاستيراد', { description: 'الملف لا يحتوي على أسماء مناديب أو أرقام لوحات في أول عمودين' });
    return null;
  }

  const { matched, unmatched } = matchEmployeeNames(importedNames, employees);

  return { rows: [], unmatched, matched, matrixByName, plateResolvedCells, plateDayErrors, errors };
}

/**
 * Builds the final upsert payloads: every matrixByName row (a rider name,
 * resolved via nameMapping) plus every already-resolved plate cell.
 */
export function buildFuelImportRows(params: {
  matrixByName: Map<string, { day: number; value: number }[]>;
  nameMapping: Map<string, string>;
  plateResolvedCells: PlateResolvedCell[];
  metric: FuelMetric;
  year: number;
  month: number;
  dailyLookup: Map<string, { km: number; fuel: number }>;
}): FuelImportRowPayload[] {
  const { matrixByName, nameMapping, plateResolvedCells, metric, year, month, dailyLookup } = params;
  const rows: FuelImportRowPayload[] = [];

  const pushRow = (employeeId: string, date: string, value: number) => {
    const existing = dailyLookup.get(`${employeeId}::${date}`);
    rows.push({
      employee_id: employeeId,
      date,
      km_total: metric === 'km' ? value : existing?.km ?? 0,
      fuel_cost: metric === 'fuel' ? value : existing?.fuel ?? 0,
      notes: null,
    });
  };

  matrixByName.forEach((cells, name) => {
    const employeeId = nameMapping.get(name);
    if (!employeeId) return;
    cells.forEach(({ day, value }) => {
      const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      pushRow(employeeId, date, value);
    });
  });

  (plateResolvedCells ?? []).forEach(({ employeeId, date, value }) => {
    pushRow(employeeId, date, value);
  });

  return rows;
}

export async function runFuelImportUpload(params: {
  rows: FuelImportRowPayload[];
  bulkUpsertDailyMileage: (rows: FuelImportRowPayload[], chunkSize?: number) => Promise<{ saved: number; failed: { row: FuelImportRowPayload; error: string }[] }>;
}): Promise<{ saved: number; failed: number }> {
  const { rows, bulkUpsertDailyMileage } = params;
  if (rows.length === 0) {
    toast.error('لا توجد بيانات صالحة للاستيراد');
    return { saved: 0, failed: 0 };
  }
  try {
    const { saved, failed } = await bulkUpsertDailyMileage(rows);
    if (failed.length > 0) {
      toast.warning('تم الاستيراد مع تحذيرات', {
        description: `✅ نجح: ${saved} | ⚠️ فشل: ${failed.length}`,
        duration: 8000,
      });
    } else {
      toast.success('تم الاستيراد بنجاح', { description: `تم حفظ ${saved} إدخال` });
    }
    return { saved, failed: failed.length };
  } catch (err) {
    logError('[Fuel] bulk import failed', err);
    toast.error('فشل الاستيراد', { description: getErrorMessage(err) });
    return { saved: 0, failed: rows.length };
  }
}
