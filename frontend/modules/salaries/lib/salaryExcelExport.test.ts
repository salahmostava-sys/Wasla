import { describe, expect, it, vi } from 'vitest';
import {
  getExportColumns,
  getSalaryRowExportValue,
  computeSalaryTotals,
  getSalaryTotalExportValue,
  exportSalaryTableToExcel,
  formatPlatformCell,
} from './salaryExcelExport';
import { SALARY_COLUMN_IDS, buildSalaryTableColumns } from './salaryTableColumns';
import type { SalaryRow } from '../types/salary.types';
import type { CustomColumn } from '@shared/lib/customColumns';

vi.mock('@shared/lib/xlsx', () => {
  const addRowMock = vi.fn().mockImplementation((_values) => ({
    getCell: vi.fn().mockReturnValue({}),
  }));
  const getCellMock = vi.fn().mockReturnValue({});
  const getColumnMock = vi.fn().mockReturnValue({});
  const mergeCellsMock = vi.fn();

  const worksheetMock = {
    addRow: addRowMock,
    getCell: getCellMock,
    getColumn: getColumnMock,
    mergeCells: mergeCellsMock,
    views: [],
  };

  const workbookMock = {
    addWorksheet: vi.fn().mockReturnValue(worksheetMock),
  };

  return {
    createWorkbook: vi.fn().mockResolvedValue(workbookMock),
    downloadWorkbook: vi.fn().mockResolvedValue(undefined),
  };
});

const createMockRow = (overrides: Partial<SalaryRow> = {}): SalaryRow => ({
  id: 'row-1',
  dbId: null,
  dbVersion: null,
  employeeId: 'emp-1',
  employeeName: 'أحمد محمد',
  jobTitle: 'مندوب',
  nationalId: '1020304050',
  city: 'مكة المكرمة',
  cityKey: 'makkah',
  bankAccount: 'SA123456789',
  hasIban: true,
  paymentMethod: 'bank',
  registeredApps: ['HungerStation'],
  platformOrders: { HungerStation: 150 },
  platformSalaries: { HungerStation: 2100 },
  platformMetrics: {
    HungerStation: {
      appName: 'HungerStation',
      workType: 'orders',
      calculationMethod: 'tiered',
      ordersCount: 150,
      shiftDays: 0,
      salary: 2100,
    },
  },
  incentives: 100,
  sickAllowance: 50,
  violations: 25,
  customDeductions: { HungerStation___late_fee: 30 },
  customAdditions: { HungerStation___housing_allowance: 200 },
  transfer: 1500,
  advanceDeduction: 200,
  advanceInstallmentIds: [],
  advanceRemaining: 0,
  externalDeduction: 0,
  status: 'approved',
  preferredLanguage: 'ar',
  phone: '0501234567',
  workDays: 26,
  fuelCost: 300,
  kilometers: 1200,
  platformIncome: 4500,
  engineBaseSalary: 0,
  ...overrides,
});

const mockComputeRow = (_r: SalaryRow) => ({
  totalPlatformSalary: 2100,
  totalAdditions: 350, // incentives (100) + sickAllowance (50) + housing (200)
  totalWithSalary: 2450, // 2100 + 350
  totalDeductions: 255, // advance (200) + violations (25) + late_fee (30)
  netSalary: 2195, // 2450 - 255
  remaining: 695, // 2195 - 1500
});

