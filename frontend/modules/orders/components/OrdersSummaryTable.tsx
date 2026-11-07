import React, { useMemo } from 'react';
import { Info } from 'lucide-react';
import { getAppColor, type AppColorData } from '@shared/hooks/useAppColors';
import { ColorBadge } from '@shared/components/ui/ColorBadge';
import { Skeleton } from '@shared/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@shared/components/ui/tooltip';
import { Button } from '@shared/components/ui/button';
import { tl, useTl } from '@app/i18n/literals';
import { todayDayInMonth } from '@modules/orders/lib/dateMonth';

/** Performance / Target Ability level */
type TargetAbility = {
  label: string;
  color: string;
  bg: string;
  borderColor: string;
  tooltip: string;
};

function getRiderTargetAbility({
  total,
  dailyAverage,
  target,
  elapsedDays,
  totalDays,
}: {
  total: number;
  dailyAverage: number;
  target: number;
  elapsedDays: number;
  totalDays: number;
}): TargetAbility {
  if (total === 0) {
    return {
      label: '—',
      color: 'text-muted-foreground',
      bg: 'bg-muted/30',
      borderColor: 'border-transparent',
      tooltip: tl('لا توجد طلبات مسجلة لهذا المندوب في هذا الشهر'),
    };
  }

  // Fallback when no target is configured for the platform/rider
  if (target <= 0) {
    if (dailyAverage >= 20) {
      return {
        label: tl('ممتاز'),
        color: 'text-success',
        bg: 'bg-success/10',
        borderColor: 'border-success/30',
        tooltip: tl('معدل يومي: {{value}} طلب/يوم (لم يُحدد تارجت المندوب لهذا الشهر)', { value: Math.round(dailyAverage * 10) / 10 }),
      };
    }
    if (dailyAverage >= 10) {
      return {
        label: tl('جيد'),
        color: 'text-info',
        bg: 'bg-info/10',
        borderColor: 'border-info/30',
        tooltip: tl('معدل يومي: {{value}} طلب/يوم (لم يُحدد تارجت المندوب لهذا الشهر)', { value: Math.round(dailyAverage * 10) / 10 }),
      };
    }
    return {
      label: tl('ضعيف'),
      color: 'text-destructive',
      bg: 'bg-destructive/10',
      borderColor: 'border-destructive/30',
      tooltip: tl('معدل يومي: {{value}} طلب/يوم (لم يُحدد تارجت المندوب لهذا الشهر)', { value: Math.round(dailyAverage * 10) / 10 }),
    };
  }

  // 1. Target already achieved or exceeded
  if (total >= target) {
    const achievePct = Math.round((total / target) * 100);
    return {
      label: tl('ممتاز'),
      color: 'text-success',
      bg: 'bg-success/10',
      borderColor: 'border-success/30',
      tooltip: tl('التارجت: {{target}} طلب | الإنجاز الحالي: {{total}} طلب ({{achievePct}}%) — تم تحقيق التارجت بالكامل!', { target, total, achievePct }),
    };
  }

  // 2. Statistical projection based on current pace and elapsed days
  const effectiveElapsed = Math.max(1, elapsedDays);
  const remainingDays = Math.max(0, totalDays - effectiveElapsed);
  const remainingOrders = Math.max(0, target - total);

  // Projected total if rider continues at current daily pace
  const projectedTotal = Math.round((total / effectiveElapsed) * totalDays);
  const projectedPct = Math.round((projectedTotal / target) * 100);
  const requiredDailyPace = remainingDays > 0 ? (remainingOrders / remainingDays).toFixed(1) : String(remainingOrders);

  // ممتاز: If rider's trajectory will reach or exceed the target (100%+)
  if (projectedTotal >= target) {
    return {
      label: tl('ممتاز'),
      color: 'text-success',
      bg: 'bg-success/10',
      borderColor: 'border-success/30',
      tooltip: tl('التارجت: {{target}} طلب | التوقع بنهاية الشهر: {{projectedTotal}} طلب ({{projectedPct}}%) — أداء ممتاز يسير نحو تحقيق التارجت', { target, projectedTotal, projectedPct }),
    };
  }

  // جيد: If rider's trajectory is close to target (75% to 99%)
  if (projectedTotal >= Math.round(target * 0.75)) {
    return {
      label: tl('جيد'),
      color: 'text-info',
      bg: 'bg-info/10',
      borderColor: 'border-info/30',
      tooltip: tl('التارجت: {{target}} طلب | التوقع بنهاية الشهر: {{projectedTotal}} طلب ({{projectedPct}}%) — أداء جيد (المتبقي: {{remainingOrders}} | المطلوب: {{requiredDailyPace}} طلب/يوم)', { target, projectedTotal, projectedPct, remainingOrders, requiredDailyPace }),
    };
  }

  // ضعيف: If rider's trajectory is far from target (< 75%)
  return {
    label: tl('ضعيف'),
    color: 'text-destructive',
    bg: 'bg-destructive/10',
    borderColor: 'border-destructive/30',
    tooltip: tl('التارجت: {{target}} طلب | التوقع بنهاية الشهر: {{projectedTotal}} طلب ({{projectedPct}}%) — أداء ضعيف بعيد عن التارجت (المطلوب للوصول: {{requiredDailyPace}} طلب/يوم)', { target, projectedTotal, projectedPct, requiredDailyPace }),
  };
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
  employeeTargets?: Record<string, string>;
  daysInMonth?: number;
  year?: number;
  month?: number;
};

