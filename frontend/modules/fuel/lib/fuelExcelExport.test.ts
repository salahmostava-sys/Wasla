import { describe, expect, it, vi } from 'vitest';
import { exportFuelToExcel } from './fuelExcelExport';
import type { MonthlyRow } from '@modules/fuel/types/fuel.types';

const { mockAddWorksheet, mockDownloadWorkbook } = vi.hoisted(() => ({
  mockAddWorksheet: vi.fn(() => ({
    addRow: vi.fn(),
  })),
  mockDownloadWorkbook: vi.fn(),
}));

vi.mock('@shared/lib/xlsx', () => ({
  createWorkbook: async () => ({
    addWorksheet: mockAddWorksheet,
  }),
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

describe('exportFuelToExcel', () => {
  it('creates workbook with Fuel and KM sheets and calls downloadWorkbook', async () => {
    await exportFuelToExcel({
      monthYear: '2026-07',
      monthly: [monthlyRow()],
      daily: [],
      dailyOrderRows: [],
      riders: [{ id: 'e1', name: 'Ahmed Ali' }],
    });

    expect(mockAddWorksheet).toHaveBeenCalledTimes(2);
    expect(mockDownloadWorkbook).toHaveBeenCalledWith(expect.anything(), 'استهلاك_المناديب_2026-07.xlsx');
  });
});
