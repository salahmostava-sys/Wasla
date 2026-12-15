import type { EmployeeArabicRow } from '@modules/employees/lib/employeeArabicTemplateImport';
import { validateImportRow } from '@modules/employees/lib/employeeValidation';
import type { UploadReport, UploadLiveStats } from '@modules/employees/types/employee.types';

const loadImportModule = () => import('@modules/employees/lib/employeeArabicTemplateImport');

const trimmedName = (row: EmployeeArabicRow): string => String(row.name ?? '').trim();

type ImportIssue = { rowIndex: number; issue: string };
type ValidImportRow = { rowIndex: number; row: EmployeeArabicRow };

const emptyImportResult = (headerWarnings: number): { report: UploadReport; headerWarnings: number } => ({
  report: {
    totalProcessed: 0,
    successfulRows: 0,
    failedRows: 0,
    errors: [{ rowIndex: 1, issue: 'الملف لا يحتوي على بيانات صالحة للمعالجة' }],
  },
  headerWarnings,
});

const collectValidRows = (
  rows: EmployeeArabicRow[],
  headerErrors: string[],
): { validationErrors: ImportIssue[]; validRows: ValidImportRow[] } => {
  const validationErrors: ImportIssue[] = headerErrors.map((err) => ({ rowIndex: 1, issue: err }));
  const validRows: ValidImportRow[] = [];
  rows.forEach((row, idx) => {
    const rowIndex = idx + 2;
    const rowIssues = validateImportRow(row, rowIndex);
    if (rowIssues.length > 0) validationErrors.push(...rowIssues);
    else validRows.push({ rowIndex, row });
  });
  return { validationErrors, validRows };
};

const toProcessingErrors = (
  batch: ValidImportRow[],
  failures: Array<{ name?: string | null; error?: string | null }>,
): ImportIssue[] =>
  failures.map((failure) => {
    const failedItem = batch.find(
      (item) => String(item.row.name ?? '').trim() === (failure.name ?? '').trim(),
    );
    return {
      rowIndex: failedItem?.rowIndex ?? batch[0].rowIndex,
      issue: failure.error || 'تعذر حفظ السطر',
    };
  });

const batchLabel = (item: ValidImportRow): string => trimmedName(item.row) || `سطر ${item.rowIndex}`;

export const processBulkImportRows = async (
  buffer: ArrayBuffer,
  onProgress: (value: number) => void,
  onLiveStats: (stats: UploadLiveStats) => void,
): Promise<{ report: UploadReport; headerWarnings: number }> => {
  onProgress(10);
  const { parseEmployeeArabicWorkbook } = await loadImportModule();
  const { rows, headerErrors } = await parseEmployeeArabicWorkbook(buffer);
  if (rows.length === 0) return emptyImportResult(headerErrors.length);

  const { validationErrors, validRows } = collectValidRows(rows, headerErrors);

  onProgress(25);

  let successfulRows = 0;
  const processingErrors: ImportIssue[] = [];
  const totalToProcess = Math.max(validRows.length, 1);
  const BATCH_SIZE = 10;
  onLiveStats({ processedNames: 0, totalNames: validRows.length, currentName: '' });

  for (let batchStart = 0; batchStart < validRows.length; batchStart += BATCH_SIZE) {
    const batch = validRows.slice(batchStart, batchStart + BATCH_SIZE);
    const lastItem = batch.at(-1);
    if (!lastItem) continue;
    const currentName = batchLabel(lastItem);
    onLiveStats({ processedNames: batchStart, totalNames: validRows.length, currentName });

    const { upsertEmployeeArabicRows } = await loadImportModule();
    const { processed, failures } = await upsertEmployeeArabicRows(batch.map((item) => item.row));
    successfulRows += processed;

    processingErrors.push(...toProcessingErrors(batch, failures));

    const batchEnd = Math.min(batchStart + BATCH_SIZE, validRows.length);
    const progress = 25 + Math.round((batchEnd / totalToProcess) * 70);
    onProgress(Math.min(progress, 95));
    onLiveStats({ processedNames: batchEnd, totalNames: validRows.length, currentName });
  }

  const report: UploadReport = {
    totalProcessed: rows.length,
    successfulRows,
    failedRows: rows.length - successfulRows,
    errors: [...validationErrors, ...processingErrors],
  };

  return { report, headerWarnings: headerErrors.length };
};
