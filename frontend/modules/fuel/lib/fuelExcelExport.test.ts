import { describe, expect, it, vi } from 'vitest';
import { exportFuelToExcel } from './fuelExcelExport';
import type { MonthlyRow } from '@modules/fuel/types/fuel.types';

const mockBookNew = vi.fn(() => ({ SheetNames: [], Sheets: {} }));
const mockBookAppendSheet = vi.fn();
const mockJsonToSheet = vi.fn((data) => ({ data }));
const mockWriteFile = vi.fn();

vi.mock('@shared/lib/xlsx', () => ({
  loadXlsx: async () => ({
    utils: {
      book_new: mockBookNew,
      book_append_sheet: mockBookAppendSheet,
      json_to_sheet: mockJsonToSheet,
    },
    writeFile: mockWriteFile,
  }),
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

describe('exportFuelToExcel', () => {
  it('creates workbook with Summary, Fuel, and KM sheets and calls writeFile', async () => {
    await exportFuelToExcel({
      monthYear: '2026-07',
      monthly: [monthlyRow()],
      daily: [],
      dailyOrderRows: [],
      riders: [{ id: 'e1', name: 'Ahmed Ali' }],
    });

    expect(mockBookNew).toHaveBeenCalled();
    expect(mockJsonToSheet).toHaveBeenCalledTimes(3);
    expect(mockBookAppendSheet).toHaveBeenCalledTimes(3);
    expect(mockWriteFile).toHaveBeenCalledWith(expect.anything(), 'استهلاك_المناديب_2026-07.xlsx');
  });
});
