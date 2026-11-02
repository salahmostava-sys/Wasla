/**
 * Shared per-employee/per-day aggregation for the rider-consumption page.
 *
 * الشاشة وتصدير Excel وتقرير الطباعة كانت كل واحدة منها تعيد كتابة نفس التجميع
 * بنفسها — ثلاث نسخ يجب تعديلها معاً، وهو ما أنتج فعلاً تفاوتاً بين إجمالي ورقة
 * Excel ومجموع صفوفها. المصدر الواحد هنا يجعل ذلك مستحيلاً.
 */
import type { DailyRow } from '@modules/fuel/types/fuel.types';
import { daysInMonth } from '@shared/lib/businessMonth';

export type DayMetrics = { km: number; fuel: number };
export type OrderRowLike = { employee_id: string; date: string; orders_count: number };

/** Number of days in `YYYY-MM`; 0 for text that is not a real month, so callers render no day columns. */
export function daysInMonthOf(monthYear: string): number {
  const match = /^(\d{4})-(\d{1,2})$/.exec(monthYear);
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) return 0;
  return daysInMonth(`${match[1]}-${match[2].padStart(2, '0')}`);
}

/** `[1, 2, … n]` for `YYYY-MM`. */
export function buildDayList(monthYear: string): number[] {
  return Array.from({ length: daysInMonthOf(monthYear) }, (_, i) => i + 1);
}

/**
 * Day-of-month for an ISO date.
 *
 * الوقت مثبَّت على منتصف اليوم عمداً: `new Date('2026-07-01')` تُقرأ بتوقيت UTC،
 * فتصير في المناطق ذات الإزاحة السالبة اليوم السابق.
 */
export function dayOfMonth(dateIso: string): number {
  return new Date(`${dateIso}T12:00:00`).getDate();
}

/** employee_id → day → { km, fuel }, summed across every row for that day. */
export function groupDailyByEmployeeDay(daily: DailyRow[]): Map<string, Map<number, DayMetrics>> {
  const byEmpDay = new Map<string, Map<number, DayMetrics>>();
  daily.forEach((row) => {
    const day = dayOfMonth(row.date);
    let dayMap = byEmpDay.get(row.employee_id);
    if (!dayMap) {
      dayMap = new Map<number, DayMetrics>();
      byEmpDay.set(row.employee_id, dayMap);
    }
    const existing = dayMap.get(day) ?? { km: 0, fuel: 0 };
    dayMap.set(day, { km: existing.km + row.km_total, fuel: existing.fuel + row.fuel_cost });
  });
  return byEmpDay;
}

/** employee_id → day → total orders that day. */
export function groupOrdersByEmployeeDay(orders: OrderRowLike[]): Map<string, Map<number, number>> {
  const byEmpDay = new Map<string, Map<number, number>>();
  orders.forEach((row) => {
    const day = dayOfMonth(row.date);
    let dayMap = byEmpDay.get(row.employee_id);
    if (!dayMap) {
      dayMap = new Map<number, number>();
      byEmpDay.set(row.employee_id, dayMap);
    }
    dayMap.set(day, (dayMap.get(day) ?? 0) + Number(row.orders_count));
  });
  return byEmpDay;
}

/** Reads one metric out of a grouped map, defaulting to 0. */
export function readMetric(
  byEmpDay: Map<string, Map<number, DayMetrics>>,
  employeeId: string,
  day: number,
  metric: 'km' | 'fuel',
): number {
  const entry = byEmpDay.get(employeeId)?.get(day);
  return (metric === 'km' ? entry?.km : entry?.fuel) ?? 0;
}

/** Friday/Saturday — the Saudi weekend, shaded in the monthly grids. */
export function isWeekendDay(year: number, month: number, day: number): boolean {
  const weekday = new Date(year, month - 1, day).getDay();
  return weekday === 5 || weekday === 6;
}
