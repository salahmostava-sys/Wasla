import { useEffect } from 'react';
import { tl } from '@app/i18n/literals';

const ACTION_HEADER = /^(إجراءات|الاجراءات|actions?|select|اختيار)$/i;
const collator = new Intl.Collator('ar', { numeric: true, sensitivity: 'base' });

function hasPageSorter(table: HTMLTableElement | null): boolean {
  return Boolean(table?.hasAttribute('data-sort-managed') || table?.querySelector('th[aria-sort]:not([data-global-sort-initialized])'));
}

function hasSortableLabel(text: string | null): boolean {
  const label = text?.trim() ?? '';
  return Boolean(label) && !ACTION_HEADER.test(label);
}

function isSortableHeader(header: HTMLTableCellElement): boolean {
  return !hasPageSorter(header.closest('table'))
    && !header.hasAttribute('data-no-sort')
    && !header.querySelector('input, select, button')
    && hasSortableLabel(header.textContent);
}

function comparableCellValue(cell: HTMLTableCellElement): string | number {
  const text = cell.textContent?.trim() ?? '';
  const numeric = Number(text.replace(/[^٠-٩\d.-]/g, '').replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))));
  if (text && Number.isFinite(numeric) && /[\d٠-٩]/.test(text)) return numeric;
  const timestamp = Date.parse(text);
  return Number.isNaN(timestamp) ? text : timestamp;
}

function invalidateSort(table: HTMLTableElement) {
  table.tHead?.querySelectorAll<HTMLTableCellElement>('th[data-global-sort-initialized]').forEach(header => {
    delete header.dataset.globalSortDirection;
    header.setAttribute('aria-sort', 'none');
    header.title = tl('اضغط للفرز');
  });
}

/** Adds keyboard-accessible sorting to legacy `data-table` markup that has no page-owned sorter yet. */
export function GlobalDataTableSorting() {
  useEffect(() => {
    const initialize = () => {
      document.querySelectorAll<HTMLTableCellElement>('table.data-table thead th').forEach((header) => {
        if (!isSortableHeader(header) || header.hasAttribute('data-global-sort-initialized')) return;
        header.dataset.globalSortInitialized = 'true';
        header.tabIndex = 0;
        header.setAttribute('aria-sort', 'none');
        header.title = tl('اضغط للفرز');
      });
    };
    const handleMutations = (records: MutationRecord[]) => {
      if (!records.length) return;
      const changedTables = new Set<HTMLTableElement>();
      records.forEach(record => {
        const element = record.target instanceof Element ? record.target : record.target.parentElement;
        const table = element?.closest('tbody')?.closest<HTMLTableElement>('table.data-table');
        if (table) changedTables.add(table);
      });
      changedTables.forEach(invalidateSort);
      initialize();
    };
    const observer = new MutationObserver(handleMutations);
    const observe = () => observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    const sort = (header: HTMLTableCellElement) => {
      if (!isSortableHeader(header)) return;
      handleMutations(observer.takeRecords());
      const row = header.parentElement as HTMLTableRowElement | null;
      const table = header.closest<HTMLTableElement>('table.data-table');
      const body = table?.tBodies.item(0);
      if (!row || !table || !body) return;
      const index = Array.from(row.cells).indexOf(header);
      if (index < 0) return;
      const nextDirection = header.dataset.globalSortDirection === 'asc' ? 'desc' : 'asc';
      Array.from(row.cells).forEach((cell: HTMLTableCellElement) => {
        if (cell !== header && cell.hasAttribute('data-global-sort-initialized')) {
          delete cell.dataset.globalSortDirection;
          cell.setAttribute('aria-sort', 'none');
          cell.title = tl('اضغط للفرز');
        }
      });
      header.dataset.globalSortDirection = nextDirection;
      header.setAttribute('aria-sort', nextDirection === 'asc' ? 'ascending' : 'descending');
      header.title = nextDirection === 'asc' ? tl('فرز تصاعدي') : tl('فرز تنازلي');

      const rows = Array.from(body.rows).filter((candidate: HTMLTableRowElement) => candidate.cells.length > index && !candidate.querySelector('[colspan]'));
      rows.sort((a, b) => {
        const aValue = comparableCellValue(a.cells[index]);
        const bValue = comparableCellValue(b.cells[index]);
        const compare = typeof aValue === 'number' && typeof bValue === 'number'
          ? aValue - bValue
          : collator.compare(String(aValue), String(bValue));
        return nextDirection === 'asc' ? compare : -compare;
      });
      // Observe data updates, but do not invalidate the sort for our own row moves.
      observer.disconnect();
      try {
        rows.forEach((candidate) => body.append(candidate));
      } finally {
        observe();
      }
    };

    const onClick = (event: MouseEvent) => {
      const header = (event.target as Element | null)?.closest<HTMLTableCellElement>('table.data-table thead th');
      if (header) sort(header);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const header = (event.target as Element | null)?.closest<HTMLTableCellElement>('table.data-table thead th');
      if (!header || !isSortableHeader(header)) return;
      event.preventDefault();
      sort(header);
    };

    initialize();
    observe();
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      observer.disconnect();
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return null;
}