describe('salaryExcelExport', () => {
  const platforms = ['HungerStation'];
  const appCustomColumns: Record<string, CustomColumn[]> = {
    HungerStation: [
      {
        column_type: 'bonus',
        key: 'housing_allowance',
        label: 'بدل سكن',
      },
      {
        column_type: 'deduction',
        key: 'late_fee',
        label: 'خصم تأخير',
      },
    ],
  };

  describe('getExportColumns', () => {
    it('excludes actions column from export', () => {
      const columns = getExportColumns(platforms, appCustomColumns);
      const actionCol = columns.find((c) => c.id === SALARY_COLUMN_IDS.actions);
      expect(actionCol).toBeUndefined();
    });

    it('filters columns based on visibleColumnIds', () => {
      const visible = new Set([SALARY_COLUMN_IDS.index, SALARY_COLUMN_IDS.employeeName, SALARY_COLUMN_IDS.netSalary]);
      const columns = getExportColumns(platforms, appCustomColumns, undefined, visible);
      expect(columns.map((c) => c.id)).toEqual([
        SALARY_COLUMN_IDS.index,
        SALARY_COLUMN_IDS.employeeName,
        SALARY_COLUMN_IDS.netSalary,
      ]);
    });
  });

  describe('formatPlatformCell', () => {
    it('formats orders and salary when both exist', () => {
      const row = createMockRow();
      expect(formatPlatformCell(row, 'HungerStation')).toBe('150 طلب (2,100 ر.س)');
    });

    it('formats only orders when salary is 0', () => {
      const row = createMockRow({
        platformSalaries: { HungerStation: 0 },
        platformMetrics: {
          HungerStation: {
            appName: 'HungerStation',
            workType: 'orders',
            calculationMethod: null,
            ordersCount: 80,
            shiftDays: 0,
            salary: 0,
          },
        },
      });
      expect(formatPlatformCell(row, 'HungerStation')).toBe('80 طلب');
    });

    it('returns 0 when there is no activity or salary', () => {
      const row = createMockRow({
        platformOrders: {},
        platformSalaries: {},
        platformMetrics: {},
      });
      expect(formatPlatformCell(row, 'HungerStation')).toBe(0);
    });
  });

  describe('getSalaryRowExportValue', () => {
    it('extracts correct values for all standard columns', () => {
      const row = createMockRow();
      const computed = mockComputeRow(row);
      const columns = buildSalaryTableColumns(platforms, appCustomColumns);

      const findVal = (id: string) => {
        const col = columns.find((c) => c.id === id)!;
        return getSalaryRowExportValue(row, 0, col, computed);
      };

      expect(findVal(SALARY_COLUMN_IDS.index)).toBe(1);
      expect(findVal(SALARY_COLUMN_IDS.employeeName)).toBe('أحمد محمد');
      expect(findVal(SALARY_COLUMN_IDS.jobTitle)).toBe('مندوب');
      expect(findVal(SALARY_COLUMN_IDS.nationalId)).toBe('1020304050');
      expect(findVal(SALARY_COLUMN_IDS.platformIncome)).toBe(4500);
      expect(findVal(SALARY_COLUMN_IDS.workDays)).toBe(26);
      expect(findVal(SALARY_COLUMN_IDS.fuelCost)).toBe(300);
      expect(findVal(SALARY_COLUMN_IDS.kilometers)).toBe(1200);
      expect(findVal('platform:HungerStation')).toBe('150 طلب (2,100 ر.س)');
      expect(findVal(SALARY_COLUMN_IDS.totalPlatformOrders)).toBe(150);
      expect(findVal(SALARY_COLUMN_IDS.platformSalaries)).toBe(2100);
      expect(findVal(SALARY_COLUMN_IDS.incentives)).toBe(100);
      expect(findVal(SALARY_COLUMN_IDS.sickAllowance)).toBe(50);
      expect(findVal('custom:HungerStation___housing_allowance')).toBe(200);
      expect(findVal(SALARY_COLUMN_IDS.totalWithSalary)).toBe(2450);
      expect(findVal(SALARY_COLUMN_IDS.advanceDeduction)).toBe(200);
      expect(findVal(SALARY_COLUMN_IDS.violationDeduction)).toBe(25);
      expect(findVal('custom:HungerStation___late_fee')).toBe(30);
      expect(findVal(SALARY_COLUMN_IDS.totalDeductions)).toBe(255);
      expect(findVal(SALARY_COLUMN_IDS.netSalary)).toBe(2195);
      expect(findVal(SALARY_COLUMN_IDS.transfer)).toBe(1500);
      expect(findVal(SALARY_COLUMN_IDS.remaining)).toBe(695);
      expect(findVal(SALARY_COLUMN_IDS.paymentMethod)).toBe('تحويل بنكي');
    });
  });

  describe('computeSalaryTotals and getSalaryTotalExportValue', () => {
    it('aggregates totals across rows correctly', () => {
      const row1 = createMockRow();
      const row2 = createMockRow({
        id: 'row-2',
        employeeId: 'emp-2',
        employeeName: 'خالد علي',
        workDays: 24,
        fuelCost: 200,
        kilometers: 800,
        platformIncome: 3000,
        platformOrders: { HungerStation: 100 },
        platformSalaries: { HungerStation: 1400 },
        platformMetrics: {
          HungerStation: {
            appName: 'HungerStation',
            workType: 'orders',
            calculationMethod: 'tiered',
            ordersCount: 100,
            shiftDays: 0,
            salary: 1400,
          },
        },
        transfer: 1000,
      });

      const rows = [row1, row2];
      const totals = computeSalaryTotals(rows, mockComputeRow, platforms);

      expect(totals.totalOrders).toBe(250);
      expect(totals.platformOrders.HungerStation).toBe(250);
      expect(totals.platformSalariesTotals.HungerStation).toBe(3500);
      expect(totals.fuelCost).toBe(500);
      expect(totals.kilometers).toBe(2000);
      expect(totals.platformIncome).toBe(7500);
      expect(totals.workDaysSum).toBe(50);

      const columns = buildSalaryTableColumns(platforms, appCustomColumns);
      const findTotalVal = (id: string) => {
        const col = columns.find((c) => c.id === id)!;
        return getSalaryTotalExportValue(col, totals, rows.length);
      };

      expect(findTotalVal(SALARY_COLUMN_IDS.employeeName)).toBe('الإجمالي');
      expect(findTotalVal(SALARY_COLUMN_IDS.workDays)).toBe(25); // Average (50 / 2)
      expect(findTotalVal(SALARY_COLUMN_IDS.fuelCost)).toBe(500);
      expect(findTotalVal('platform:HungerStation')).toBe('250 طلب (3,500 ر.س)');
      expect(findTotalVal(SALARY_COLUMN_IDS.totalPlatformOrders)).toBe(250);
    });
  });

  describe('exportSalaryTableToExcel', () => {
    it('generates workbook and calls downloadWorkbook', async () => {
      const { downloadWorkbook } = await import('@shared/lib/xlsx');
      const row = createMockRow();

      await exportSalaryTableToExcel({
        rows: [row],
        computeRow: mockComputeRow,
        selectedMonth: '2026-09',
        platforms,
        appCustomColumns,
        projectName: 'فرع_الرياض',
      });

      expect(downloadWorkbook).toHaveBeenCalledWith(
        expect.anything(),
        'رواتب_فرع_الرياض_09_2026.xlsx',
      );
    });
  });
});
