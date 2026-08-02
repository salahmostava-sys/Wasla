/**
 * Coerces an arbitrary spreadsheet/JSON cell value into a safe string.
 *
 * Used by every import path (orders, vehicles, …) so that a single rule governs
 * how non-string cells are stringified. Objects fall back to JSON so a cell
 * never silently renders as "[object Object]"; unserialisable values (cycles)
 * degrade to an empty string rather than throwing mid-import.
 */
export const toCellText = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
};
