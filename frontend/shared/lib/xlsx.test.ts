import { describe, expect, it, vi } from 'vitest';
import {
  createWorkbook,
  downloadAoaWorkbook,
  downloadJsonWorkbook,
  loadExcelJS,
  loadXlsx,
  readExcelMatrix,
  worksheetToMatrix,
} from './xlsx';

describe('loadExcelJS utility', () => {
  it('dynamically loads exceljs module and caches the promise', async () => {
    const p1 = loadExcelJS();
    const p2 = loadExcelJS();
    expect(p1).toBe(p2);

    const exceljs = await p1;
    expect(exceljs).toBeDefined();
    expect(loadXlsx).toBe(loadExcelJS);
  });
});

describe('createWorkbook & worksheetToMatrix', () => {
  it('creates a workbook and converts worksheets to matrix', async () => {
    const wb = await createWorkbook();
    const ws = wb.addWorksheet('اختبار');
    ws.addRow(['الاسم', 'المبلغ']);
    ws.addRow(['أحمد', 1250]);

    const matrix = worksheetToMatrix(ws);
    expect(matrix).toEqual([
      ['الاسم', 'المبلغ'],
      ['أحمد', 1250],
    ]);
  });
});

describe('workbook downloads', () => {
  it('triggers download for AOA workbook', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await downloadAoaWorkbook([['الاسم', 'المبلغ'], ['أحمد', 1250]], {
      sheetName: 'السلف',
      fileName: 'advances.xlsx',
    });

    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it('triggers download for JSON workbook', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await downloadJsonWorkbook([{ الاسم: 'أحمد', المبلغ: 1250 }], {
      sheetName: 'المالية',
      fileName: 'finance.xlsx',
    });

    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
  });
});

describe('readExcelMatrix', () => {
  it('reads a workbook buffer and returns a matrix', async () => {
    const wb = await createWorkbook();
    const ws = wb.addWorksheet('بيانات');
    ws.addRow(['الكود', 'القيمة']);
    ws.addRow(['A1', 500]);

    const buffer = await wb.xlsx.writeBuffer();
    const matrix = await readExcelMatrix(buffer);

    expect(matrix).toEqual([
      ['الكود', 'القيمة'],
      ['A1', 500],
    ]);
  });
});
