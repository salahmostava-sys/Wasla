import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  exportSpreadsheetExcel,
  exportDailyAppReportExcel,
  downloadSpreadsheetTemplate,
  runSpreadsheetImport,
} from './spreadsheetFileOps';
import { orderService } from '@services/orderService';
import { matchEmployeeNames } from '@shared/lib/nameMatching';
import { buildOrdersIoHeaders } from '@shared/constants/excelSchemas';
import * as spreadsheetImportModel from '@modules/orders/lib/spreadsheetImportModel';

vi.mock('@shared/components/ui/sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock('@services/orderService', () => ({
  orderService: {
    getMonthTargets: vi.fn(),
  },
}));

vi.mock('@shared/lib/nameMatching', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@shared/lib/nameMatching')>();
  return {
    ...actual,
    matchEmployeeNames: vi.fn(),
  };
});

const { downloadAoaWorkbookMock, readExcelMatrixMock } = vi.hoisted(() => ({
  downloadAoaWorkbookMock: vi.fn(),
  readExcelMatrixMock: vi.fn(),
}));

vi.mock('@shared/lib/xlsx', () => ({
  downloadAoaWorkbook: downloadAoaWorkbookMock,
  readExcelMatrix: readExcelMatrixMock,
}));

describe('spreadsheetFileOps', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('exportSpreadsheetExcel', () => {
    it('generates and downloads an excel file', async () => {
      const filteredEmployees = [{ id: 'emp1', name: 'John', platform_accounts: [], identity_id: '', is_active: true, avatar_url: '', created_at: '', updated_at: '' }];
      const empDayTotal = vi.fn().mockReturnValue(5);
      const empMonthTotal = vi.fn().mockReturnValue(15);
      const dayArr = [1, 2, 3];

      await exportSpreadsheetExcel({
        year: 2026,
        month: 3,
        dayArr,
        filteredEmployees,
        empDayTotal,
        empMonthTotal,
      });

      expect(downloadAoaWorkbookMock).toHaveBeenCalledWith(
        expect.any(Array),
        { sheetName: 'الطلبات', fileName: 'طلبات_3_2026.xlsx' }
      );
    });

    it('exports the daily app report with correct totals', async () => {
      vi.mocked(orderService.getMonthTargets).mockResolvedValue([{ app_id: 'app1', target_orders: 10, employee_target_orders: 10 }]);

      await exportDailyAppReportExcel({
        year: 2026,
        month: 3,
        startDay: 1,
        endDay: 3,
        appId: 'app1',
        employees: [{ id: 'emp1', name: 'John', platform_accounts: [], identity_id: '', is_active: true, avatar_url: '', created_at: '', updated_at: '' }],
        data: {},
        apps: [{ id: 'app1', name: 'App1', created_at: '', updated_at: '' }],
        appEmployeeIds: { app1: new Set(['emp1']) },
      });

      expect(downloadAoaWorkbookMock).toHaveBeenCalledWith(
        expect.any(Array),
        { sheetName: 'التقرير', fileName: 'تقرير_App1_1_إلى_3.xlsx' }
      );
    });
  });

  describe('downloadSpreadsheetTemplate', () => {
    it('downloads template with correct structure', async () => {
      const dayArr = [1, 2];
      const employees = [{ id: 'emp1', name: 'John', platform_accounts: [], identity_id: '', is_active: true, avatar_url: '', created_at: '', updated_at: '' }];

      await downloadSpreadsheetTemplate({
        dayArr,
        employees,
        empDayTotal: () => 5,
        empMonthTotal: () => 10,
      });

      expect(downloadAoaWorkbookMock).toHaveBeenCalledWith(
        [
          buildOrdersIoHeaders([1, 2]),
          ['John', 5, 5, 10],
        ],
        { sheetName: 'قالب الطلبات', fileName: 'template_orders.xlsx' }
      );
    });
  });

  describe('runSpreadsheetImport', () => {
    it('errors on invalid extension', async () => {
      const file = new File([''], 'test.pdf');
      const result = await runSpreadsheetImport({
        file, dayArr: [], employees: [], apps: [], appEmployeeIds: {}, data: {}, onApplyData: vi.fn()
      });
      expect(result).toBeNull();
    });

    it('errors on empty matrix', async () => {
      const file = new File([''], 'test.xlsx');
      readExcelMatrixMock.mockResolvedValue([]);

      const result = await runSpreadsheetImport({
        file, dayArr: [], employees: [], apps: [], appEmployeeIds: {}, data: {}, onApplyData: vi.fn()
      });
      expect(result).toBeNull();
    });

    it('successfully imports valid spreadsheet', async () => {
      const file = new File([''], 'test.xlsx');
      const headers = buildOrdersIoHeaders([1, 2]);
      readExcelMatrixMock.mockResolvedValue([headers, ['John', 5, 10]]);

      vi.mocked(matchEmployeeNames).mockReturnValue({
        matched: new Map([['John', { id: 'emp1', name: 'John', similarity: 1 }]]),
        unmatched: []
      });

      vi.spyOn(spreadsheetImportModel, 'mergeImportedOrdersFromMatrixWithMapping').mockReturnValue({
        newData: { 'emp1::app1::1': 5 },
        imported: 1,
        skipped: 0,
        errors: []
      });

      const onApplyData = vi.fn();

      const result = await runSpreadsheetImport({
        file, dayArr: [1, 2], employees: [], apps: [], appEmployeeIds: {}, data: {}, onApplyData
      });

      expect(result).toBeTruthy();
      expect(result?.imported).toBe(1);
      expect(onApplyData).toHaveBeenCalledWith({ 'emp1::app1::1': 5 });
    });
  });
});
