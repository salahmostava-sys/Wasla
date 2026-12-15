import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { DailyRow, MonthlyRow } from '@modules/fuel/types/fuel.types';
import { formatFuelNumber } from '@modules/fuel/lib/fuelCalculations';
import {
  buildDayList,
  groupDailyByEmployeeDay,
  groupOrdersByEmployeeDay,
  isWeekendDay,
  type OrderRowLike,
} from '@modules/fuel/lib/fuelAggregation';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import { tl } from '@app/i18n/literals';

type Props = Readonly<{
  monthly: MonthlyRow[];
  daily: DailyRow[];
  dailyOrderRows: OrderRowLike[];
  monthYear: string;
}>;

type DayTotals = { fuel: number; orders: number; km: number };

const HEAD_CELL = 'ta-th px-1 py-1.5 font-medium text-center border-e border-border/20 min-w-[40px]';
const TOTAL_HEAD_CELL = 'ta-th px-1 py-1.5 font-bold text-center border-e border-primary/20 bg-primary/5 min-w-[50px] text-primary';
const DATA_CELL = 'ta-td text-center font-sans font-bold tabular-nums tracking-tight';
const ROW_TOTAL_CELL = `${DATA_CELL} border-e border-border/20 bg-primary/5 text-primary`;
const GRAND_TOTAL_CELL = `${DATA_CELL} border-e border-primary/30 bg-primary/20 text-primary`;

/** A footer metric: the value when positive, otherwise a muted dot. */
function MetricValue({ value, className, children }: Readonly<{ value: number; className: string; children: React.ReactNode }>) {
  return value > 0
    ? <span className={className}>{children}</span>
    : <span className="text-muted-foreground/60">·</span>;
}

