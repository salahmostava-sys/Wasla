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

const CELL = '·';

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

  // Daily totals across all riders
  const totalCells = days.map((d) => {
    let dayFuel = 0;
    let dayOrders = 0;
    let dayKm = 0;
    monthly.forEach((row) => {
      dayFuel += fuelByEmpDay.get(row.employee_id)?.get(d)?.fuel ?? 0;
      dayOrders += ordersByEmpDay.get(row.employee_id)?.get(d) ?? 0;
      dayKm += fuelByEmpDay.get(row.employee_id)?.get(d)?.km ?? 0;
    });
    return `<td>${dayFuel > 0 ? dayFuel : CELL}</td><td>${dayOrders > 0 ? dayOrders : CELL}</td><td>${dayKm > 0 ? dayKm : CELL}</td>`;
  }).join('');

  let grandFuel = 0;
  let grandOrders = 0;
  let grandKm = 0;
  monthly.forEach((row) => {
    grandFuel += row.fuel_cost;
    grandOrders += row.orders_count;
    grandKm += row.km_total;
  });
  const grandCostPerOrder = grandOrders > 0 ? grandFuel / grandOrders : 0;
  const grandCostCell = grandCostPerOrder > 0 ? `${grandCostPerOrder.toFixed(2)} ر.س` : CELL;

  const footerRow = `<tr class="grand-total"><td class="name">الإجمالي الكلي</td>${totalCells}<td class="total">${grandFuel.toLocaleString('en-US')}</td><td class="total">${grandOrders.toLocaleString('en-US')}</td><td class="total">${grandKm.toLocaleString('en-US')}</td><td class="total">${grandCostCell}</td></tr>`;

  return `
    <table class="fuel-print-table">
      <thead>
        <tr><th rowspan="2" class="name">المندوب</th>${headCells}<th colspan="4" class="total-group-head">الإجمالي</th></tr>
        <tr>${subHeadCells}<th class="total-sub">بنزين</th><th class="total-sub">طلبات</th><th class="total-sub">كم</th><th class="total-sub">معدل الاستهلاك</th></tr>
      </thead>
      <tbody>${bodyRows}</tbody>
      <tfoot>${footerRow}</tfoot>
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

  let totalSum = 0;
  const totalMetricCells = days.map((d) => {
    let daySum = 0;
    sorted.forEach((rider) => {
      const entry = fuelByEmpDay.get(rider.id)?.get(d);
      daySum += (metric === 'km' ? entry?.km : entry?.fuel) ?? 0;
    });
    totalSum += daySum;
    return `<td>${daySum > 0 ? daySum : CELL}</td>`;
  }).join('');

  const footerRow = `<tr class="grand-total"><td class="name">الإجمالي الكلي</td>${totalMetricCells}<td class="total">${totalSum.toLocaleString('en-US')}</td></tr>`;

  return `
    <table class="fuel-print-table">
      <thead>
        <tr><th class="name">المندوب</th>${headCells}<th class="total-group-head">الإجمالي (${unit})</th></tr>
      </thead>
      <tbody>${bodyRows}</tbody>
      <tfoot>${footerRow}</tfoot>
    </table>`;
}

export const FUEL_PRINT_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Tajawal:wght@400;600;700;800;900&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap');
  @page {
    size: A4 landscape !important;
    margin: 6mm 8mm 8mm 8mm;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    font-family: 'Tajawal', 'IBM Plex Sans Arabic', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    direction: rtl;
    color: #0F172A;
    background: #FFFFFF;
    font-size: 9px;
    line-height: 1.35;
    font-variant-numeric: tabular-nums;
  }

  /* Header Container */
  .print-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 10px;
    margin-bottom: 12px;
    border-bottom: 2px solid #E2E8F0;
  }
  .brand-logo-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: #1E3A8A;
    color: #FFFFFF;
    padding: 6px 14px;
    border-radius: 8px;
    font-weight: 700;
    font-size: 13px;
  }
  .header-titles {
    text-align: right;
  }
  .header-titles h1 {
    font-size: 17px;
    font-weight: 700;
    color: #0F172A;
    margin-bottom: 2px;
  }
  .header-titles p {
    font-size: 10px;
    color: #64748B;
  }
  .header-meta {
    text-align: left;
    font-size: 9.5px;
    color: #475569;
  }
  .meta-badge {
    display: inline-block;
    background: #EFF6FF;
    color: #1D4ED8;
    border: 1px solid #BFDBFE;
    font-weight: 700;
    padding: 3px 10px;
    border-radius: 20px;
    font-size: 10.5px;
    margin-bottom: 3px;
  }

  /* Executive KPI Cards Grid */
  .print-kpi-grid {
    display: flex;
    gap: 12px;
    margin-bottom: 14px;
    page-break-inside: avoid;
  }
  .kpi-card {
    flex: 1;
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-radius: 8px;
    padding: 8px 12px;
    display: flex;
    flex-direction: column;
  }
  .kpi-card.highlight {
    background: #EFF6FF;
    border-color: #BFDBFE;
  }
  .kpi-label {
    font-size: 9px;
    font-weight: 600;
    color: #64748B;
    margin-bottom: 3px;
  }
  .kpi-card.highlight .kpi-label {
    color: #1E40AF;
  }
  .kpi-value {
    font-size: 14px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: #0F172A;
  }
  .kpi-value.text-orange { color: #C2410C; }
  .kpi-value.text-blue { color: #1D4ED8; }
  .kpi-value.text-primary { color: #1E3A8A; }

  /* Section Titles */
  h2.section-title {
    font-size: 12.5px;
    font-weight: 700;
    margin: 14px 0 8px;
    padding: 4px 10px;
    background: #F1F5F9;
    border-right: 4px solid #1D4ED8;
    border-radius: 0 6px 6px 0;
    color: #0F172A;
    page-break-before: always;
  }
  h2.section-title:first-of-type { page-break-before: auto; }

  /* Tables */
  table.fuel-print-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    margin-bottom: 12px;
    border: 1px solid #CBD5E1;
    border-radius: 6px;
    overflow: hidden;
  }
  table.fuel-print-table th, table.fuel-print-table td {
    border-bottom: 1px solid #E2E8F0;
    border-left: 1px solid #E2E8F0;
    padding: 3.5px 4px;
    text-align: center;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  table.fuel-print-table th:last-child, table.fuel-print-table td:last-child {
    border-left: none;
  }
  table.fuel-print-table tr:last-child td {
    border-bottom: none;
  }
  table.fuel-print-table th {
    background: #0F172A;
    color: #FFFFFF;
    font-weight: 700;
    font-size: 9.5px;
    padding: 5px 4px;
  }
  table.fuel-print-table th.sub {
    background: #F1F5F9;
    color: #334155;
    font-weight: 600;
    font-size: 8.5px;
    border-bottom: 2px solid #CBD5E1;
  }
  table.fuel-print-table th.total-group-head {
    background: #1E3A8A;
    color: #FFFFFF;
  }
  table.fuel-print-table th.total-sub {
    background: #DBEAFE;
    color: #1E40AF;
    font-weight: 700;
    font-size: 8.5px;
    border-bottom: 2px solid #93C5FD;
  }
  table.fuel-print-table td.name, table.fuel-print-table th.name {
    text-align: right;
    font-weight: 600;
    white-space: nowrap;
    padding-right: 8px;
    background: #FFFFFF;
  }
  table.fuel-print-table tr:nth-child(even) td {
    background: #F8FAFC;
  }
  table.fuel-print-table tr:nth-child(even) td.name {
    background: #F8FAFC;
  }
  table.fuel-print-table td.total {
    font-weight: 700;
    background: #EFF6FF !important;
    color: #1D4ED8;
    border-left-color: #BFDBFE;
  }
  p.empty { text-align: center; color: #64748B; padding: 20px; font-size: 11px; }

  .print-footer {
    margin-top: 14px;
    padding-top: 8px;
    border-top: 1px dashed #CBD5E1;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 8.5px;
    color: #94A3B8;
  }

  @media print {
    @page {
      size: A4 landscape !important;
      margin: 6mm 8mm 8mm 8mm;
    }
    html, body {
      width: 100%;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
  }
`;

