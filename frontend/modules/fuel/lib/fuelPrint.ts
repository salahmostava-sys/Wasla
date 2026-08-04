import { escapeHtml } from '@shared/lib/security';
import type { DailyRow, Employee, MonthlyRow } from '@modules/fuel/types/fuel.types';

type OrderRow = { employee_id: string; date: string; orders_count: number };

export interface FuelPrintParams {
  monthYear: string;
  /** Per-rider monthly totals for the summary section — same rows the on-screen summary tab totals from. */
  monthly: MonthlyRow[];
  /** Raw daily entries, looked up per rider/day across all three sections. */
  daily: DailyRow[];
  dailyOrderRows: OrderRow[];
  /** Riders shown on the fuel/km tabs — already filtered by platform and search, same as on screen. */
  riders: Pick<Employee, 'id' | 'name'>[];
}

function daysInMonth(monthYear: string): number {
  const [year, month] = monthYear.split('-').map(Number);
  return new Date(year, month, 0).getDate();
}

function dayOfMonth(dateIso: string): number {
  return new Date(`${dateIso}T12:00:00`).getDate();
}

/** employee_id -> day -> { km, fuel } aggregated from every daily row for that day. */
function groupDailyByEmployeeDay(daily: DailyRow[]): Map<string, Map<number, { km: number; fuel: number }>> {
  const byEmpDay = new Map<string, Map<number, { km: number; fuel: number }>>();
  daily.forEach((row) => {
    const day = dayOfMonth(row.date);
    if (!byEmpDay.has(row.employee_id)) byEmpDay.set(row.employee_id, new Map());
    const dayMap = byEmpDay.get(row.employee_id)!;
    const existing = dayMap.get(day) ?? { km: 0, fuel: 0 };
    dayMap.set(day, { km: existing.km + row.km_total, fuel: existing.fuel + row.fuel_cost });
  });
  return byEmpDay;
}

/** employee_id -> day -> total orders that day. */
function groupOrdersByEmployeeDay(orders: OrderRow[]): Map<string, Map<number, number>> {
  const byEmpDay = new Map<string, Map<number, number>>();
  orders.forEach((row) => {
    const day = dayOfMonth(row.date);
    if (!byEmpDay.has(row.employee_id)) byEmpDay.set(row.employee_id, new Map());
    const dayMap = byEmpDay.get(row.employee_id)!;
    dayMap.set(day, (dayMap.get(day) ?? 0) + Number(row.orders_count));
  });
  return byEmpDay;
}

const CELL = '—';

function buildSummarySectionHtml(params: {
  days: number[];
  monthly: MonthlyRow[];
  fuelByEmpDay: Map<string, Map<number, { km: number; fuel: number }>>;
  ordersByEmpDay: Map<string, Map<number, number>>;
}): string {
  const { days, monthly, fuelByEmpDay, ordersByEmpDay } = params;
  if (monthly.length === 0) {
    return '<p class="empty">لا توجد بيانات لهذا الشهر</p>';
  }

  const headCells = days.map((d) => `<th colspan="3">اليوم ${d}</th>`).join('');
  const subHeadCells = days
    .map(() => '<th class="sub">بنزين</th><th class="sub">طلبات</th><th class="sub">كم</th>')
    .join('');

  const bodyRows = monthly.map((row) => {
    const cells = days.map((d) => {
      const fuel = fuelByEmpDay.get(row.employee_id)?.get(d)?.fuel ?? 0;
      const orders = ordersByEmpDay.get(row.employee_id)?.get(d) ?? 0;
      const km = fuelByEmpDay.get(row.employee_id)?.get(d)?.km ?? 0;
      return `<td>${fuel > 0 ? fuel : CELL}</td><td>${orders > 0 ? orders : CELL}</td><td>${km > 0 ? km : CELL}</td>`;
    }).join('');
    const costPerOrder = row.orders_count > 0 ? row.fuel_cost / row.orders_count : 0;
    const costPerOrderCell = costPerOrder > 0 ? `${costPerOrder.toFixed(2)} ر.س` : CELL;
    return `<tr><td class="name">${escapeHtml(row.employee_name)}</td>${cells}<td class="total">${row.fuel_cost.toLocaleString('en-US')}</td><td class="total">${row.orders_count.toLocaleString('en-US')}</td><td class="total">${row.km_total.toLocaleString('en-US')}</td><td class="total">${costPerOrderCell}</td></tr>`;
  }).join('');

  return `
    <table class="fuel-print-table">
      <thead>
        <tr><th rowspan="2" class="name">المندوب</th>${headCells}<th colspan="4">الإجمالي</th></tr>
        <tr>${subHeadCells}<th class="sub">بنزين</th><th class="sub">طلبات</th><th class="sub">كم</th><th class="sub">معدل الاستهلاك</th></tr>
      </thead>
      <tbody>${bodyRows}</tbody>
    </table>`;
}