/** The three-metric monthly grid: fuel, orders and km per rider per day, with row and column totals. */
export function FuelSummaryTable({ monthly, daily, dailyOrderRows, monthYear }: Props) {
  const { t } = useTranslation();
  const [year, month] = monthYear.split('-').map(Number);

  const days = useMemo(() => buildDayList(monthYear), [monthYear]);
  const fuelByEmpDay = useMemo(() => groupDailyByEmployeeDay(daily), [daily]);
  const ordersByEmpDay = useMemo(() => groupOrdersByEmployeeDay(dailyOrderRows), [dailyOrderRows]);

  /**
   * إجماليات الأعمدة والصف الأخير تُحسب مرة واحدة لكل تغيّر بيانات. كانت تُحسب
   * داخل الـ JSX، أي حلقة على كل المناديب داخل كل يوم في كل إعادة رسم — فكل ضغطة
   * حرف في مربع البحث كانت تعيد الحساب بالكامل.
   */
  const { dayTotals, grandFuel, grandOrders, grandKm } = useMemo(() => {
    const totals = new Map<number, DayTotals>(days.map((d) => [d, { fuel: 0, orders: 0, km: 0 }]));
    let fuelSum = 0;
    let ordersSum = 0;
    let kmSum = 0;

    monthly.forEach((row) => {
      days.forEach((d) => {
        const entry = fuelByEmpDay.get(row.employee_id)?.get(d);
        const dayTotal = totals.get(d);
        if (!dayTotal) return;
        dayTotal.fuel += entry?.fuel ?? 0;
        dayTotal.km += entry?.km ?? 0;
        dayTotal.orders += ordersByEmpDay.get(row.employee_id)?.get(d) ?? 0;
      });
      fuelSum += row.fuel_cost;
      ordersSum += row.orders_count;
      kmSum += row.km_total;
    });

    return { dayTotals: totals, grandFuel: fuelSum, grandOrders: ordersSum, grandKm: kmSum };
  }, [monthly, days, fuelByEmpDay, ordersByEmpDay]);

  const weekendDays = useMemo(
    () => new Set(days.filter((d) => isWeekendDay(year, month, d))),
    [days, year, month],
  );

  if (monthly.length === 0) {
    return <TableStatusPanel status="empty" title={t('fuelNoDataThisMonth')} description={tl('استورد ملف استهلاك هذا الشهر من زر الاستيراد، أو اختر شهراً آخر.')} />;
  }

  const grandCostPerOrder = grandOrders > 0 ? grandFuel / grandOrders : 0;

  return (
    <div className="overflow-x-auto relative scrollbar-thin pb-4">
      <table className="dense-grid-table w-full" style={{ minWidth: `${days.length * 120 + 200}px` }}>
        <thead className="sticky top-0 z-30">
          <tr className="bg-muted border-b border-border/40">
            <th rowSpan={2} className="ta-th text-start font-medium sticky start-0 bg-muted z-30 min-w-[150px] border-e-2 border-border/50">
              {t('rider')}
            </th>
            {days.map((d) => (
              <th key={d} colSpan={3} className="text-center py-1.5 border-e-2 border-border/40 font-bold bg-muted">
                {t('fuelDayNumber', { day: d })}
              </th>
            ))}
            <th colSpan={4} className="text-center py-1.5 border-border/40 font-bold bg-primary/10 text-primary shadow-sm">
              {t('total')}
            </th>
          </tr>
          <tr className="bg-muted border-b-2 border-border/60">
            {days.map((d) => (
              <React.Fragment key={`sub-${d}`}>
                <th className={`${HEAD_CELL} text-warning `}>{t('gasoline')}</th>
                <th className={`${HEAD_CELL} text-info`}>{t('orders')}</th>
                <th className={`${HEAD_CELL} border-e-2 border-border/40 text-foreground`}>{t('kmShort')}</th>
              </React.Fragment>
            ))}
            <th className={TOTAL_HEAD_CELL}>{t('gasoline')}</th>
            <th className={TOTAL_HEAD_CELL}>{t('orders')}</th>
            <th className={TOTAL_HEAD_CELL}>{t('kmShort')}</th>
            <th className={`${TOTAL_HEAD_CELL} min-w-[95px]`} title={t('fuelConsumptionRateHint')}>
              {t('fuelConsumptionRate')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/30">
          {monthly.map((row, idx) => {
            const costPerOrder = row.orders_count > 0 ? row.fuel_cost / row.orders_count : 0;
            const striped = idx % 2 === 1;
            return (
              <tr key={row.employee_id} className={`hover:bg-muted/30 transition-colors ${striped ? 'bg-muted/10' : ''}`}>
                <td className="ta-td font-semibold sticky start-0 border-e-2 border-border/50 z-10 whitespace-nowrap bg-card">
                  <Link to={`/employees?employee=${row.employee_id}`} className="hover:text-primary hover:underline">
                    {row.employee_name}
                  </Link>
                </td>
                {days.map((d) => {
                  const entry = fuelByEmpDay.get(row.employee_id)?.get(d);
                  const fuel = entry?.fuel ?? 0;
                  const km = entry?.km ?? 0;
                  const orders = ordersByEmpDay.get(row.employee_id)?.get(d) ?? 0;
                  const bgClass = weekendDays.has(d) ? 'bg-muted/30' : '';
                  return (
                    <React.Fragment key={d}>
                      <td className={`${DATA_CELL} border-e border-border/20 ${bgClass}`}>
                        {fuel > 0 ? <span className="font-medium text-warning ">{formatFuelNumber(fuel)}</span> : <span className="text-muted-foreground/60">·</span>}
                      </td>
                      <td className={`${DATA_CELL} border-e border-border/20 ${bgClass}`}>
                        {orders > 0 ? <span className="font-medium text-info">{orders}</span> : <span className="text-muted-foreground/60">·</span>}
                      </td>
                      <td className={`${DATA_CELL} border-e-2 border-border/40 ${bgClass}`}>
                        {km > 0 ? <span className="font-medium text-foreground">{formatFuelNumber(km)}</span> : <span className="text-muted-foreground/60">·</span>}
                      </td>
                    </React.Fragment>
                  );
                })}
                <td className={ROW_TOTAL_CELL}>{formatFuelNumber(row.fuel_cost)}</td>
                <td className={ROW_TOTAL_CELL}>{row.orders_count.toLocaleString('en-US')}</td>
                <td className={ROW_TOTAL_CELL}>{formatFuelNumber(row.km_total)}</td>
                <td className={`${DATA_CELL} bg-primary/10 text-primary`} title={t('fuelPerOrderUnit', { value: costPerOrder.toFixed(2) })}>
                  {costPerOrder > 0 ? t('fuelCurrencyAmount', { value: costPerOrder.toFixed(2) }) : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="sticky bottom-0 z-30 font-bold">
          <tr className="bg-primary/10 border-t-2 border-primary/40 text-primary shadow-card">
            <td className="ta-td text-start font-bold sticky start-0 bg-primary/15 backdrop-blur-md z-30 border-e-2 border-primary/50 whitespace-nowrap">
              {t('grandTotal')}
            </td>
            {days.map((d) => {
              const totals = dayTotals.get(d);
              if (!totals) return null;
              const bgClass = weekendDays.has(d) ? 'bg-primary/20' : 'bg-primary/10';
              return (
                <React.Fragment key={`tot-${d}`}>
                  <td className={`${DATA_CELL} border-e border-primary/20 ${bgClass}`}>
                    <MetricValue value={totals.fuel} className="font-bold text-warning ">{formatFuelNumber(totals.fuel)}</MetricValue>
                  </td>
                  <td className={`${DATA_CELL} border-e border-primary/20 ${bgClass}`}>
                    <MetricValue value={totals.orders} className="font-bold text-info">{totals.orders.toLocaleString('en-US')}</MetricValue>
                  </td>
                  <td className={`${DATA_CELL} border-e-2 border-primary/40 ${bgClass}`}>
                    <MetricValue value={totals.km} className="font-bold text-foreground">{formatFuelNumber(totals.km)}</MetricValue>
                  </td>
                </React.Fragment>
              );
            })}
            <td className={GRAND_TOTAL_CELL}>{formatFuelNumber(grandFuel)}</td>
            <td className={GRAND_TOTAL_CELL}>{grandOrders.toLocaleString('en-US')}</td>
            <td className={GRAND_TOTAL_CELL}>{formatFuelNumber(grandKm)}</td>
            <td className={`${DATA_CELL} bg-primary/25 text-primary`} title={t('fuelAverageRiderConsumption', { value: grandCostPerOrder.toFixed(2) })}>
              {grandCostPerOrder > 0 ? t('fuelCurrencyAmount', { value: grandCostPerOrder.toFixed(2) }) : '—'}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
