const HOURS_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** 7.5 → "7.5", 260 → "260", 1234.25 → "1,234.25" — Latin digits, like the rest of the grids. */
export function formatHours(hours: number): string {
  return HOURS_FORMAT.format(hours);
}