function buildMetricSectionHtml(params: {
  metric: 'km' | 'fuel';
  days: number[];
  riders: Pick<Employee, 'id' | 'name'>[];
  fuelByEmpDay: Map<string, Map<number, { km: number; fuel: number }>>;
}): string {
  const { metric, days, riders, fuelByEmpDay } = params;
  if (riders.length === 0) {
    return '<p class="empty">لا يوجد مناديب لعرضهم</p>';
  }

  const sorted = [...riders].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const unit = metric === 'km' ? 'كم' : 'ر.س';

  const headCells = days.map((d) => `<th>${d}</th>`).join('');
  const bodyRows = sorted.map((rider) => {
    let total = 0;
    const cells = days.map((d) => {
      const entry = fuelByEmpDay.get(rider.id)?.get(d);
      const value = (metric === 'km' ? entry?.km : entry?.fuel) ?? 0;
      total += value;
      return `<td>${value > 0 ? value : CELL}</td>`;
    }).join('');
    return `<tr><td class="name">${escapeHtml(rider.name)}</td>${cells}<td class="total">${total.toLocaleString('en-US')}</td></tr>`;
  }).join('');

  return `
    <table class="fuel-print-table">
      <thead>
        <tr><th class="name">المندوب</th>${headCells}<th>الإجمالي (${unit})</th></tr>
      </thead>
      <tbody>${bodyRows}</tbody>
    </table>`;
}

export const FUEL_PRINT_CSS = `
  @page { size: landscape; margin: 10mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Droid Arabic Kufi', 'Tajawal', Arial, sans-serif; direction: rtl; color: #061735; font-size: 10px; }
  h1 { font-size: 16px; text-align: center; margin-bottom: 4px; }
  p.sub { text-align: center; color: #475569; margin-bottom: 16px; font-size: 11px; }
  h2.section-title { font-size: 13px; margin: 18px 0 8px; padding-bottom: 4px; border-bottom: 2px solid #1f54ad; color: #1f54ad; page-break-before: always; }
  h2.section-title:first-of-type { page-break-before: auto; }
  table.fuel-print-table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  table.fuel-print-table th, table.fuel-print-table td { border: 1px solid #cbd5e1; padding: 3px 4px; text-align: center; white-space: nowrap; }
  table.fuel-print-table th { background: #f1f5f9; font-weight: 700; }
  table.fuel-print-table th.sub { background: #f8fafc; font-weight: 600; font-size: 9px; }
  table.fuel-print-table td.name, table.fuel-print-table th.name { text-align: right; font-weight: 600; white-space: nowrap; }
  table.fuel-print-table td.total { font-weight: 700; background: #eff6ff; color: #1f54ad; }
  p.empty { text-align: center; color: #64748b; padding: 20px; }
  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
`;

/** Builds one print document covering the summary, fuel and km tabs for a month, in that order. */
export function buildFuelPrintDocument(params: FuelPrintParams): { title: string; bodyHtml: string } {
  const { monthYear, monthly, daily, dailyOrderRows, riders } = params;
  const days = Array.from({ length: daysInMonth(monthYear) }, (_, i) => i + 1);
  const fuelByEmpDay = groupDailyByEmployeeDay(daily);
  const ordersByEmpDay = groupOrdersByEmployeeDay(dailyOrderRows);

  const title = `تقرير استهلاك المناديب — ${monthYear}`;
  const bodyHtml = `
    <h1>${escapeHtml(title)}</h1>
    <p class="sub">تم إخراج التقرير في ${escapeHtml(new Date().toLocaleString('ar-SA'))}</p>

    <h2 class="section-title">الملخص</h2>
    ${buildSummarySectionHtml({ days, monthly, fuelByEmpDay, ordersByEmpDay })}

    <h2 class="section-title">البنزين</h2>
    ${buildMetricSectionHtml({ metric: 'fuel', days, riders, fuelByEmpDay })}

    <h2 class="section-title">الكيلومترات</h2>
    ${buildMetricSectionHtml({ metric: 'km', days, riders, fuelByEmpDay })}
  `;

  return { title, bodyHtml };
}
