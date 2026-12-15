import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import { getAppColor, type AppColorData } from '@shared/hooks/useAppColors';
import { ColorBadge } from '@shared/components/ui/ColorBadge';
import { ColorDot } from '@shared/components/ui/ColorDot';
import { Button } from '@shared/components/ui/button';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { computeGridMaxHeight, findVerticalScroller } from '@modules/orders/lib/gridViewport';

function getDayHeaderClass(isToday: boolean, isWeekend: boolean, isThursday: boolean): string {
  const base = 'text-xs font-bold text-foreground';
  if (isToday) return `${base} bg-primary/20 !text-primary`;
  if (isWeekend) return `${base} bg-muted/40 shadow-[inset_0_0_8px_rgba(15,23,42,0.05)] dark:shadow-[inset_0_0_8px_rgba(2,6,23,0.35)]`;
  if (isThursday) return `${base} bg-muted/20 shadow-[inset_0_0_8px_rgba(15,23,42,0.05)] dark:shadow-[inset_0_0_8px_rgba(2,6,23,0.35)]`;
  return base;
}

function getDayCellBg(isToday: boolean, isWeekend: boolean, isThursday: boolean): string {
  if (isToday) return 'bg-primary/10';
  if (isWeekend) return 'bg-muted/20 shadow-[inset_0_0_8px_rgba(15,23,42,0.05)] dark:shadow-[inset_0_0_8px_rgba(2,6,23,0.35)]';
  if (isThursday) return 'bg-muted/10 shadow-[inset_0_0_8px_rgba(15,23,42,0.05)] dark:shadow-[inset_0_0_8px_rgba(2,6,23,0.35)]';
  return '';
}

function getExpandedDayCellBg(isToday: boolean, isWeekend: boolean, isThursday: boolean): string {
  if (isToday) return 'bg-primary/5';
  if (isWeekend) return 'bg-muted/20 opacity-70 shadow-[inset_0_0_8px_rgba(15,23,42,0.05)] dark:shadow-[inset_0_0_8px_rgba(2,6,23,0.35)]';
  if (isThursday) return 'bg-muted/10 shadow-[inset_0_0_8px_rgba(15,23,42,0.05)] dark:shadow-[inset_0_0_8px_rgba(2,6,23,0.35)]';
  return '';
}

type Employee = { id: string; name: string };
type App = { id: string; name: string };
type PopoverState = { empId: string; day: number; x: number; y: number };

const DAY_COLUMN_MIN_WIDTH = 32;
const TOTAL_COLUMN_MIN_WIDTH = 56;
/** Collapsed rider row height (h-9 rider button + border); expanded rows are measured. */
const ROW_HEIGHT_ESTIMATE = 37;
/** Riders mounted before the scroll box has been measured. */
const INITIAL_ROWS_BEFORE_MEASURE = 30;

type DayMeta = { d: number; isWeekend: boolean; isThursday: boolean; isToday: boolean };

type RowProps = {
  emp: Employee;
  idx: number;
  isExpanded: boolean;
  /** Day whose cell popover is open for this rider, if any. */
  openDay: number | null;
  seqColMin: number;
  repColMin: number;
  dayMeta: DayMeta[];
  visibleApps: App[];
  appColorsList: AppColorData[];
  appColorByName: ReadonlyMap<string, ReturnType<typeof getAppColor>>;
  canEditMonth: boolean;
  getVal: (empId: string, appId: string, day: number) => number;
  getActiveApps: (empId: string) => App[];
  empDayTotal: (empId: string, day: number) => number;
  empMonthTotal: (empId: string) => number;
  empAppMonthTotal: (empId: string, appId: string) => number;
  shortName: (name: string) => string;
  toggleExpand: (employeeId: string) => void;
  handleCellClick: (event: React.MouseEvent, employeeId: string, day: number) => void;
  handleCellKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>, empIdx: number, day: number) => void;
  /** Virtualizer measure ref; omitted when every row is rendered. */
  measureRef?: (node: HTMLElement | null) => void;
};

/**
 * One rider (plus its expanded platform rows) in its own <tbody>, so the
 * virtualizer can measure the whole group and memo can skip it when nothing
 * about this rider changed.
 */