/** Builds one print document covering the summary, fuel and km tabs for a month, in that order. */
export function buildFuelPrintDocument(params: FuelPrintParams): { title: string; bodyHtml: string } {
  const { monthYear, monthly, daily, dailyOrderRows, riders } = params;
  const days = Array.from({ length: daysInMonth(monthYear) }, (_, i) => i + 1);
  const fuelByEmpDay = groupDailyByEmployeeDay(daily);
  const ordersByEmpDay = groupOrdersByEmployeeDay(dailyOrderRows);

  let totalFuel = 0;
  let totalOrders = 0;
  let totalKm = 0;

  monthly.forEach((row) => {
    totalFuel += row.fuel_cost;
    totalOrders += row.orders_count;
    totalKm += row.km_total;
  });

  const avgCostPerOrder = totalOrders > 0 ? totalFuel / totalOrders : 0;
  const nowFormatted = new Date().toLocaleString('ar-SA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const title = `تقرير استهلاك المناديب — ${monthYear}`;
  const bodyHtml = `
    <div class="print-header">
      <div class="header-titles">
        <h1>تقرير استهلاك المناديب وتكلفة الوقود</h1>
        <p>نظام وصلة لإدارة الأسطول والعمليات التشغيلية</p>
      </div>
      <div class="header-meta">
        <span class="meta-badge">شهر ${escapeHtml(monthYear)}</span>
        <div>تاريخ التصدير: ${escapeHtml(nowFormatted)}</div>
      </div>
      <div class="brand-logo-badge">
        <span>وصلة | WASLA</span>
      </div>
    </div>

    <div class="print-kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">إجمالي الوقود</span>
        <span class="kpi-value text-orange">${totalFuel.toLocaleString('en-US')} ر.س</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">إجمالي الطلبات</span>
        <span class="kpi-value text-blue">${totalOrders.toLocaleString('en-US')} طلب</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">إجمالي المسافة</span>
        <span class="kpi-value text-primary">${totalKm.toLocaleString('en-US')} كم</span>
      </div>
      <div class="kpi-card highlight">
        <span class="kpi-label">معدل الاستهلاك (وقود/طلب)</span>
        <span class="kpi-value text-primary">${avgCostPerOrder > 0 ? `${avgCostPerOrder.toFixed(2)} ر.س / طلب` : '—'}</span>
      </div>
    </div>

    <h2 class="section-title">الملخص</h2>
    ${buildSummarySectionHtml({ days, monthly, fuelByEmpDay, ordersByEmpDay })}

    <h2 class="section-title">البنزين</h2>
    ${buildMetricSectionHtml({ metric: 'fuel', days, riders, fuelByEmpDay })}

    <h2 class="section-title">الكيلومترات</h2>
    ${buildMetricSectionHtml({ metric: 'km', days, riders, fuelByEmpDay })}

    <div class="print-footer">
      <span>تقرير رسمي صادر من منصة وصلة (Wasla Fleet Platform)</span>
      <span>صفحة 1 من 1</span>
    </div>
  `;

  return { title, bodyHtml };
}
