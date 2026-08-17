import React from 'react';
import { Info } from 'lucide-react';
import { getAppColor, type AppColorData } from '@shared/hooks/useAppColors';
import { ColorBadge } from '@shared/components/ui/ColorBadge';
import { Skeleton } from '@shared/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@shared/components/ui/tooltip';
import { Button } from '@shared/components/ui/button';

/** Performance level based on daily average orders. */
type PerfLevel = { label: string; color: string; bg: string };

function getPerformanceLevel(dailyAvg: number): PerfLevel {
  if (dailyAvg >= 35) return { label: 'ممتاز', color: 'text-emerald-700 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-950/50' };
  if (dailyAvg >= 25) return { label: 'جيد جداً', color: 'text-brand-700 dark:text-brand-400', bg: 'bg-brand-50 dark:bg-brand-900/30' };
  if (dailyAvg >= 18) return { label: 'جيد', color: 'text-sky-700 dark:text-sky-400', bg: 'bg-sky-50 dark:bg-sky-950/50' };
  if (dailyAvg >= 10) return { label: 'متوسط', color: 'text-amber-700 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-950/50' };
  if (dailyAvg >= 1) return { label: 'ضعيف', color: 'text-rose-700 dark:text-rose-400', bg: 'bg-rose-50 dark:bg-rose-950/50' };
  return { label: '—', color: 'text-muted-foreground', bg: 'bg-muted/30' };
}

type Employee = { id: string; name: string };
type App = { id: string; name: string };
type DailyData = Record<string, number>;
type SortField = 'name' | 'total' | `app:${string}`;
type SortDir = 'asc' | 'desc';

type Props = {
  loading: boolean;
  apps: App[];
  appColorsList: AppColorData[];
  sortedEmployees: Employee[];
  employeesCount: number;
  data: DailyData;
  dayArr: number[];
  empTotal: (employeeId: string) => number;
  appGrandTotal: (appId: string) => number;
  grandTotal: number;
  shortName: (name: string) => string;
  sortField: SortField;
  sortDir: SortDir;
  onSort: (field: SortField) => void;
};

const SortIcon = ({ active, dir }: { active: boolean; dir: SortDir }) => {
  if (!active) return <span className="inline-block w-2.5 me-0.5" aria-hidden />;
  return <span className="text-[10px] me-0.5">{dir === 'asc' ? '↑' : '↓'}</span>;
};