const OrdersGridRow = React.memo(({
  emp,
  idx,
  isExpanded,
  openDay,
  seqColMin,
  repColMin,
  dayMeta,
  visibleApps,
  appColorsList,
  appColorByName,
  canEditMonth,
  getVal,
  getActiveApps,
  empDayTotal,
  empMonthTotal,
  empAppMonthTotal,
  shortName,
  toggleExpand,
  handleCellClick,
  handleCellKeyDown,
  measureRef,
}: Readonly<RowProps>) => {
  const { t } = useTranslation();
  const activeApps = getActiveApps(emp.id);
  const total = empMonthTotal(emp.id);
  const rowBg = idx % 2 === 0 ? 'hsl(var(--card))' : 'hsl(var(--muted))';

  return (
    <tbody data-index={idx} ref={measureRef}>
      <tr className={`border-b border-border/40 select-none ${idx % 2 === 1 ? 'grid-row-even' : ''} ${isExpanded ? 'border-b-0' : ''}`}>
        <td
          className="ta-td sticky start-0 z-20 px-0.5 border-e border-border tabular-nums text-muted-foreground font-medium"
          style={{
            backgroundColor: isExpanded ? 'hsl(var(--muted))' : rowBg,
            minWidth: seqColMin,
            width: seqColMin,
          }}
        >
          {idx + 1}
        </td>
        <th
          scope="row"
          className="ta-td sticky z-10 p-0 border-e-2 border-border font-normal shadow-[4px_0_12px_-2px_rgba(15,23,42,0.08)] dark:shadow-[4px_0_12px_-2px_rgba(2,6,23,0.45)]"
          style={{
            backgroundColor: isExpanded ? 'hsl(var(--muted))' : rowBg,
            insetInlineStart: seqColMin,
            minWidth: repColMin,
          }}
        >
          <Button
            variant="ghost"
            type="button"
            className="flex h-9 min-h-9 w-full flex-col justify-center overflow-hidden rounded-none px-1.5 text-start text-xs transition-[filter] enabled:cursor-pointer enabled:hover:brightness-[0.98] focus-visible:ring-inset dark:enabled:hover:brightness-110 disabled:cursor-default disabled:opacity-100"
            onClick={() => toggleExpand(emp.id)}
            disabled={activeApps.length === 0}
            aria-expanded={activeApps.length > 0 ? isExpanded : undefined}
            aria-label={t(isExpanded ? 'ordersCollapsePlatforms' : 'ordersExpandPlatforms', { name: emp.name })}
          >
            <div className="flex items-center gap-1.5 flex-nowrap w-full">
              {activeApps.length > 0 && (
                <span className="text-muted-foreground flex-shrink-0">
                  {isExpanded ? <ChevronUp size={11} aria-hidden /> : <ChevronDown size={11} aria-hidden />}
                </span>
              )}
              <span className="font-medium text-foreground truncate flex-shrink" title={emp.name}>{shortName(emp.name)}</span>
              {activeApps.length > 0 && (
                <div className="flex items-center gap-0.5 flex-nowrap flex-shrink-0 ms-auto">
                  {activeApps.slice(0, 3).map(a => {
                    const appColor = appColorByName.get(a.name) ?? getAppColor(appColorsList, a.name);
                    return (
                      <ColorBadge key={a.id} label={a.name.slice(0, 4)} bg={appColor.solid} fg={appColor.solidText} className="text-xs px-1 py-0 rounded flex-shrink-0" />
                    );
                  })}
                  {activeApps.length > 3 && <span className="text-xs text-muted-foreground flex-shrink-0">+{activeApps.length - 3}</span>}
                </div>
              )}
            </div>
          </Button>
        </th>

        {dayMeta.map(({ d, isWeekend, isThursday, isToday }) => {
          const val = empDayTotal(emp.id, d);
          const isOpen = openDay === d;
          const dayApps = visibleApps.filter(a => getVal(emp.id, a.id, d) > 0);

          return (
            <td key={d}
              className={`text-center p-0 border-e border-border/30 transition-colors
                ${getDayCellBg(isToday, isWeekend, isThursday)}
                ${isOpen ? 'ring-2 ring-inset ring-primary' : ''}`}
              style={{ minWidth: DAY_COLUMN_MIN_WIDTH }}
            >
              <Button
                variant="ghost"
                type="button"
                data-emp-idx={idx}
                data-day={d}
                onKeyDown={e => handleCellKeyDown(e, idx, d)}
                className="flex h-8 min-h-8 w-full min-w-8 flex-col items-center justify-center gap-0 rounded-none p-0 text-xs focus-visible:ring-inset enabled:cursor-pointer enabled:hover:bg-primary/10 transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:z-10 disabled:cursor-default disabled:opacity-100"
                disabled={!canEditMonth}
                onClick={e => handleCellClick(e, emp.id, d)}
                aria-label={t('ordersCellLabel', { name: emp.name, day: d, value: val })}
              >
                {val > 0 ? (
                  <>
                    <span className="font-semibold text-foreground leading-none">{val}</span>
                    {dayApps.length > 0 && (
                      <div className="flex gap-0.5 mt-0.5">
                        {dayApps.slice(0, 3).map(a => {
                          const appColor = appColorByName.get(a.name) ?? getAppColor(appColorsList, a.name);
                          return <ColorDot key={a.id} color={appColor.solid} />;
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <span className="text-muted-foreground/60">·</span>
                )}
              </Button>
            </td>
          );
        })}

        <td
          className="ta-td sticky end-0 z-10 font-bold text-primary border-s-2 border-border bg-muted"
          style={{ minWidth: TOTAL_COLUMN_MIN_WIDTH }}
        >
          {total > 0 ? total : <span className="text-muted-foreground/60">0</span>}
        </td>
      </tr>

      {isExpanded && activeApps.map(app => {
        const appColor = appColorByName.get(app.name) ?? getAppColor(appColorsList, app.name);
        const appTotal = empAppMonthTotal(emp.id, app.id);
        const rowStyle = { '--rowbg': appColor.cellBg, '--cval': appColor.text } as React.CSSProperties;
        return (
          <tr
            key={`${emp.id}-${app.id}`}
            className="grid-row-detail border-b border-border/20 bg-[var(--rowbg)]"
            style={rowStyle}
          >
            <td className="sticky start-0 z-20 border-e border-border bg-[var(--rowbg)]" style={{ minWidth: seqColMin, width: seqColMin }} aria-hidden tabIndex={-1} />
            <td className="ta-td sticky z-10 px-1.5 border-e-2 border-border bg-[var(--rowbg)] shadow-[4px_0_12px_-2px_rgba(15,23,42,0.08)] dark:shadow-[4px_0_12px_-2px_rgba(2,6,23,0.45)]" style={{ insetInlineStart: seqColMin, minWidth: repColMin }}>
              <div className="flex items-center gap-1.5 ps-5 pe-2">
                <span className="text-muted-foreground/40 font-mono text-xs select-none" aria-hidden>↳</span>
                <ColorBadge label={app.name} bg={appColor.solid} fg={appColor.solidText} className="text-xs" />
              </div>
            </td>
            {dayMeta.map(({ d, isWeekend, isThursday, isToday }) => {
              const val = getVal(emp.id, app.id, d);
              return (
                <td key={d} className={`text-center p-0 border-e border-border/20 ${getExpandedDayCellBg(isToday, isWeekend, isThursday)}`} style={{ minWidth: DAY_COLUMN_MIN_WIDTH }}>
                  <div className={`h-6 flex items-center justify-center font-medium text-xs ${val > 0 ? 'text-foreground' : ''}`}>
                    {val > 0 ? val : <span className="text-muted-foreground/60">·</span>}
                  </div>
                </td>
              );
            })}
            <td className="ta-td sticky end-0 z-10 font-bold border-s-2 border-border text-xs bg-muted text-foreground" style={{ minWidth: TOTAL_COLUMN_MIN_WIDTH }}>
              {appTotal > 0 ? appTotal : '—'}
            </td>
          </tr>
        );
      })}
    </tbody>
  );
});

OrdersGridRow.displayName = 'OrdersGridRow';

type Props = {
  loading: boolean;
  tableRef: React.RefObject<HTMLTableElement>;
  seqColMin: number;
  repColMin: number;
  days: number;
  year: number;
  month: number;
  today: number;
  filteredEmployees: Employee[];
  visibleApps: App[];
  appColorsList: AppColorData[];
  expandedEmp: Set<string>;
  cellPopover: PopoverState | null;
  canEditMonth: boolean;
  dayArr: number[];
  getVal: (empId: string, appId: string, day: number) => number;
  getActiveApps: (empId: string) => App[];
  empDayTotal: (empId: string, day: number) => number;
  empMonthTotal: (empId: string) => number;
  empAppMonthTotal: (empId: string, appId: string) => number;
  shortName: (name: string) => string;
  toggleExpand: (employeeId: string) => void;
  handleCellClick: (event: React.MouseEvent, employeeId: string, day: number) => void;
  /** Whether a rider search is narrowing the rows, so the empty row can say why. */
  searchActive?: boolean;
  /** Mount every row instead of the visible window (the print path clones the DOM). */
  renderAllRows?: boolean;
};

function adjacentCell(key: string, row: number, day: number, rowCount: number, days: number, rtl: boolean) {
  switch (key) {
    case 'ArrowDown': return [Math.min(row + 1, rowCount - 1), day];
    case 'ArrowUp': return [Math.max(row - 1, 0), day];
    case 'ArrowLeft':
    case 'ArrowRight': return [row, adjacentDay(day, days, (key === 'ArrowLeft') === rtl)];
    default: return null;
  }
}

function adjacentDay(day: number, days: number, forward: boolean) {
  return forward ? Math.min(day + 1, days) : Math.max(day - 1, 1);
}

export const OrdersGridTable = React.memo(({
  loading,
  tableRef,
  seqColMin,
  repColMin,
  days,
  year,
  month,
  today,
  filteredEmployees,
  visibleApps,
  appColorsList,
  expandedEmp,
  cellPopover,
  canEditMonth,
  dayArr,
  getVal,
  getActiveApps,
  empDayTotal,
  empMonthTotal,
  empAppMonthTotal,
  shortName,
  toggleExpand,
  handleCellClick,
  searchActive = false,
  renderAllRows = false,
}: Readonly<Props>) => {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const scrollRef = useRef<HTMLDivElement>(null);
  const appColorByName = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getAppColor>>();
    for (const app of appColorsList) {
      map.set(app.name, getAppColor(appColorsList, app.name));
    }
    return map;
  }, [appColorsList]);
  // Grid height = space left below its header in the page shell, so the shell itself
  // does not scroll as well. null until measured (and in jsdom): use the viewport fallback.
  const [maxHeightPx, setMaxHeightPx] = useState<number | null>(null);
  // The sticky header sits inside the scroll box, so it covers the top rows of the viewport:
  // the virtualizer must count it as leading content or a scrolled-to row ends up under it.
  const theadRef = useRef<HTMLTableSectionElement>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  // Cell to focus once the virtualizer has actually mounted its row (see the effect below).
  const pendingFocusRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const measure = () => {
      setMaxHeightPx(computeGridMaxHeight(el));
      setHeaderHeight(theadRef.current?.offsetHeight ?? 0);
    };
    measure();
    window.addEventListener('resize', measure);
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      const scroller = findVerticalScroller(el);
      if (scroller) observer.observe(scroller);
      if (el.parentElement) observer.observe(el.parentElement);
    }
    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [loading]);

  // Weekday flags are per calendar day, not per rider: compute them once per month
  // instead of once per cell (riders x days `new Date()` calls on every render).
  const dayMeta = useMemo<DayMeta[]>(
    () => dayArr.map((d) => {
      const dow = new Date(year, month - 1, d).getDay();
      return { d, isWeekend: dow === 5 || dow === 6, isThursday: dow === 4, isToday: d === today };
    }),
    [dayArr, year, month, today],
  );

  const rowVirtualizer = useVirtualizer({
    count: filteredEmployees.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT_ESTIMATE,
    getItemKey: (index) => filteredEmployees[index]?.id ?? index,
    overscan: 5,
    paddingStart: headerHeight,
    scrollPaddingStart: headerHeight,
  });
  const virtualRows = rowVirtualizer.getVirtualItems();
  const totalVirtualHeight = rowVirtualizer.getTotalSize();
  const windowStart = virtualRows.length > 0 ? virtualRows[0].start - headerHeight : 0;
  const windowEnd = virtualRows.length > 0 ? virtualRows[virtualRows.length - 1].end : 0;
  // Until the scroll box has a measured size (first paint, or no layout at all) the
  // virtualizer reports an empty window; show the first riders rather than nothing.
  const windowedIndexes = useMemo(() => {
    if (renderAllRows) return filteredEmployees.map((_, i) => i);
    if (virtualRows.length > 0) return virtualRows.map((v) => v.index);
    return filteredEmployees.slice(0, INITIAL_ROWS_BEFORE_MEASURE).map((_, i) => i);
  }, [renderAllRows, filteredEmployees, virtualRows]);

  const dayTotals = useMemo(
    () => dayArr.map((d) => filteredEmployees.reduce((s, e) => s + empDayTotal(e.id, d), 0)),
    [dayArr, filteredEmployees, empDayTotal],
  );
  const grandTotal = useMemo(
    () => filteredEmployees.reduce((s, e) => s + empMonthTotal(e.id), 0),
    [filteredEmployees, empMonthTotal],
  );

  // A pending move belongs to the roster it was made on.
  useEffect(() => {
    pendingFocusRef.current = null;
  }, [filteredEmployees]);

  // Focus the cell a keyboard move asked for as soon as its row is mounted. A long jump lands
  // over several frames, so one requestAnimationFrame after scrollToIndex can fire too early.
  useEffect(() => {
    const selector = pendingFocusRef.current;
    if (!selector) return;
    const target = tableRef.current?.querySelector<HTMLButtonElement>(selector);
    if (!target) return;
    pendingFocusRef.current = null;
    target.focus();
  }, [windowedIndexes, tableRef]);

  const handleCellKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, empIdx: number, day: number) => {
      // A newer key press supersedes any move still waiting for its row to mount.
      pendingFocusRef.current = null;
      const destination = adjacentCell(e.key, empIdx, day, filteredEmployees.length, days, isRTL);
      if (!destination) return;
      e.preventDefault();
      const [nextEmpIdx, nextDay] = destination;

      if (nextEmpIdx !== empIdx || nextDay !== day) {
        const targetSelector = `button[data-emp-idx="${nextEmpIdx}"][data-day="${nextDay}"]`;
        const nextButton = tableRef.current?.querySelector<HTMLButtonElement>(targetSelector);
        if (nextButton) {
          nextButton.focus();
          return;
        }
        // The target rider is outside the mounted window: scroll it in, then focus.
        pendingFocusRef.current = targetSelector;
        rowVirtualizer.scrollToIndex(nextEmpIdx, { align: 'auto' });
      }
    },
    [days, filteredEmployees.length, isRTL, rowVirtualizer, tableRef]
  );

  return (
    <div
      ref={scrollRef}
      className="orders-grid-scroll bg-card shadow-card overflow-auto w-full rounded-2xl"
      style={renderAllRows ? undefined : { maxHeight: maxHeightPx === null ? 'calc(100dvh - 12rem)' : `${maxHeightPx}px` }}
    >
      {loading ? (
        <SkeletonPage label={t('loading')} variant="section" />
      ) : (
        <table ref={tableRef} aria-label={t('ordersGridLabel')} className="dense-grid-table leading-tight" style={{ minWidth: `${seqColMin + repColMin + days * DAY_COLUMN_MIN_WIDTH + TOTAL_COLUMN_MIN_WIDTH}px`, width: '100%' }}>
          <thead ref={theadRef} className="sticky top-0 z-40">
            <tr className="bg-muted border-b-2 border-border">
              <th
                scope="col"
                className="table-col-compact ta-th sticky start-0 z-40 bg-muted px-0.5 border-e border-border"
                style={{ minWidth: seqColMin, width: seqColMin }}>
                {t('sequence')}
              </th>
              <th
                scope="col"
                className="ta-th sticky z-30 bg-muted text-start px-1.5 text-foreground border-e-2 border-border shadow-[4px_0_12px_-2px_rgba(15,23,42,0.08)] dark:shadow-[4px_0_12px_-2px_rgba(2,6,23,0.45)]"
                style={{ insetInlineStart: seqColMin, minWidth: repColMin }}>
                {t('ordersRiderPlatformColumn')}
              </th>
              {dayMeta.map(({ d, isWeekend, isThursday, isToday }) => (
                <th key={d}
                  scope="col"
                  aria-current={isToday ? 'date' : undefined}
                  className={`text-center px-0.5 py-1.5 font-medium border-e border-border/50
                    ${getDayHeaderClass(isToday, isWeekend, isThursday)}`}
                  style={{ minWidth: DAY_COLUMN_MIN_WIDTH }}>
                  {d}
                </th>
              ))}
              <th
                scope="col"
                className="ta-th sticky end-0 z-30 font-bold text-primary bg-muted border-s-2 border-border"
                style={{ minWidth: TOTAL_COLUMN_MIN_WIDTH }}>
                {t('ordersColumnTotal')}
              </th>
            </tr>
          </thead>

          {filteredEmployees.length === 0 && (
            <tbody>
              <tr>
                <td colSpan={days + 3} className="ta-td h-auto whitespace-normal py-8 text-center text-muted-foreground">
                  <p className="text-sm font-medium text-foreground">
                    {searchActive ? t('ordersNoRidersMatchSearch') : t('ordersNoRiders')}
                  </p>
                  <p className="mt-1 text-xs">
                    {searchActive ? t('ordersNoRidersMatchSearchHint') : t('ordersNoRidersHint')}
                  </p>
                </td>
              </tr>
            </tbody>
          )}

          {/* Spacer rows stand in for the off-screen riders so the scrollbar and sticky cells stay correct. */}
          {!renderAllRows && windowStart > 0 && (
            <tbody aria-hidden="true">
              <tr style={{ height: windowStart }}><td colSpan={days + 3} /></tr>
            </tbody>
          )}
          {windowedIndexes.map((idx) => {
            const emp = filteredEmployees[idx];
            return (
              <OrdersGridRow
                key={emp.id}
                emp={emp}
                idx={idx}
                isExpanded={expandedEmp.has(emp.id)}
                openDay={cellPopover?.empId === emp.id ? cellPopover.day : null}
                seqColMin={seqColMin}
                repColMin={repColMin}
                dayMeta={dayMeta}
                visibleApps={visibleApps}
                appColorsList={appColorsList}
                appColorByName={appColorByName}
                canEditMonth={canEditMonth}
                getVal={getVal}
                getActiveApps={getActiveApps}
                empDayTotal={empDayTotal}
                empMonthTotal={empMonthTotal}
                empAppMonthTotal={empAppMonthTotal}
                shortName={shortName}
                toggleExpand={toggleExpand}
                handleCellClick={handleCellClick}
                handleCellKeyDown={handleCellKeyDown}
                measureRef={renderAllRows ? undefined : rowVirtualizer.measureElement}
              />
            );
          })}
          {!renderAllRows && virtualRows.length > 0 && totalVirtualHeight - windowEnd > 0 && (
            <tbody aria-hidden="true">
              <tr style={{ height: totalVirtualHeight - windowEnd }}><td colSpan={days + 3} /></tr>
            </tbody>
          )}

          <tbody>
            <tr className="border-t-2 border-border font-semibold">
              <td className="ta-td sticky start-0 z-20 px-0.5 border-e border-border text-muted-foreground bg-muted"
                style={{ minWidth: seqColMin, width: seqColMin }}>
                <span aria-hidden="true">—</span>
              </td>
              <th scope="row" className="ta-td sticky z-10 px-1.5 font-bold border-e-2 border-border text-foreground bg-muted shadow-[4px_0_12px_-2px_rgba(15,23,42,0.08)] dark:shadow-[4px_0_12px_-2px_rgba(2,6,23,0.45)]"
                style={{ insetInlineStart: seqColMin, minWidth: repColMin }}>
                {t('total')}
              </th>
              {dayMeta.map(({ d, isWeekend, isThursday, isToday }, i) => {
                const dayTotal = dayTotals[i];
                const hasShadow = isWeekend || isThursday;
                return (
                  <td key={d} className={`text-center px-0.5 py-1.5 font-bold border-e border-border/40 ${isToday ? 'bg-primary/10 text-primary' : 'text-foreground'} ${hasShadow ? 'shadow-[inset_0_0_8px_rgba(15,23,42,0.05)] dark:shadow-[inset_0_0_8px_rgba(2,6,23,0.35)]' : ''}`}
                    style={{ minWidth: DAY_COLUMN_MIN_WIDTH, backgroundColor: isToday ? undefined : 'hsl(var(--muted) / 0.4)' }}>
                    {dayTotal > 0 ? dayTotal : <span className="text-muted-foreground/60">—</span>}
                  </td>
                );
              })}
              <td className="ta-td sticky end-0 z-10 px-1.5 font-bold text-primary border-s-2 border-border bg-muted"
                style={{ minWidth: TOTAL_COLUMN_MIN_WIDTH }}>
                {grandTotal}
              </td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
});

OrdersGridTable.displayName = 'OrdersGridTable';
