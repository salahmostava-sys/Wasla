export const ordersQueryKeys = (uid: string) => ({
  spreadsheetBase: (year: number, month: number) =>
    ['orders', uid, 'spreadsheet', 'base-data', year, month] as const,
  spreadsheetMonthRaw: (year: number, month: number) =>
    ['orders', uid, 'spreadsheet', 'month-raw', year, month] as const,
  spreadsheetMonthLock: (year: number, month: number) =>
    ['orders', uid, 'spreadsheet', 'month-lock', year, month] as const,
  summaryBase: (year: number, month: number) =>
    ['orders', uid, 'summary', 'base-data', year, month] as const,
  summaryTargets: (year: number, month: number) => ['orders', uid, 'summary', 'targets', year, month] as const,
  summaryMonthLock: (year: number, month: number) =>
    ['orders', uid, 'summary', 'month-lock', year, month] as const,
  summaryMonthRaw: (year: number, month: number) =>
    ['orders', uid, 'summary', 'month-raw', year, month] as const,
});