export const OrdersSummaryTable = ({
  loading,
  apps,
  appColorsList,
  sortedEmployees,
  employeesCount,
  data,
  dayArr,
  empTotal,
  appGrandTotal,
  grandTotal,
  shortName,
  sortField,
  sortDir,
  onSort,
}: Readonly<Props>) => {
  return (
    <table className="dense-grid-table w-full">
      <thead>
        <tr className="border-b-2 border-border bg-muted/40">
          <th className="ta-th p-3 w-10 text-start align-middle">#</th>
          <th className="ta-th p-3 text-foreground text-start align-middle min-w-[110px] cursor-pointer" onClick={() => onSort('name')}>
            المندوب <SortIcon active={sortField === 'name'} dir={sortDir} />
          </th>
          {apps.map((app) => {
            const c = getAppColor(appColorsList, app.name);
            const appField = `app:${app.id}` as const;
            return (
              <th
                key={app.id}
                onClick={() => onSort(appField)}
                className="text-start p-3 font-semibold min-w-[90px] border-e border-border/50 cursor-pointer"
              >
                <div className="flex items-center justify-center gap-1.5">
                  <ColorBadge label={app.name} bg={c.solid} fg={c.solidText} />
                  <SortIcon active={sortField === appField} dir={sortDir} />
                </div>
              </th>
            );
          })}
          <th className="ta-th p-3 text-primary text-start align-middle min-w-[80px] border-e border-border cursor-pointer" onClick={() => onSort('total')}>
            الإجمالي <SortIcon active={sortField === 'total'} dir={sortDir} />
          </th>
          <th className="ta-th p-3 min-w-[90px] text-start align-middle">متوسط يومي</th>
          <th className="ta-th p-3 min-w-[90px] text-start align-middle">
            <span className="inline-flex items-center justify-center gap-1">
              المستوى
              <TooltipProvider delayDuration={150}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" type="button" className="inline-flex text-muted-foreground hover:text-foreground" aria-label="أساس تصنيف المستوى">
                      <Info size={13} />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-[290px] text-center leading-5" dir="rtl">
                    التصنيف حسب متوسط الطلبات في أيام النشاط: ممتاز 35 فأكثر، جيد جداً 25–34.9، جيد 18–24.9، متوسط 10–17.9، وضعيف 1–9.9.
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </span>
          </th>
        </tr>
      </thead>
      <tbody>
        {loading ? (
          Array.from({ length: 5 }, (_, i) => ({ id: `skeleton-row-${i}` }))
            .map((row) => (
              <tr key={row.id} className="border-b border-border/30">
                {Array.from({ length: apps.length + 5 }, (_, j) => ({ id: `skeleton-cell-${row.id}-${j}` }))
                  .map((cell) => (
                    <td key={cell.id} className="p-3 text-start align-middle">
                      <Skeleton  className="h-4 bg-muted rounded" />
                    </td>
                  ))}
              </tr>
            ))
        ) : sortedEmployees.map((emp, idx) => {
          const total = empTotal(emp.id);
          const activeDays = dayArr.reduce((count, day) => {
            const hasOrders = apps.some((app) => (data[`${emp.id}::${app.id}::${day}`] ?? 0) > 0);
            return count + (hasOrders ? 1 : 0);
          }, 0);
          const dailyAverage = total > 0 && activeDays > 0 ? total / activeDays : 0;
          const displayedAverage = Math.round(dailyAverage * 10) / 10;
          return (
            <tr key={emp.id} className={`border-b border-border/30 hover:bg-muted/20 ${idx % 2 === 1 ? 'bg-muted/5' : ''}`}>
              <td className="ta-td p-3 text-muted-foreground text-start align-middle font-medium">{idx + 1}</td>
              <td className="p-3 text-start align-middle">
                <div className="flex items-center justify-start gap-2">
                  <span className="font-medium text-foreground whitespace-nowrap" title={emp.name}>
                    {shortName(emp.name)}
                  </span>
                </div>
              </td>
              {apps.map((app) => {
                const appTotal = dayArr.reduce((s, d) => s + (data[`${emp.id}::${app.id}::${d}`] ?? 0), 0);
                return (
                  <td key={app.id} className="ta-td p-3 font-semibold text-start align-middle border-e border-border/30 text-foreground">
                    {appTotal > 0 ? appTotal : <span className="text-muted-foreground">—</span>}
                  </td>
                );
              })}
              <td className="ta-td p-3 font-bold text-start align-middle text-foreground border-e border-border">{Math.max(total, 0)}</td>
              <td className="ta-td p-3 text-start align-middle text-foreground">{displayedAverage}</td>
              <td className="ta-td p-3 text-start align-middle">
                {(() => {
                  const level = getPerformanceLevel(dailyAverage);
                  return level.bg ? (
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${level.color} ${level.bg}`}>
                      {level.label}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  );
                })()}
              </td>
            </tr>
          );
        })}
      </tbody>
      {!loading && employeesCount > 0 && (
        <tfoot>
          <tr className="bg-muted/40 font-semibold border-t-2 border-border">
            <td colSpan={2} className="p-3 text-start align-middle">
              <span className="text-sm font-bold text-foreground">الإجمالي</span>
            </td>
            {apps.map((app) => {
              const total = appGrandTotal(app.id);
              return (
                <td key={app.id} className="ta-td p-3 font-bold text-start align-middle border-e border-border/40 text-foreground">
                  {total > 0 ? total : '—'}
                </td>
              );
            })}
            <td className="ta-td p-3 font-bold text-start align-middle text-foreground border-e border-border">{grandTotal}</td>
            <td />
            <td />
          </tr>
        </tfoot>
      )}
    </table>
  );
};

OrdersSummaryTable.displayName = 'OrdersSummaryTable';
