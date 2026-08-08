import * as XLSX from 'xlsx';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadAoaWorkbook, downloadJsonWorkbook, loadXlsx } from './xlsx';

vi.mock('xlsx', async (importOriginal) => ({
  ...(await importOriginal<typeof import('xlsx')>()),
  writeFile: vi.fn(),
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe('loadXlsx utility', () => {
  it('dynamically loads xlsx module and caches the promise', async () => {
    const p1 = loadXlsx();
    const p2 = loadXlsx();
    expect(p1).toBe(p2);

    const xlsx = await p1;
    expect(xlsx).toBeDefined();
    expect(xlsx.utils).toBeDefined();
  });
});

describe('workbook downloads', () => {
  it('writes matrix rows to the requested sheet and file', async () => {
    const writeFile = vi.mocked(XLSX.writeFile);

    await downloadAoaWorkbook([['الاسم', 'المبلغ'], ['أحمد', 1250]], {
      sheetName: 'السلف',
      fileName: 'advances.xlsx',
    });

    const [workbook, fileName] = writeFile.mock.calls[0];
    expect(fileName).toBe('advances.xlsx');
    expect(workbook.SheetNames).toEqual(['السلف']);
    expect(XLSX.utils.sheet_to_json(workbook.Sheets['السلف'], { header: 1 })).toEqual([
      ['الاسم', 'المبلغ'],
      ['أحمد', 1250],
    ]);
  });

  it('writes object rows with their headers intact', async () => {
    const writeFile = vi.mocked(XLSX.writeFile);

    await downloadJsonWorkbook([{ الاسم: 'أحمد', المبلغ: 1250 }], {
      sheetName: 'المالية',
      fileName: 'finance.xlsx',
    });

    const [workbook, fileName] = writeFile.mock.calls[0];
    expect(fileName).toBe('finance.xlsx');
    expect(workbook.SheetNames).toEqual(['المالية']);
    expect(XLSX.utils.sheet_to_json(workbook.Sheets['المالية'])).toEqual([{ الاسم: 'أحمد', المبلغ: 1250 }]);
  });
});
