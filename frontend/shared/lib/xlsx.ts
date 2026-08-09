import type ExcelJS from 'exceljs';

let _cache: Promise<typeof import('exceljs')> | null = null;

/** Cached dynamic import of exceljs — resolves the same promise on repeated calls. */
export const loadExcelJS = () => {
  _cache ??= import('exceljs').catch((err) => {
    _cache = null;
    throw err;
  });
  return _cache;
};

/** Alias for backward compatibility across modules. */
export const loadXlsx = loadExcelJS;

export interface WorkbookDownloadOptions {
  sheetName: string;
  fileName: string;
}

/** Create a new ExcelJS Workbook instance. */
export async function createWorkbook(): Promise<ExcelJS.Workbook> {
  const ExcelModule = await loadExcelJS();
  const WorkbookClass = (ExcelModule.Workbook ?? (ExcelModule as unknown as { default: typeof ExcelJS }).default?.Workbook) as new () => ExcelJS.Workbook;
  return new WorkbookClass();
}

/** Trigger browser file download of an ExcelJS Workbook. */
export async function downloadWorkbook(
  workbook: ExcelJS.Workbook,
  fileName: string,
): Promise<void> {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/** Generate and download an Excel workbook from an Array of Arrays (AOA). */
export async function downloadAoaWorkbook(
  rows: unknown[][],
  { sheetName, fileName }: WorkbookDownloadOptions,
): Promise<void> {
  const workbook = await createWorkbook();
  const worksheet = workbook.addWorksheet(sheetName);
  rows.forEach((row) => {
    worksheet.addRow(row);
  });
  await downloadWorkbook(workbook, fileName);
}

/** Generate and download an Excel workbook from an Array of Objects (JSON). */
export async function downloadJsonWorkbook(
  rows: Record<string, unknown>[],
  { sheetName, fileName }: WorkbookDownloadOptions,
): Promise<void> {
  const workbook = await createWorkbook();
  const worksheet = workbook.addWorksheet(sheetName);
  if (rows.length > 0) {
    const headers = Object.keys(rows[0]);
    worksheet.addRow(headers);
    rows.forEach((row) => {
      worksheet.addRow(headers.map((h) => row[h] ?? ''));
    });
  }
  await downloadWorkbook(workbook, fileName);
}

/** Read an Excel file or buffer into an ExcelJS Workbook. */
export async function readExcelWorkbook(
  fileOrBuffer: ArrayBuffer | Uint8Array | Blob | File | Buffer,
): Promise<ExcelJS.Workbook> {
  const workbook = await createWorkbook();
  let buffer: ArrayBuffer | Buffer;
  if (typeof Blob !== 'undefined' && fileOrBuffer instanceof Blob) {
    buffer = await fileOrBuffer.arrayBuffer();
  } else if (fileOrBuffer instanceof ArrayBuffer) {
    buffer = fileOrBuffer;
  } else if (ArrayBuffer.isView(fileOrBuffer)) {
    buffer = fileOrBuffer.buffer.slice(
      fileOrBuffer.byteOffset,
      fileOrBuffer.byteOffset + fileOrBuffer.byteLength,
    ) as ArrayBuffer;
  } else if (fileOrBuffer) {
    buffer = fileOrBuffer as unknown as ArrayBuffer;
  } else {
    throw new Error('نوع البيانات غير مدعوم لقراءة الإكسل');
  }

  const loadInput = typeof Buffer !== 'undefined' && !(buffer instanceof Buffer)
    ? Buffer.from(buffer)
    : buffer;

  await workbook.xlsx.load(loadInput as unknown as ArrayBuffer);
  return workbook;
}

/** Convert an ExcelJS Worksheet into a 2D matrix (unknown[][]). */
export function worksheetToMatrix(worksheet: ExcelJS.Worksheet): unknown[][] {
  const matrix: unknown[][] = [];
  const maxRows = worksheet.rowCount;

  for (let r = 1; r <= maxRows; r++) {
    const row = worksheet.getRow(r);
    const rowValues: unknown[] = [];
    const maxCols = Math.max(worksheet.columnCount, row.cellCount);

    for (let c = 1; c <= maxCols; c++) {
      const cell = row.getCell(c);
      let val: unknown = cell.value;

      if (val !== null && val !== undefined && typeof val === 'object') {
        if ('result' in val) {
          val = (val as { result?: unknown }).result ?? '';
        } else if ('text' in val) {
          val = (val as { text?: unknown }).text ?? '';
        } else if (val instanceof Date) {
          // keep Date object as is
        } else if (Array.isArray((val as { richText?: unknown[] }).richText)) {
          val = (val as { richText: { text: string }[] }).richText
            .map((t) => t.text)
            .join('');
        } else {
          val = String(val);
        }
      }

      rowValues.push(val ?? '');
    }
    matrix.push(rowValues);
  }

  return matrix;
}

function parseCsvToMatrix(text: string): unknown[][] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) return [];
  const firstLine = lines[0];
  let delimiter = ',';
  if ((firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length) {
    delimiter = ';';
  } else if ((firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length) {
    delimiter = '\t';
  }

  return lines.map((line) =>
    line.split(delimiter).map((cell) => cell.replace(/^["']|["']$/g, '').trim())
  );
}

/** Read an Excel file or buffer and extract a sheet as a 2D matrix (unknown[][]). */
export async function readExcelMatrix(
  fileOrBuffer: ArrayBuffer | Uint8Array | Blob | File,
  sheetIndexOrName: number | string = 0,
): Promise<unknown[][]> {
  try {
    const workbook = await readExcelWorkbook(fileOrBuffer);
    let worksheet: ExcelJS.Worksheet | undefined;

    if (typeof sheetIndexOrName === 'number') {
      worksheet = workbook.worksheets[sheetIndexOrName];
    } else {
      worksheet = workbook.getWorksheet(sheetIndexOrName);
    }

    if (!worksheet) return [];
    return worksheetToMatrix(worksheet);
  } catch (err) {
    try {
      let text = '';
      if (typeof Blob !== 'undefined' && fileOrBuffer instanceof Blob) {
        text = await fileOrBuffer.text();
      } else if (fileOrBuffer instanceof ArrayBuffer) {
        text = new TextDecoder('utf-8').decode(fileOrBuffer);
      } else if (ArrayBuffer.isView(fileOrBuffer)) {
        text = new TextDecoder('utf-8').decode(fileOrBuffer);
      }
      if (text && (text.includes(',') || text.includes('\t') || text.includes(';'))) {
        return parseCsvToMatrix(text);
      }
    } catch {
      // ignore CSV fallback error and throw original error
    }
    throw err;
  }
}
