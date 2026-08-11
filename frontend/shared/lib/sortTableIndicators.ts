/**
 * Table sort column indicators — avoids nested ternaries in JSX (Sonar maintainability).
 */
export function sortArrowGlyph(activeSortKey: string, columnKey: string, dir: 'asc' | 'desc'): string {
  if (activeSortKey !== columnKey) return '';
  return dir === 'asc' ? '↑' : '↓';
}

/**
 * Cycle through sort states: asc → desc → none.
 * Returns the next [sortField, sortDir] pair.
 */
export function cycleSortState(
  currentField: string | null,
  currentDir: 'asc' | 'desc' | null,
  clickedField: string,
): { sortField: string | null; sortDir: 'asc' | 'desc' | null } {
  if (currentField !== clickedField) {
    return { sortField: clickedField, sortDir: 'asc' };
  }
  if (currentDir === 'asc') return { sortField: clickedField, sortDir: 'desc' };
  if (currentDir === 'desc') return { sortField: null, sortDir: null };
  return { sortField: clickedField, sortDir: 'asc' };
}

/** Same as sortArrowGlyph but shows `neutral` when the column is not the active sort key. */
export function sortArrowOrNeutral(
  activeSortKey: string,
  columnKey: string,
  dir: 'asc' | 'desc',
  neutral: string
): string {
  if (activeSortKey !== columnKey) return neutral;
  return dir === 'asc' ? '↑' : '↓';
}

export type TableSortDirection = 'asc' | 'desc';

/** Stable, locale-aware sorting for table rows after filters are applied. */
export function sortTableRows<T>(
  rows: readonly T[],
  direction: TableSortDirection,
  getValue: (row: T) => string | number | Date | null | undefined,
): T[] {
  const collator = new Intl.Collator('ar', { numeric: true, sensitivity: 'base' });
  const factor = direction === 'asc' ? 1 : -1;

  return rows.map((row, index) => ({ row, index })).sort((left, right) => {
    const a = getValue(left.row);
    const b = getValue(right.row);
    if (a == null && b == null) return left.index - right.index;
    if (a == null) return 1;
    if (b == null) return -1;
    const aValue = a instanceof Date ? a.getTime() : a;
    const bValue = b instanceof Date ? b.getTime() : b;
    const comparison = typeof aValue === 'number' && typeof bValue === 'number'
      ? aValue - bValue
      : collator.compare(String(aValue), String(bValue));
    return comparison === 0 ? left.index - right.index : comparison * factor;
  }).map(({ row }) => row);
}
