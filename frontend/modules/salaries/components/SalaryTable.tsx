/**
 * SalaryTable — Virtualized salary table.
 *
 * Uses @tanstack/react-virtual to render only visible rows (~15-20 at a time),
 * instead of all rows at once. This reduces DOM nodes from 1200+ to ~150-200.
 *
 * ── What stays the same ──────────────────────────────────────────────────────
 * - Sticky columns (رقم, اسم, مسمى, هوية) — implemented via CSS position:sticky
 * - Totals footer row — rendered outside the virtual list, always visible
 * - All cell editing, approve, mark-paid, payslip actions
 * - PDF/print export — reads from `filtered` array directly (not DOM)
 * - Sorting, filtering — unchanged (handled by parent)
 *
 * ── What changes ─────────────────────────────────────────────────────────────
 * - tbody uses a fixed total height with absolutely positioned rows
 * - Only rows within the scroll viewport are in the DOM
 * - Ctrl+F browser search won't find off-screen rows (acceptable trade-off)
 */
import type React from 'react';
import { useTranslation } from 'react-i18next';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, memo, useCallback } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Inbox, Search } from 'lucide-react';
import { isCustomColumnAddition, isCustomColumnDeduction } from '@shared/lib/customColumns';
import { SalaryTableHeader } from '@modules/salaries/components/SalaryTableHeader';
import { SalaryTableFooter } from '@modules/salaries/components/SalaryTableFooter';
import { type SalaryCustomColumn, type SalaryTableTotals } from '@modules/salaries/components/salaryTableLayout';
import { buildSalaryTableColumns, customSalaryColumnId, getSalaryStickyOffsets, platformSalaryColumnId } from '@modules/salaries/lib/salaryTableColumns';
import { getSalaryRowActivityTotals } from '@modules/salaries/lib/salaryUtils';
import { Skeleton } from '@shared/components/ui/skeleton';
import { SalaryTableProps, SalaryRowCells } from '@modules/salaries/components/SalaryRowCells';

// ── Style constants ───────────────────────────────────────────────────────────
/** Compact height of each row in pixels (40px) allowing 20-30 rows visible at once */
const ROW_HEIGHT = 40;

function handleZoomShortcut(
  e: React.KeyboardEvent<HTMLTableElement>,
  zoomLevel: number | undefined,
  onZoomChange?: (zoom: number) => void
): boolean {
  if (!e.ctrlKey && !e.metaKey) return false;
  if (e.key === '-' || e.key === '_') {
    e.preventDefault();
    onZoomChange?.(Math.max(65, (zoomLevel ?? 80) - 5));
    return true;
  }
  if (e.key === '+' || e.key === '=') {
    e.preventDefault();
    onZoomChange?.(Math.min(125, (zoomLevel ?? 80) + 5));
    return true;
  }
  if (e.key === '0') {
    e.preventDefault();
    onZoomChange?.(80);
    return true;
  }
  return false;
}

function computeSalaryNavTarget({
  key,
  isInput,
  isRTL,
  currentRow,
  currentCol,
  totalRows,
}: {
  key: string;
  isInput: boolean;
  isRTL: boolean;
  currentRow: number;
  currentCol: number;
  totalRows: number;
}): { targetRow: number; targetCol: number } {
  if (key === 'ArrowUp') {
    return { targetRow: Math.max(0, currentRow - 1), targetCol: currentCol };
  }
  if (key === 'ArrowDown' || (isInput && key === 'Enter')) {
    return { targetRow: Math.min(totalRows - 1, currentRow + 1), targetCol: currentCol };
  }
  if (key === 'ArrowLeft') {
    return { targetRow: currentRow, targetCol: isRTL ? currentCol + 1 : currentCol - 1 };
  }
  if (key === 'ArrowRight') {
    return { targetRow: currentRow, targetCol: isRTL ? currentCol - 1 : currentCol + 1 };
  }
  return { targetRow: currentRow, targetCol: currentCol };
}

