import { describe, expect, it, vi, beforeEach } from 'vitest';
import { exportFuelToExcel } from './fuelExcelExport';
import type { DailyRow, MonthlyRow } from '@modules/fuel/types/fuel.types';

const { sheets, mockAddWorksheet, mockDownloadWorkbook } = vi.hoisted(() => {
  const sheets = new Map<string, unknown[][]>();
  return {
    sheets,
    mockAddWorksheet: vi.fn((name: string) => {
      const rows: unknown[][] = [];
      sheets.set(name, rows);
      return { addRow: (row: unknown[]) => rows.push(row) };
    }),
    mockDownloadWorkbook: vi.fn(),
  };
});

vi.mock('@shared/lib/xlsx', () => ({
  createWorkbook: async () => ({ addWorksheet: mockAddWorksheet }),
  downloadWorkbook: mockDownloadWorkbook,
}));

const monthlyRow = (overrides: Partial<MonthlyRow> = {}): MonthlyRow => ({
  employee_id: 'e1',
  employee_name: 'Ahmed Ali',
  km_total: 100,
  fuel_cost: 50,
  orders_count: 20,
  daily_count: 5,
  ...overrides,
});

const dailyRow = (overrides: Partial<DailyRow> = {}): DailyRow => ({
  id: 'd1',
  employee_id: 'e1',
  date: '2026-07-01',
  km_total: 100,
  fuel_cost: 50,
  notes: null,
  ...overrides,
});

/** Reads a sheet as { header -> value } objects, header row excluded. */
function readSheet(name: string): Record<string, unknown>[] {
  const rows = sheets.get(name) ?? [];
  const [headers, ...body] = rows;
  if (!headers) return [];
  return body.map((row) =>
    Object.fromEntries((headers as string[]).map((h, i) => [h, row[i]])),
  );
}

beforeEach(() => {
  sheets.clear();
  mockAddWorksheet.mockClear();
  mockDownloadWorkbook.mockClear();
});

describe('exportFuelToExcel', () => {
  it('creates the summary, fuel and km sheets and calls downloadWorkbook', async () => {
    await exportFuelToExcel({
      monthYear: '2026-07',
      monthly: [monthlyRow()],
      daily: [],
      dailyOrderRows: [],
      riders: [{ id: 'e1', name: 'Ahmed Ali' }],
    });

    expect(mockAddWorksheet.mock.calls.map((c) => c[0])).toEqual(['الملخص', 'البنزين', 'الكيلومترات']);
    expect(mockDownloadWorkbook).toHaveBeenCalledWith(expect.anything(), 'استهلاك_المناديب_2026-07.xlsx');
  });

  it('totals each metric sheet from its own rows when riders and monthly differ', async () => {
    // مندوب سُجّل هروبه: له بيانات بنزين/كم في الشهر ويظهر في تبويبي البنزين والكم،
    // لكنه قد لا يكون ضمن صفوف الملخص. صف الإجمالي كان يأخذ قيمته من `monthly`
    // فيخرج أقل من مجموع الصفوف المطبوعة فوقه في نفس الورقة.
    await exportFuelToExcel({
      monthYear: '2026-07',
      monthly: [monthlyRow()],
      daily: [
        dailyRow(),
        dailyRow({ id: 'd2', employee_id: 'e2', km_total: 40, fuel_cost: 25 }),
      ],
      dailyOrderRows: [],
      riders: [
        { id: 'e1', name: 'Ahmed Ali' },
        { id: 'e2', name: 'Absconded Rider' },
      ],
    });

    const fuelSheet = readSheet('البنزين');
    const grandFuel = fuelSheet.at(-1);
    expect(grandFuel?.['المندوب']).toBe('الإجمالي الكلي');
    expect(grandFuel?.['إجمالي البنزين (ر.س)']).toBe(75);
    expect(grandFuel?.['يوم 1']).toBe(75);

    const kmSheet = readSheet('الكيلومترات');
    const grandKm = kmSheet.at(-1);
    expect(grandKm?.['إجمالي الكيلومترات (كم)']).toBe(140);
    expect(grandKm?.['يوم 1']).toBe(140);
  });
});
