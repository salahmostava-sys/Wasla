import { useEffect } from 'react';

/**
 * Calculates the column span start index for a cell in its row.
 */
function getCellColumnSpanIndex(row: HTMLTableRowElement, targetCell: HTMLTableCellElement): number {
  let col = 0;
  for (let i = 0; i < row.cells.length; i++) {
    const c = row.cells[i];
    if (c === targetCell) return col;
    col += c.colSpan || 1;
  }
  return col;
}

/**
 * Finds the cell in a row that corresponds to the given column span index.
 */
function findCellAtColumn(row: HTMLTableRowElement, targetCol: number): HTMLTableCellElement | null {
  if (row.cells.length === 0) return null;
  let col = 0;
  for (let i = 0; i < row.cells.length; i++) {
    const c = row.cells[i];
    const span = c.colSpan || 1;
    if (targetCol >= col && targetCol < col + span) {
      return c;
    }
    col += span;
  }
  return row.cells[row.cells.length - 1] || null;
}

/**
 * Returns all visible rows in the table.
 */
function getVisibleRows(table: HTMLTableElement): HTMLTableRowElement[] {
  return Array.from(table.rows).filter((r) => {
    return !(r.hidden || r.style.display === 'none') && !r.classList.contains('hidden');
  });
}

/**
 * Focuses a target cell or its primary interactive child.
 */
function focusCell(cell: HTMLTableCellElement) {
  const input = cell.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])'
  );
  if (input) {
    input.focus();
    if (input instanceof HTMLInputElement && (input.type === 'text' || input.type === 'number' || input.type === 'search')) {
      input.select();
    }
  } else {
    cell.tabIndex = -1;
    cell.focus();
  }
  cell.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
}

function shouldIgnoreKeyNavigation(event: KeyboardEvent, activeEl: HTMLElement, table: HTMLTableElement): boolean {
  if (event.defaultPrevented || table.hasAttribute('data-custom-keyboard-nav')) return true;
  if (isExpandedOrCombobox(activeEl)) return true;
  return isKeyReservedByField(event.key, activeEl);
}

function isExpandedOrCombobox(el: HTMLElement): boolean {
  return el.getAttribute('aria-expanded') === 'true' || el.getAttribute('role') === 'combobox';
}

/** Text fields keep the arrows they use for caret movement (all four for a textarea). */
const HORIZONTAL_ARROWS: ReadonlySet<string> = new Set(['ArrowLeft', 'ArrowRight']);
const VERTICAL_ARROWS: ReadonlySet<string> = new Set(['ArrowUp', 'ArrowDown']);

function isKeyReservedByField(key: string, el: HTMLElement): boolean {
  if (el instanceof HTMLTextAreaElement) return HORIZONTAL_ARROWS.has(key) || VERTICAL_ARROWS.has(key);
  return el instanceof HTMLInputElement && HORIZONTAL_ARROWS.has(key);
}

function computeTargetCoordinates({
  key,
  isInput,
  isRTL,
  currentRowIndex,
  currentColIndex,
  totalRows,
}: {
  key: string;
  isInput: boolean;
  isRTL: boolean;
  currentRowIndex: number;
  currentColIndex: number;
  totalRows: number;
}): { targetRow: number; targetCol: number } {
  if (key === 'ArrowUp') {
    return { targetRow: Math.max(0, currentRowIndex - 1), targetCol: currentColIndex };
  }
  if (key === 'ArrowDown' || (isInput && key === 'Enter')) {
    return { targetRow: Math.min(totalRows - 1, currentRowIndex + 1), targetCol: currentColIndex };
  }
  if (key === 'ArrowLeft') {
    return { targetRow: currentRowIndex, targetCol: isRTL ? currentColIndex + 1 : currentColIndex - 1 };
  }
  if (key === 'ArrowRight') {
    return { targetRow: currentRowIndex, targetCol: isRTL ? currentColIndex - 1 : currentColIndex + 1 };
  }
  return { targetRow: Math.min(totalRows - 1, currentRowIndex + 1), targetCol: currentColIndex };
}

/**
 * Provides global arrow key navigation (Up, Down, Left, Right, Enter) across
 * all HTML tables in the application.
 */
export function GlobalTableKeyboardNavigation() {
  useEffect(() => {
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      if (target.closest('input, textarea, select, a, button, [role="button"], [role="menuitem"], [role="dialog"]')) {
        return;
      }

      const cell = target.closest<HTMLTableCellElement>('td, th');
      if (!cell) return;

      const table = cell.closest<HTMLTableElement>('table');
      if (!table) return;

      cell.tabIndex = -1;
      cell.focus({ preventScroll: true });
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(key)) return;

      const activeEl = document.activeElement as HTMLElement | null;
      if (!activeEl) return;

      const currentCell = activeEl.closest<HTMLTableCellElement>('td, th');
      if (!currentCell) return;

      const table = currentCell.closest<HTMLTableElement>('table');
      if (!table || shouldIgnoreKeyNavigation(event, activeEl, table)) return;

      const currentRow = currentCell.closest<HTMLTableRowElement>('tr');
      if (!currentRow) return;

      const visibleRows = getVisibleRows(table);
      const currentRowIndex = visibleRows.indexOf(currentRow);
      if (currentRowIndex === -1) return;

      const isInput = activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement;
      if (key === 'Enter' && !isInput) {
        const action = currentCell.querySelector<HTMLElement>('button, a, [role="button"]');
        if (action) {
          event.preventDefault();
          action.click();
          return;
        }
      }

      const isRTL =
        document.documentElement.dir === 'rtl' ||
        document.body.dir === 'rtl' ||
        table.getAttribute('dir') === 'rtl' ||
        !!currentCell.closest('[dir="rtl"]');

      const { targetRow: targetRowIndex, targetCol: targetColIndex } = computeTargetCoordinates({
        key,
        isInput,
        isRTL,
        currentRowIndex,
        currentColIndex: getCellColumnSpanIndex(currentRow, currentCell),
        totalRows: visibleRows.length,
      });

      if (targetRowIndex === currentRowIndex && targetColIndex === getCellColumnSpanIndex(currentRow, currentCell)) {
        return;
      }

      const targetRow = visibleRows[targetRowIndex];
      if (!targetRow) return;

      const targetCell = findCellAtColumn(targetRow, targetColIndex);
      if (!targetCell || targetCell === currentCell) return;

      event.preventDefault();
      focusCell(targetCell);
    };

    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return null;
}