const SortIcon = ({ active, dir }: { active: boolean; dir: SortDir }) => {
  if (!active) return <span className="inline-block w-2.5 me-0.5" aria-hidden />;
  return <span className="text-xs me-0.5">{dir === 'asc' ? '↑' : '↓'}</span>;
};

function resolveEmployeeTarget(
  empId: string,
  apps: App[],
  dayArr: number[],
  data: DailyData,
  employeeTargets?: Record<string, string>
): number {
  if (!employeeTargets) return 0;

  let maxOrders = -1;
  let primaryAppId: string | null = null;

  for (const app of apps) {
    const appOrders = dayArr.reduce((s, d) => s + (data[`${empId}::${app.id}::${d}`] ?? 0), 0);
    if (appOrders > maxOrders) {
      maxOrders = appOrders;
      primaryAppId = app.id;
    }
  }

  if (primaryAppId && employeeTargets[primaryAppId]) {
    const val = Number.parseInt(employeeTargets[primaryAppId], 10) || 0;
    if (val > 0) return val;
  }

  for (const app of apps) {
    const val = Number.parseInt(employeeTargets[app.id] || '0', 10);
    if (val > 0) return val;
  }

  return 0;
}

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
  employeeTargets,
  daysInMonth,
  year,
  month,
}: Readonly<Props>) => {
  const tl = useTl();
  const totalDays = daysInMonth || (dayArr.length > 0 ? dayArr[dayArr.length - 1] : 30);

  // Find the highest day number in the dataset that actually has orders recorded:
  const maxRecordedDay = useMemo(() => {
    let max = 1;
    for (const day of dayArr) {
      const hasAny = apps.some((app) =>
        sortedEmployees.some((e) => (data[`${e.id}::${app.id}::${day}`] ?? 0) > 0)
      );
      if (hasAny) max = day;
    }
    return max;
  }, [apps, data, dayArr, sortedEmployees]);

  const elapsedDays = useMemo(() => {
    const today = year !== undefined && month !== undefined ? todayDayInMonth(year, month) : -1;
    if (today > 0) {
      return Math.min(totalDays, Math.max(today, maxRecordedDay));
    }
    return maxRecordedDay;
  }, [maxRecordedDay, month, totalDays, year]);

  return (
    <table className="dense-grid-table w-full">
      <thead>
        <tr className="border-b-2 border-border bg-muted/40">
          <th className="ta-th py-3 px-1.5 w-10 text-start align-middle">#</th>
          <th className="ta-th py-3 px-1.5 text-foreground text-start align-middle min-w-[110px] cursor-pointer" aria-sort={sortField === 'name' && sortDir ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}><Button variant="ghost" type="button" className="h-auto w-full rounded-sm p-0 text-[inherit] font-[inherit] text-inherit hover:bg-transparent" onClick={() => onSort('name')}>
            {tl('المندوب')}{' '}<SortIcon active={sortField === 'name'} dir={sortDir} />
          </Button></th>
          {apps.map((app) => {
            const c = getAppColor(appColorsList, app.name);
            const appField = `app:${app.id}` as const;
            return (
              <th
                key={app.id}
                aria-sort={sortField === appField && sortDir ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                className="text-start p-3 font-semibold min-w-[90px] border-e border-border/50 cursor-pointer"
              ><Button variant="ghost" type="button" className="h-auto w-full rounded-sm p-0 text-[inherit] font-[inherit] text-inherit hover:bg-transparent" onClick={() => onSort(appField)}>
                <div className="flex items-center justify-start gap-1.5">
                  <ColorBadge label={app.name} bg={c.solid} fg={c.solidText} />
                  <SortIcon active={sortField === appField} dir={sortDir} />
                </div>
              </Button></th>
            );
          })}
          <th className="ta-th py-3 px-1.5 text-primary text-start align-middle min-w-[80px] border-e border-border cursor-pointer" aria-sort={sortField === 'total' && sortDir ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}><Button variant="ghost" type="button" className="h-auto w-full rounded-sm p-0 text-[inherit] font-[inherit] text-inherit hover:bg-transparent" onClick={() => onSort('total')}>
            {tl('الإجمالي')}{' '}<SortIcon active={sortField === 'total'} dir={sortDir} />
          </Button></th>
          <th className="ta-th py-3 px-1.5 min-w-[90px] text-start align-middle">{tl('متوسط يومي')}</th>
          <th className="ta-th py-3 px-1.5 min-w-[115px] text-start align-middle">
            <span className="inline-flex items-center justify-center gap-1">
              {tl('المستوى')}
              <TooltipProvider delayDuration={150}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" type="button" className="inline-flex text-muted-foreground hover:text-foreground p-0 h-4 w-4" aria-label={tl('أساس تصنيف المستوى')}>
                      <Info size={13} />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-[320px] text-start leading-5 p-3" dir="rtl">
                    <p className="font-bold mb-1.5 text-foreground">{tl('التصنيف التنبؤي لقدرة المندوب على تحقيق التارجت:')}</p>
                    <ul className="text-xs space-y-1.5 text-muted-foreground">
                      <li className="flex items-start gap-1.5"><span className="mt-1.5 inline-block size-2 shrink-0 rounded-full bg-success" aria-hidden /><span><strong className="text-foreground">{tl('ممتاز:')}</strong>{' '}{tl('مساره الحالي يحقق 100% أو أكثر من التارجت بنهاية الشهر.')}</span></li>
                      <li className="flex items-start gap-1.5"><span className="mt-1.5 inline-block size-2 shrink-0 rounded-full bg-primary" aria-hidden /><span><strong className="text-foreground">{tl('جيد:')}</strong>{' '}{tl('مساره الحالي يقترب من التارجت (بين 75% إلى 99%).')}</span></li>
                      <li className="flex items-start gap-1.5"><span className="mt-1.5 inline-block size-2 shrink-0 rounded-full bg-destructive" aria-hidden /><span><strong className="text-foreground">{tl('ضعيف:')}</strong>{' '}{tl('مساره الحالي بعيد عن التارجت (أقل من 75%).')}</span></li>
                    </ul>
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
                    <td key={cell.id} className="py-3 px-1.5 text-start align-middle">
                      <Skeleton className="h-4 bg-muted rounded" />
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

          const empTarget = resolveEmployeeTarget(emp.id, apps, dayArr, data, employeeTargets);

          const ability = getRiderTargetAbility({
            total,
            dailyAverage,
            target: empTarget,
            elapsedDays,
            totalDays,
          });

          return (
            <tr key={emp.id} className={`border-b border-border/30 hover:bg-muted/20 ${idx % 2 === 1 ? 'bg-muted/5' : ''}`}>
              <td className="ta-td py-3 px-1.5 text-muted-foreground text-start align-middle font-medium">{idx + 1}</td>
              <td className="py-3 px-1.5 text-start align-middle">
                <div className="flex items-center justify-start gap-2">
                  <span className="font-medium text-foreground whitespace-nowrap" title={emp.name}>
                    {shortName(emp.name)}
                  </span>
                </div>
              </td>
              {apps.map((app) => {
                const appTotal = dayArr.reduce((s, d) => s + (data[`${emp.id}::${app.id}::${d}`] ?? 0), 0);
                return (
                  <td key={app.id} className="ta-td py-3 px-1.5 font-semibold text-start align-middle border-e border-border/30 text-foreground">
                    {appTotal > 0 ? appTotal : <span className="text-muted-foreground">—</span>}
                  </td>
                );
              })}
              <td className="ta-td py-3 px-1.5 font-bold text-start align-middle text-foreground border-e border-border">{Math.max(total, 0)}</td>
              <td className="ta-td py-3 px-1.5 text-start align-middle text-foreground">{displayedAverage}</td>
              <td className="ta-td py-3 px-1.5 text-start align-middle">
                {ability.bg ? (
                  <TooltipProvider delayDuration={150}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span
                          className={`inline-flex items-center text-xs font-bold px-2.5 py-0.5 rounded-full border cursor-help shadow-2xs ${ability.color} ${ability.bg} ${ability.borderColor}`}
                        >
                          {ability.label}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-[340px] text-center font-sans text-xs leading-5 p-2.5" dir="rtl">
                        {ability.tooltip}
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
      {!loading && employeesCount > 0 && (
        <tfoot>
          <tr className="bg-muted/40 font-semibold border-t-2 border-border">
            <td colSpan={2} className="py-3 px-1.5 text-start align-middle">
              <span className="text-sm font-bold text-foreground">{tl('الإجمالي')}</span>
            </td>
            {apps.map((app) => {
              const total = appGrandTotal(app.id);
              return (
                <td key={app.id} className="ta-td py-3 px-1.5 font-bold text-start align-middle border-e border-border/40 text-foreground">
                  {total > 0 ? total : '—'}
                </td>
              );
            })}
            <td className="ta-td py-3 px-1.5 font-bold text-start align-middle text-foreground border-e border-border">{grandTotal}</td>
            <td />
            <td />
          </tr>
        </tfoot>
      )}
    </table>
  );
};

OrdersSummaryTable.displayName = 'OrdersSummaryTable';
