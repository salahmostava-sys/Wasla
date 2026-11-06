/**
 * One key per piece of month data, shared by every orders tab (grid, app report,
 * month summary). The tabs used to keep their own copies under `spreadsheet` /
 * `summary` / `monthTargets` keys, so switching tabs re-downloaded the same
 * month. Per-tab shaping belongs in `select`, never in a different key.
 */
export const ordersQueryKeys = (uid: string) => ({
  base: (year: number, month: number) =>
    ['orders', uid, 'base-data', year, month] as const,
  monthRaw: (year: number, month: number) =>
    ['orders', uid, 'month-raw', year, month] as const,
  monthLock: (year: number, month: number) =>
    ['orders', uid, 'month-lock', year, month] as const,
  monthTargets: (year: number, month: number) =>
    ['orders', uid, 'month-targets', year, month] as const,
});