// ── Main component ────────────────────────────────────────────────────────────
export const SalaryTable = memo(function SalaryTable(props: Readonly<SalaryTableProps>) {
  const { t } = useTranslation();
  const {
    loadingData, rows, filtered, computeRow, platforms, platformColors,
    appCustomColumns, empPlatformScheme, sortField, sortDir, handleSort,
    updateRow, updatePlatformOrders, approveRow, unapproveRow, pendingRowOperations,
    approveAllPending, markAsPaid, editingCell, setEditingCell, setPayslipRow,
    telegramDeliveryStatusByEmployee,
    persistEmployeePaymentMethod, employeeFieldSaving,
    openEmployeeDetail,
    isRTL,
    columnDefinitions,
    visibleColumnIds: providedVisibleColumnIds,
    zoomLevel = 80,
    onZoomChange,
  } = props;

  // ── Scroll container ref — required by useVirtualizer ─────────────────────
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  // Height of the page's own scroller: once the cards have scrolled away the table
  // fills exactly that, whatever the header above it measures on this breakpoint.
  const [pageViewportHeight, setPageViewportHeight] = useState<number | null>(null);

  // ── Scroll hand-off: page first, then table ───────────────────────────────
  // The table scrolls inside its own box, so a wheel over it would never move the
  // cards above it. Scrolling down first consumes the page scroll until the table
  // reaches the top of the viewport (header docked), and only then scrolls rows —
  // giving the rows the whole screen. Scrolling back up chains to the page natively
  // once the table is at its first row.
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return undefined;

    const findPageScroller = (): HTMLElement | null => {
      for (let el = container.parentElement; el; el = el.parentElement) {
        const { overflowY } = getComputedStyle(el);
        if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) return el;
      }
      return null;
    };

    const scroller = findPageScroller();
    let observer: ResizeObserver | undefined;
    if (scroller) {
      setPageViewportHeight(scroller.clientHeight);
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(() => setPageViewportHeight(scroller.clientHeight));
        observer.observe(scroller);
      }
    }

    const onWheel = (event: WheelEvent) => {
      if (event.deltaY <= 0 || event.ctrlKey || event.shiftKey) return;
      const scroller = findPageScroller();
      if (!scroller) return;

      const remaining = container.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      if (remaining <= 1) return;

      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      const before = scroller.scrollTop;
      scroller.scrollTop = before + Math.min(delta, remaining);
      const moved = scroller.scrollTop - before;
      if (moved <= 0) return;

      event.preventDefault();
      if (delta > moved) container.scrollTop += delta - moved;
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', onWheel);
      observer?.disconnect();
    };
  }, []);

  // ── Stable callbacks for SalaryRowCells.memo ─────────────────────────────
  // React.memo only skips re-renders when ALL props are reference-equal.
  //
  // FIX W5: handleSort MUST NOT be frozen — it closes over sortField/sortDir
  // state and needs a fresh reference on every render to see current state.
  // Freezing it caused sort clicks to operate on stale sortField/sortDir values.
  // handleSort is passed only to the header <th> elements, not to SalaryRowCells,
  // so it does NOT affect memo effectiveness.
  //
  // FIX W6: the original useCallback(fn, []) pattern froze callbacks at mount,
  // causing stale closures when rows/selectedMonth/user changed. Now we use a
  // ref-forwarding pattern: the ref always holds the latest function, while the
  // stable wrapper has a fixed identity for React.memo.
  const setEditingCellRef = useRef(setEditingCell);
  const setPayslipRowRef = useRef(setPayslipRow);
  const updateRowRef = useRef(updateRow);
  const updatePlatformOrdersRef = useRef(updatePlatformOrders);
  const openEmployeeDetailRef = useRef(openEmployeeDetail);
  const persistPaymentRef = useRef(persistEmployeePaymentMethod);
  const approveRowRef = useRef(approveRow);
  const unapproveRowRef = useRef(unapproveRow);
  const markAsPaidRef = useRef(markAsPaid);

  useLayoutEffect(() => {
    setEditingCellRef.current = setEditingCell;
    setPayslipRowRef.current = setPayslipRow;
    updateRowRef.current = updateRow;
    updatePlatformOrdersRef.current = updatePlatformOrders;
    openEmployeeDetailRef.current = openEmployeeDetail;
    persistPaymentRef.current = persistEmployeePaymentMethod;
    approveRowRef.current = approveRow;
    unapproveRowRef.current = unapproveRow;
    markAsPaidRef.current = markAsPaid;
  });

  const stableSetEditingCell = useCallback((...args: Parameters<typeof setEditingCell>) => setEditingCellRef.current(...args), []);
  const stableSetPayslipRow = useCallback((...args: Parameters<typeof setPayslipRow>) => setPayslipRowRef.current(...args), []);
  const stableUpdateRow = useCallback((...args: Parameters<typeof updateRow>) => updateRowRef.current(...args), []);
  const stableUpdatePlatformOrders = useCallback((...args: Parameters<typeof updatePlatformOrders>) => updatePlatformOrdersRef.current(...args), []);
  const stableOpenEmployeeDetail = useCallback((...args: Parameters<typeof openEmployeeDetail>) => openEmployeeDetailRef.current(...args), []);
  const stablePersistPayment = useCallback((...args: Parameters<typeof persistEmployeePaymentMethod>) => persistPaymentRef.current(...args), []);
  const stableApproveRow = useCallback((...args: Parameters<typeof approveRow>) => approveRowRef.current(...args), []);
  const stableUnapproveRow = useCallback((...args: Parameters<typeof unapproveRow>) => unapproveRowRef.current(...args), []);
  const stableMarkAsPaid = useCallback((...args: Parameters<typeof markAsPaid>) => markAsPaidRef.current(...args), []);

  // ── Custom columns ────────────────────────────────────────────────────────
  const allCustomCols = useMemo(() => {
    const cols: SalaryCustomColumn[] = [];
    platforms.forEach(p => {
      (appCustomColumns[p] || []).forEach(col => {
        cols.push({
          appName: p,
          key: col.key,
          label: col.label,
          fullKey: `${p}___${col.key}`,
          columnType: col.column_type ?? 'deduction',
        });
      });
    });
    return cols;
  }, [platforms, appCustomColumns]);
  const effectiveColumnDefinitions = useMemo(
    () => columnDefinitions ?? buildSalaryTableColumns(platforms, appCustomColumns),
    [columnDefinitions, platforms, appCustomColumns],
  );
  const visibleColumnIds = useMemo(
    () => providedVisibleColumnIds ?? new Set(effectiveColumnDefinitions.map((column) => column.id)),
    [providedVisibleColumnIds, effectiveColumnDefinitions],
  );
  const visiblePlatforms = useMemo(
    () => platforms.filter((platform) => visibleColumnIds.has(platformSalaryColumnId(platform))),
    [platforms, visibleColumnIds],
  );
  const visibleCustomCols = useMemo(
    () => allCustomCols.filter((column) => visibleColumnIds.has(customSalaryColumnId(column.fullKey))),
    [allCustomCols, visibleColumnIds],
  );
  const additionCustomCols = useMemo(
    () => visibleCustomCols.filter((col) => isCustomColumnAddition(col.columnType)),
    [visibleCustomCols],
  );
  const deductionCustomCols = useMemo(
    () => visibleCustomCols.filter((col) => isCustomColumnDeduction(col.columnType)),
    [visibleCustomCols],
  );
  const stickyOffsets = useMemo(() => getSalaryStickyOffsets(visibleColumnIds), [visibleColumnIds]);

  // ── Precompute all row results once — shared between virtual rows and totals ──
  // Avoids calling computeRow twice per row (once in the map, once in reduce).
  const computedRows = useMemo(
    () => new Map(filtered.map((r) => [r.id, computeRow(r)])),
    [filtered, computeRow],
  );

  // ── Totals (computed from all filtered rows, not just visible ones) ────────
  const totals = useMemo(() => filtered.reduce<SalaryTableTotals>((acc, r) => {
    const c = computedRows.get(r.id);
    const activityTotals = getSalaryRowActivityTotals(r);
    platforms.forEach(p => {
      acc.platformOrders[p] = (acc.platformOrders[p] || 0) + (r.platformMetrics[p]?.ordersCount || 0);
      acc.platformShiftDays[p] = (acc.platformShiftDays[p] || 0) + (r.platformMetrics[p]?.shiftDays || 0);
      acc.platformSalariesTotals[p] = (acc.platformSalariesTotals[p] || 0) + (r.platformSalaries[p] || 0);
    });
    // Accumulate custom column deduction totals here — avoids per-column reduce in footer JSX
    Object.keys(r.customDeductions || {}).forEach(key => {
      acc.customColTotals[key] = (acc.customColTotals[key] || 0) + (r.customDeductions?.[key] || 0);
    });
    Object.keys(r.customAdditions || {}).forEach(key => {
      acc.customColTotals[key] = (acc.customColTotals[key] || 0) + (r.customAdditions?.[key] || 0);
    });
    acc.totalOrders += activityTotals.orders;
    acc.totalShiftDays += activityTotals.shiftDays;
    acc.platformSalaries += c?.totalPlatformSalary || 0;
    acc.platformIncome += r.platformIncome;
    acc.workDaysSum += r.workDays;
    acc.fuelCost += r.fuelCost;
    acc.kilometers += r.kilometers;
    acc.incentives += r.incentives;
    acc.sickAllowance += r.sickAllowance;
    acc.totalAdditions += c?.totalAdditions || 0;
    acc.totalWithSalary += c?.totalWithSalary || 0;
    acc.advance += r.advanceDeduction;
    acc.externalDed += r.externalDeduction;
    acc.violations += r.violations;
    acc.totalDed += c?.totalDeductions || 0;
    acc.net += c?.netSalary || 0;
    acc.transfer += r.transfer;
    acc.remaining += c?.remaining || 0;
    return acc;
  }, {
    platformOrders: {},
    platformShiftDays: {},
    platformSalariesTotals: {},
    customColTotals: {},
    totalOrders: 0, totalShiftDays: 0,
    platformSalaries: 0, platformIncome: 0, workDaysSum: 0, fuelCost: 0, kilometers: 0,
    incentives: 0, sickAllowance: 0,
    totalAdditions: 0, totalWithSalary: 0,
    advance: 0, externalDed: 0, violations: 0,
    totalDed: 0, net: 0, transfer: 0, remaining: 0,
  }), [filtered, computedRows, platforms]);

  // ── Virtual rows — only renders rows visible in the scroll container ───────
  const rowVirtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 5,           // 5 rows above/below — enough for smooth scroll, less DOM work
  });

  const virtualRows = rowVirtualizer.getVirtualItems();
  const totalVirtualHeight = rowVirtualizer.getTotalSize();

  // ── Arrow key navigation & Zoom shortcuts ────────────────────────────────
  const handleTableKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTableElement>) => {
      if (handleZoomShortcut(e, zoomLevel, onZoomChange)) return;

      const key = e.key;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(key)) return;

      const activeEl = document.activeElement;
      const currentTd = activeEl?.closest('td[data-row]');
      if (!currentTd) return;

      const rowStr = currentTd.getAttribute('data-row');
      const colStr = currentTd.getAttribute('data-col');
      if (rowStr === null || colStr === null) return;

      const currentRow = Number.parseInt(rowStr, 10);
      const currentCol = Number.parseInt(colStr, 10);
      const isInput = activeEl instanceof HTMLInputElement;

      // In input, allow left/right arrows for normal text cursor navigation
      if (isInput && (key === 'ArrowLeft' || key === 'ArrowRight')) {
        return;
      }

      if (key === 'Enter' && !isInput) {
        const editTrigger =
          currentTd.querySelector<HTMLElement>('[role="button"]') ||
          currentTd.querySelector<HTMLElement>('input') ||
          currentTd.querySelector<HTMLElement>('button');
        if (editTrigger) {
          editTrigger.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
          editTrigger.focus();
        }
        return;
      }

      const { targetRow, targetCol } = computeSalaryNavTarget({
        key,
        isInput,
        isRTL,
        currentRow,
        currentCol,
        totalRows: filtered.length,
      });

      if (targetRow === currentRow && targetCol === currentCol) return;

      e.preventDefault();

      if (isInput) {
        activeEl.blur();
      }

      // If vertical navigation moves outside current viewport, scroll virtualizer
      if (targetRow !== currentRow) {
        rowVirtualizer.scrollToIndex(targetRow, { align: 'auto' });
      }

      requestAnimationFrame(() => {
        const targetTd = scrollContainerRef.current?.querySelector<HTMLElement>(
          `td[data-row="${targetRow}"][data-col="${targetCol}"]`
        );
        if (targetTd) {
          targetTd.focus();
        }
      });
    },
    [filtered.length, isRTL, onZoomChange, rowVirtualizer, zoomLevel]
  );

  // ── Empty / loading states ────────────────────────────────────────────────
  if (loadingData) {
    // Skeleton — shows column structure while loading so the page doesn't feel empty
    return (
      <div className="shadow-card bg-card overflow-hidden rounded-lg">
        <div className="flex items-center gap-3 px-6 py-4 border-b border-border/40">
          <Skeleton className="h-3 w-32 rounded bg-muted" />
          <Skeleton className="h-3 w-24 rounded bg-muted" />
          <Skeleton className="h-3 w-20 rounded bg-muted" />
        </div>
        <div className="divide-y divide-border/30">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-6 py-3">
              <Skeleton className="h-3 w-6 rounded bg-muted/60" />
              <Skeleton className="h-3 w-28 rounded bg-muted/60" />
              <Skeleton className="h-3 w-20 rounded bg-muted/50" />
              <Skeleton className="h-3 w-16 rounded bg-muted/50" />
              <Skeleton className="h-3 w-16 rounded bg-muted/40 flex-1" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // rows = local state that persists across month switches.
  // Use filtered.length (not rows.length) to detect truly empty data,
  // because rows may still hold the previous month's data while new month loads.
  if (!loadingData && filtered.length === 0) {
    const isEmpty = rows.length === 0;
    return (
      <div className="shadow-card bg-card h-48 flex flex-col items-center justify-center gap-2 text-muted-foreground rounded-lg">
        {isEmpty ? <Inbox size={28} className="opacity-60" aria-hidden /> : <Search size={28} className="opacity-60" aria-hidden />}
        <p className="text-sm">
          {t(isEmpty ? 'salaryNoActiveEmployees' : 'salaryNoMatchingRows')}
        </p>
      </div>
    );
  }

  const effectiveZoom = (zoomLevel ?? 80) / 100;

  return (
    <div
      className="salary-table-surface overflow-hidden border border-border bg-card shadow-card transition-shadow duration-150"
      style={{
        zoom: effectiveZoom,
      }}
    >
      {/* Scroll container — useVirtualizer reads its scrollTop */}
      {/* contain:layout paint — isolates repaints without breaking sticky positioning */}
      <div
        ref={scrollContainerRef}
        className="salary-table-scroll-container overflow-auto custom-scrollbar"
        style={{
          // Fills the page's scroller once the cards have scrolled away.
          maxHeight: pageViewportHeight
            ? `${pageViewportHeight / effectiveZoom}px`
            : `calc((100dvh - 56px) / ${effectiveZoom})`,
          minHeight: '520px',
          contain: 'layout paint',
        }}
      >
        <table
          className="salary-table border-collapse w-max min-w-max"
          data-custom-keyboard-nav="true"
          onKeyDown={handleTableKeyDown}
        >
          <SalaryTableHeader
            platforms={platforms}
            platformColors={platformColors}
            customColumns={allCustomCols}
            visibleColumnIds={visibleColumnIds}
            sortField={sortField}
            sortDir={sortDir}
            onSort={handleSort}
          />

          {/* ── Virtualized tbody ── */}
          {/* paddingTop/Bottom technique: rows stay in flow (no absolute positioning),
              so position:sticky on td cells continues to work correctly.
              We push spacer rows at the top and bottom to represent off-screen rows. */}
          <tbody>
            {/* Top spacer: represents rows above the visible window */}
            {virtualRows.length > 0 && virtualRows[0].start > 0 && (
              <tr style={{ height: virtualRows[0].start }} aria-hidden="true" tabIndex={-1}>
                <td colSpan={999} />
              </tr>
            )}
            {virtualRows.map((virtualRow) => {
              const r = filtered[virtualRow.index];
              const c = computedRows.get(r.id);
              if (!c) return null;

              return (
                <tr
                  key={r.id}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  className="border-b border-border hover:bg-muted/25 transition-colors"
                  style={{ height: `${ROW_HEIGHT}px` }}
                >
                  <SalaryRowCells
                    r={r}
                    rowIdx={virtualRow.index}
                    c={c}
                    platforms={visiblePlatforms}
                    platformColors={platformColors}
                    additionCustomCols={additionCustomCols}
                    deductionCustomCols={deductionCustomCols}
                    empPlatformScheme={empPlatformScheme}
                    editingPlatform={editingCell?.rowId === r.id ? editingCell.platform : null}
                    setEditingCell={stableSetEditingCell}
                    updateRow={stableUpdateRow}
                    updatePlatformOrders={stableUpdatePlatformOrders}
                    approveRow={stableApproveRow}
                    unapproveRow={stableUnapproveRow}
                    pendingOperation={pendingRowOperations[r.id]}
                    approveAllPending={approveAllPending}
                    markAsPaid={stableMarkAsPaid}
                    setPayslipRow={stableSetPayslipRow}
                    telegramDeliveryStatus={telegramDeliveryStatusByEmployee[r.employeeId]}
                    persistEmployeePaymentMethod={stablePersistPayment}
                    isPaymentSaving={employeeFieldSaving === `${r.employeeId}:payment`}
                    openEmployeeDetail={stableOpenEmployeeDetail}
                    canApprove={props.canApprove}
                    canPay={props.canPay}
                    isRTL={isRTL}
                    visibleColumnIds={visibleColumnIds}
                    stickyOffsets={stickyOffsets}
                  />
                </tr>
              );
            })}
            {/* Bottom spacer: represents rows below the visible window */}
            {virtualRows.length > 0 && (() => {
              const lastRow = virtualRows[virtualRows.length - 1];
              const bottomPad = totalVirtualHeight - lastRow.end;
              return bottomPad > 0 ? (
                <tr style={{ height: bottomPad }} aria-hidden="true" tabIndex={-1}>
                  <td colSpan={999} />
                </tr>
              ) : null;
            })()}
          </tbody>

          <SalaryTableFooter totals={totals} rowCount={filtered.length} platforms={platforms} customColumns={allCustomCols} visibleColumnIds={visibleColumnIds} />
        </table>
      </div>
    </div>
  );
});
