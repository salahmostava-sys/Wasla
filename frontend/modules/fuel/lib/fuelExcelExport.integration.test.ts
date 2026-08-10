/**
 * Builds the export workbook with the REAL exceljs, not a mock.
 *
 * الاختبار الآخر يُبدّل `@shared/lib/xlsx` بمحاكاة، فيتحقق من *أي* الأوراق طُلبت
 * وبأي أرقام — لا من أن exceljs يقبلها فعلاً. عطل مثل اسم ورقة غير صالح أو عدد
 * أعمدة مرفوض كان سيمر من هناك ويظهر للمستخدم كرسالة حمراء وقت التصدير فقط.
 */
import { describe, expect, it, vi } from 'vitest';
import type ExcelJS from 'exceljs';
import { exportFuelToExcel } from './fuelExcelExport';
import type { DailyRow, MonthlyRow } from '@modules/fuel/types/fuel.types';

const written: ExcelJS.Workbook[] = [];

// Only the browser-only download step is stubbed; createWorkbook stays real.
vi.mock('@shared/lib/xlsx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@shared/lib/xlsx')>();
  return {
    ...actual,
    downloadWorkbook: async (workbook: ExcelJS.Workbook) => { written.push(workbook); },
  };
});

const monthly: MonthlyRow[] = [
  { employee_id: 'e1', employee_name: 'أحمد علي', km_total: 180, fuel_cost: 75.5, orders_count: 30, daily_count: 2 },
  { employee_id: 'e2', employee_name: 'خالد سعيد', km_total: 40, fuel_cost: 25, orders_count: 10, daily_count: 1 },
];

const daily: DailyRow[] = [
  { id: 'd1', employee_id: 'e1', date: '2026-07-01', km_total: 100, fuel_cost: 50.5, notes: null },
  { id: 'd2', employee_id: 'e1', date: '2026-07-31', km_total: 80, fuel_cost: 25, notes: null },
  { id: 'd3', employee_id: 'e2', date: '2026-07-01', km_total: 40, fuel_cost: 25, notes: null },
];

describe('exportFuelToExcel — real exceljs workbook', () => {
  it('builds a three-sheet workbook exceljs accepts, and serializes it', async () => {
    await exportFuelToExcel({
      monthYear: '2026-07',
      monthly,
      daily,
      dailyOrderRows: [
        { employee_id: 'e1', date: '2026-07-01', orders_count: 20 },
        { employee_id: 'e2', date: '2026-07-01', orders_count: 10 },
      ],
      riders: [{ id: 'e1', name: 'أحمد علي' }, { id: 'e2', name: 'خالد سعيد' }],
    });

    const wb = written.at(-1)!;
    expect(wb.worksheets.map((ws) => ws.name)).toEqual(['الملخص', 'البنزين', 'الكيلومترات']);

    // 1 name column + 31 days × 3 metrics + 4 total columns
    expect(wb.getWorksheet('الملخص')!.getRow(1).cellCount).toBe(98);

    // The grand-total row of each metric sheet equals the sum of the rows above it.
    const fuelSheet = wb.getWorksheet('البنزين')!;
    const fuelGrand = fuelSheet.getRow(fuelSheet.rowCount);
    expect(fuelGrand.getCell(1).value).toBe('الإجمالي الكلي');
    expect(fuelGrand.getCell(fuelGrand.cellCount).value).toBe(100.5);

    const kmSheet = wb.getWorksheet('الكيلومترات')!;
    const kmGrand = kmSheet.getRow(kmSheet.rowCount);
    expect(kmGrand.getCell(kmGrand.cellCount).value).toBe(220);

    // The step that actually fails at runtime if the workbook is malformed.
    const buffer = await wb.xlsx.writeBuffer();
    expect(buffer.byteLength).toBeGreaterThan(0);
  });

  it('still produces a valid workbook when the month has no rows at all', async () => {
    await exportFuelToExcel({
      monthYear: '2026-02',
      monthly: [],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });

    const wb = written.at(-1)!;
    expect(wb.worksheets.map((ws) => ws.name)).toEqual(['الملخص', 'البنزين', 'الكيلومترات']);
    await expect(wb.xlsx.writeBuffer()).resolves.toBeDefined();
  });
});
