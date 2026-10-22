import React, { useCallback } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getAppColor, type AppColorData } from '@shared/hooks/useAppColors';
import { ColorBadge } from '@shared/components/ui/ColorBadge';
import { ColorDot } from '@shared/components/ui/ColorDot';
import { Button } from '@shared/components/ui/button';
import { SkeletonPage } from '@shared/components/ui/skeleton';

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
};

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
}: Readonly<Props>) => {
  const { t } = useTranslation();

  const handleCellKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, empIdx: number, day: number) => {
      let nextEmpIdx = empIdx;
      let nextDay = day;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        nextEmpIdx = Math.min(empIdx + 1, filteredEmployees.length - 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        nextEmpIdx = Math.max(empIdx - 1, 0);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nextDay = Math.max(day - 1, 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        nextDay = Math.min(day + 1, days);
      } else {
        return;
      }

      if (nextEmpIdx !== empIdx || nextDay !== day) {
        const targetSelector = `button[data-emp-idx="${nextEmpIdx}"][data-day="${nextDay}"]`;
        const nextButton = tableRef.current?.querySelector<HTMLButtonElement>(targetSelector);
        nextButton?.focus();
      }
    },
    [days, filteredEmployees.length, tableRef]
  );

  return (
    <div className="bg-card shadow-card overflow-x-auto w-full rounded-2xl">
      {loading ? (
        <SkeletonPage label={t('loading')} variant="section" />
      ) : (
        <table ref={tableRef} aria-label={t('ordersGridLabel')} className="dense-grid-table leading-tight" style={{ minWidth: `${seqColMin + repColMin + days * DAY_COLUMN_MIN_WIDTH + TOTAL_COLUMN_MIN_WIDTH}px`, width: '100%' }}>
          <thead className="sticky top-0 z-20">
            <tr className="bg-muted border-b-2 border-border">
              <th
                scope="col"
                className="ta-th sticky start-0 z-40 bg-muted px-0.5 border-e border-border"
                style={{ minWidth: seqColMin, width: seqColMin }}>
                {t('sequence')}
              </th>
              <th
                scope="col"
                className="ta-th sticky z-30 bg-muted text-start px-1.5 text-foreground border-e-2 border-border shadow-[4px_0_12px_-2px_rgba(15,23,42,0.08)] dark:shadow-[4px_0_12px_-2px_rgba(2,6,23,0.45)]"
                style={{ insetInlineStart: seqColMin, minWidth: repColMin }}>
                {t('ordersRiderPlatformColumn')}
              </th>
              {dayArr.map(d => {
                const dow = new Date(year, month - 1, d).getDay();
                const isWeekend = dow === 5 || dow === 6;
                const isThursday = dow === 4;
                const isToday = d === today;
                return (
                  <th key={d}
                    scope="col"
                    aria-current={isToday ? 'date' : undefined}
                    className={`text-center px-0.5 py-1.5 font-medium border-e border-border/50
                      ${getDayHeaderClass(isToday, isWeekend, isThursday)}`}
                    style={{ minWidth: DAY_COLUMN_MIN_WIDTH }}>
                    {d}
                  </th>
                );
              })}
              <th
                scope="col"
                className="ta-th sticky end-0 z-30 font-bold text-primary bg-muted border-s-2 border-border"
                style={{ minWidth: TOTAL_COLUMN_MIN_WIDTH }}>
                {t('ordersColumnTotal')}
              </th>
            </tr>
          </thead>

          <tbody>
            {filteredEmployees.length === 0 ? (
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
            ) : filteredEmployees.map((emp, idx) => {
              const activeApps = getActiveApps(emp.id);
              const isExpanded = expandedEmp.has(emp.id);
              const total = empMonthTotal(emp.id);
              const rowBg = idx % 2 === 0 ? 'hsl(var(--card))' : 'hsl(var(--muted))';

              return (
                <React.Fragment key={emp.id}>
                  <tr className={`border-b border-border/40 select-none ${isExpanded ? 'border-b-0' : ''}`}>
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
                                const c = getAppColor(appColorsList, a.name);
                                return (
                                  <ColorBadge key={a.id} label={a.name.slice(0, 4)} bg={c.solid} fg={c.solidText} className="text-xs px-1 py-0 rounded flex-shrink-0" />
                                );
                              })}
                              {activeApps.length > 3 && <span className="text-xs text-muted-foreground flex-shrink-0">+{activeApps.length - 3}</span>}
                            </div>
                          )}
                        </div>
                      </Button>
                    </th>

                    {dayArr.map(d => {
                      const val = empDayTotal(emp.id, d);
                      const dow = new Date(year, month - 1, d).getDay();
                      const isWeekend = dow === 5 || dow === 6;
                      const isThursday = dow === 4;
                      const isToday = d === today;
                      const isOpen = cellPopover?.empId === emp.id && cellPopover?.day === d;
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
                                      const c = getAppColor(appColorsList, a.name);
                                      return <ColorDot key={a.id} color={c.solid} />;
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
                    const c = getAppColor(appColorsList, app.name);
                    const appTotal = empAppMonthTotal(emp.id, app.id);
                    const rowStyle = { '--rowbg': c.cellBg, '--cval': c.text } as React.CSSProperties;
                    return (
                      <tr
                        key={`${emp.id}-${app.id}`}
                        className="border-b border-border/20 bg-[var(--rowbg)]"
                        style={rowStyle}
                      >
                        <td className="sticky start-0 z-20 border-e border-border bg-[var(--rowbg)]" style={{ minWidth: seqColMin, width: seqColMin }} aria-hidden tabIndex={-1} />
                        <td className="ta-td sticky z-10 px-1.5 border-e-2 border-border bg-[var(--rowbg)] shadow-[4px_0_12px_-2px_rgba(15,23,42,0.08)] dark:shadow-[4px_0_12px_-2px_rgba(2,6,23,0.45)]" style={{ insetInlineStart: seqColMin, minWidth: repColMin }}>
                          <div className="flex items-center gap-1.5 ps-5 pe-2">
                            <span className="text-muted-foreground/40 font-mono text-xs select-none" aria-hidden>↳</span>
                            <ColorBadge label={app.name} bg={c.solid} fg={c.solidText} className="text-xs" />
                          </div>
                        </td>
                        {dayArr.map(d => {
                          const val = getVal(emp.id, app.id, d);
                          const dow = new Date(year, month - 1, d).getDay();
                          const isWeekend = dow === 5 || dow === 6;
                          const isThursday = dow === 4;
                          const isToday = d === today;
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
                </React.Fragment>
              );
            })}

            <tr className="border-t-2 border-border font-semibold">
              <td className="ta-td sticky start-0 z-20 px-0.5 border-e border-border text-muted-foreground bg-muted"
                style={{ minWidth: seqColMin, width: seqColMin }}
                aria-hidden>
                —
              </td>
              <th scope="row" className="ta-td sticky z-10 px-1.5 font-bold border-e-2 border-border text-foreground bg-muted shadow-[4px_0_12px_-2px_rgba(15,23,42,0.08)] dark:shadow-[4px_0_12px_-2px_rgba(2,6,23,0.45)]"
                style={{ insetInlineStart: seqColMin, minWidth: repColMin }}>
                {t('total')}
              </th>
              {dayArr.map(d => {
                const dayTotal = filteredEmployees.reduce((s, e) => s + empDayTotal(e.id, d), 0);
                const isToday = d === today;
                const dow = new Date(year, month - 1, d).getDay();
                const isWeekend = dow === 5 || dow === 6;
                const isThursday = dow === 4;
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
                {filteredEmployees.reduce((s, e) => s + empMonthTotal(e.id), 0)}
              </td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
});

OrdersGridTable.displayName = 'OrdersGridTable';
