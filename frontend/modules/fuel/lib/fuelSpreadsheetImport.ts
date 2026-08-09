import { toast } from '@shared/components/ui/sonner';
import { getErrorMessage } from '@services/serviceError';
import { logError } from '@shared/lib/logger';
import { downloadAoaWorkbook, readExcelMatrix } from '@shared/lib/xlsx';
import type { UnmatchedEmployeeName } from '@shared/lib/nameMatching';
import type { Employee, DailyRow } from '@modules/fuel/types/fuel.types';
import {
  buildFuelIoHeaders,
  normalizePlate,
  resolveEmployeeForPlateOnDate,
  inferFirstHolderBeforeRecords,
  parseFuelMatrix,
  buildFuelImportRows,
  buildDailyLookup,
} from '@core/fuelImportCore.js';

export type FuelMetric = 'km' | 'fuel';

// The actual parsing/matching/row-building logic lives in `shared/fuelImportCore.js`
// (repo root, aliased as `@core`) so the Telegram bot import flow
// (`server/lib/telegramFuelImport.js`) can reuse it byte-for-byte. This module
// keeps only the browser-only glue: `File`/`XLSX.read` loading and `toast`
// error reporting.
export { resolveEmployeeForPlateOnDate, inferFirstHolderBeforeRecords, buildFuelImportRows, buildDailyLookup };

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

/**
 * One vehicle_assignments row, overlapping some month, joined with its plate.
 * Carries both the Arabic and English plate representations — a fleet-tracker
 * export (GPS/fuel-card) typically identifies plates in the English format,
 * while the vehicle's primary `plate_number` in this system is Arabic.
 */
export type VehicleAssignmentHistoryRow = {
  employee_id: string;
  start_date: string;
  end_date: string | null;
  plate_number: string;
  plate_number_en?: string | null;
};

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
  const rows = buildFuelMetricTemplateRows(dayArr, employees, metric, dailyRows);
  const fileName = metric === 'km' ? 'template_km.xlsx' : 'template_fuel.xlsx';
  await downloadAoaWorkbook(rows, { sheetName: 'قالب', fileName });
}

export type FuelImportRowPayload = {
  employee_id: string;
  date: string;
  km_total: number;
  fuel_cost: number;
  notes: string | null;
};

/**
 * A plate-identified day that could not be attributed to a rider.
 * `reason` separates the two very different causes: the plate is absent from the
 * month's handover records entirely (`unknown_plate` — usually written in a
 * different format than the one stored), versus the plate being on record but
 * with no handover period covering that day (`unassigned_on_date`).
 */
export type FuelPlateDayError = {
  row: number;
  plate: string;
  day: number;
  reason?: 'unknown_plate' | 'unassigned_on_date';
  /** Handover periods on record for this plate — empty for `unknown_plate`. */
  coverage?: { start: string; end: string | null }[];
};

/** A cell fully resolved to an employee id at parse time — a plate row can resolve to a different employee per day. */
export type PlateResolvedCell = {
  employeeId: string;
  date: string;
  value: number;
  row: number;
  plate: string;
  /**
   * Set only when the day precedes every recorded handover and was therefore
   * attributed to the plate's first known holder by inference rather than by a
   * record. Holds that first handover's start date. Surfaced for review because
   * it decides who carries the fuel cost.
   */
  assumedFromStart?: string;
};

export type ParsedFuelImport = {
  rows: FuelImportRowPayload[];
  unmatched: UnmatchedEmployeeName[];
  matched: Map<string, { id: string; name: string; similarity: number }>;
  matrixByName: Map<string, { day: number; value: number }[]>;
  plateResolvedCells: PlateResolvedCell[];
  /** A plate-identified day with no rider assigned to that plate on that date. Excluded from import; shown to the user. */
  plateDayErrors: FuelPlateDayError[];
  errors: string[];
  /** First spreadsheet row a matched/unmatched name appeared on — lets the dialog report "row N is fine" per row, not just per error. */
  nameRows: Map<string, number>;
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

  let matrix: unknown[][];
  try {
    matrix = await readExcelMatrix(await file.arrayBuffer());
  } catch {
    toast.error('ملف غير صالح', { description: 'تعذر قراءة ملف Excel' });
    return null;
  }

  const result = parseFuelMatrix({ matrix, dayArr, year, month, employees, assignmentHistory });

  if (!result.ok) {
    if (result.code === 'header_mismatch') {
      toast.error('هيكل الملف غير صحيح', {
        description: `عدد الأعمدة المتوقع: ${result.detail?.expected}، والموجود: ${result.detail?.actual}. استخدم القالب الصحيح لهذا الشهر`,
      });
    } else if (result.code === 'no_rows') {
      toast.error('لا توجد بيانات للاستيراد', { description: 'الملف لا يحتوي على أسماء مناديب أو أرقام لوحات في أول عمودين' });
    } else {
      toast.error('ملف فارغ', { description: 'يجب أن يحتوي الملف على صف عناوين وصف بيانات واحد على الأقل' });
    }
    return null;
  }

  const { unmatched, matched, matrixByName, plateResolvedCells, plateDayErrors, errors, nameRows } = result;
  return { rows: [], unmatched, matched, matrixByName, plateResolvedCells, plateDayErrors, errors, nameRows };
}

export type FuelImportUploadResult = {
  saved: number;
  failed: number;
  /**
   * سبب عدم حفظ أي سطر، أو undefined عند نجاح الحفظ كلياً أو جزئياً.
   *
   * يُرجَع للمستدعي بدل الاكتفاء بـ toast: الرسالة المؤقتة كانت تختفي وسط إعادة
   * جلب البيانات التي تلي الاستيراد مباشرة، فيبدو للمستخدم أن «النظام حدّث
   * وظهرت رسالة لم ألحق أقرأها». المستدعي يستعملها ليُبقي السبب ظاهراً.
   */
  errorMessage?: string;
};

export async function runFuelImportUpload(params: {
  rows: FuelImportRowPayload[];
  bulkUpsertDailyMileage: (rows: FuelImportRowPayload[], chunkSize?: number) => Promise<{ saved: number; failed: { row: FuelImportRowPayload; error: string }[] }>;
}): Promise<FuelImportUploadResult> {
  const { rows, bulkUpsertDailyMileage } = params;
  if (rows.length === 0) {
    const message = 'لا توجد بيانات صالحة للاستيراد';
    toast.error(message);
    return { saved: 0, failed: 0, errorMessage: message };
  }
  try {
    const { saved, failed } = await bulkUpsertDailyMileage(rows);
    if (failed.length > 0) {
      toast.warning('تم الاستيراد مع تحذيرات', {
        description: `✅ نجح: ${saved} | ⚠️ فشل: ${failed.length}`,
        duration: 8000,
      });
      // فشل الكل رغم عدم وقوع استثناء: أول خطأ صف هو أدق ما يمكن عرضه للسبب.
      if (saved === 0) {
        return { saved, failed: failed.length, errorMessage: failed[0]?.error ?? 'تعذر حفظ أي سطر' };
      }
    } else {
      toast.success('تم الاستيراد بنجاح', { description: `تم حفظ ${saved} إدخال` });
    }
    return { saved, failed: failed.length };
  } catch (err) {
    logError('[Fuel] bulk import failed', err);
    const message = getErrorMessage(err);
    toast.error('فشل الاستيراد', { description: message, duration: 15000 });
    return { saved: 0, failed: rows.length, errorMessage: message };
  }
}
