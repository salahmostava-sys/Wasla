let _cache: Promise<typeof import('xlsx')> | null = null;
/** Cached dynamic import — resolves the same promise on repeated calls. */
export const loadXlsx = () => {
  _cache ??= import('xlsx').catch((err) => {
    _cache = null;
    throw err;
  });
  return _cache;
};

interface WorkbookDownloadOptions {
  sheetName: string;
  fileName: string;
}

async function downloadWorksheet(
  XLSX: Awaited<ReturnType<typeof loadXlsx>>,
  worksheet: import('xlsx').WorkSheet,
  { sheetName, fileName }: WorkbookDownloadOptions,
) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, fileName);
}

export async function downloadAoaWorkbook(
  rows: unknown[][],
  options: WorkbookDownloadOptions,
) {
  const XLSX = await loadXlsx();
  await downloadWorksheet(XLSX, XLSX.utils.aoa_to_sheet(rows), options);
}

export async function downloadJsonWorkbook(
  rows: Record<string, unknown>[],
  options: WorkbookDownloadOptions,
) {
  const XLSX = await loadXlsx();
  await downloadWorksheet(XLSX, XLSX.utils.json_to_sheet(rows), options);
}
