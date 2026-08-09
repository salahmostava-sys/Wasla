import { createWorkbook, downloadWorkbook } from '@shared/lib/xlsx';
import type { DailyRow, Employee, MonthlyRow } from '@modules/fuel/types/fuel.types';

type OrderRow = { employee_id: string; date: string; orders_count: number };

export interface FuelExcelParams {
  monthYear: string;
  monthly: MonthlyRow[];
  daily: DailyRow[];
  dailyOrderRows: OrderRow[];
  riders: Pick<Employee, 'id' | 'name'>[];
}

function daysInMonth(monthYear: string): number {
  const [year, month] = monthYear.split('-').map(Number);
  return new Date(year, month, 0).getDate();
}

function dayOfMonth(dateIso: string): number {
  return new Date(`${dateIso}T12:00:00`).getDate();
}

const EMPLOYEE_LABEL = 'المندوب';
const GRAND_TOTAL_LABEL = 'الإجمالي الكلي';
const TOTAL_FUEL_HEADER = 'إجمالي البنزين (ر.س)';
const TOTAL_ORDERS_HEADER = 'إجمالي الطلبات';
const TOTAL_KM_HEADER = 'إجمالي الكيلومترات (كم)';
const TOTAL_KM_SUMMARY_HEADER = 'إجمالي الكيلومترات';
const CONSUMPTION_RATE_HEADER = 'معدل الاستهلاك (ر.س/طلب)';

export async function exportFuelToExcel(params: FuelExcelParams): Promise<void> {
  const { monthYear, monthly, daily, dailyOrderRows, riders } = params;
  const numDays = daysInMonth(monthYear);
  const days = Array.from({ length: numDays }, (_, i) => i + 1);

  // Group daily records by employee -> day
  const fuelByEmpDay = new Map<string, Map<number, { km: number; fuel: number }>>();
  daily.forEach((row) => {
    const day = dayOfMonth(row.date);
    if (!fuelByEmpDay.has(row.employee_id)) fuelByEmpDay.set(row.employee_id, new Map());
    const dayMap = fuelByEmpDay.get(row.employee_id)!;
    const existing = dayMap.get(day) ?? { km: 0, fuel: 0 };
    dayMap.set(day, { km: existing.km + row.km_total, fuel: existing.fuel + row.fuel_cost });
  });

  // Group orders by employee -> day
  const ordersByEmpDay = new Map<string, Map<number, number>>();
  dailyOrderRows.forEach((row) => {
    const day = dayOfMonth(row.date);
    if (!ordersByEmpDay.has(row.employee_id)) ordersByEmpDay.set(row.employee_id, new Map());
    const dayMap = ordersByEmpDay.get(row.employee_id)!;
    dayMap.set(day, (dayMap.get(day) ?? 0) + Number(row.orders_count));
  });

  /* ── 1. Summary Sheet Rows ────────────────────────────────────────────── */
  const summaryRows: Record<string, string | number>[] = [];
  const dayTotals: Record<number, { fuel: number; orders: number; km: number }> = {};
  days.forEach((d) => { dayTotals[d] = { fuel: 0, orders: 0, km: 0 }; });

  monthly.forEach((row) => {
    const r: Record<string, string | number> = { [EMPLOYEE_LABEL]: row.employee_name };
    days.forEach((d) => {
      const fuel = fuelByEmpDay.get(row.employee_id)?.get(d)?.fuel ?? 0;
      const orders = ordersByEmpDay.get(row.employee_id)?.get(d) ?? 0;
      const km = fuelByEmpDay.get(row.employee_id)?.get(d)?.km ?? 0;

      r[`يوم ${d} - بنزين`] = fuel || 0;
      r[`يوم ${d} - طلبات`] = orders || 0;
      r[`يوم ${d} - كم`] = km || 0;

      dayTotals[d].fuel += fuel;
      dayTotals[d].orders += orders;
      dayTotals[d].km += km;
    });

    const costPerOrder = row.orders_count > 0 ? row.fuel_cost / row.orders_count : 0;
    r[TOTAL_FUEL_HEADER] = row.fuel_cost;
    r[TOTAL_ORDERS_HEADER] = row.orders_count;
    r[TOTAL_KM_SUMMARY_HEADER] = row.km_total;
    r[CONSUMPTION_RATE_HEADER] = costPerOrder > 0 ? Number(costPerOrder.toFixed(2)) : 0;

    summaryRows.push(r);
  });

  // Grand total row for Summary
  let grandFuel = 0;
  let grandOrders = 0;
  let grandKm = 0;
  monthly.forEach((r) => {
    grandFuel += r.fuel_cost;
    grandOrders += r.orders_count;
    grandKm += r.km_total;
  });
  const grandCostPerOrder = grandOrders > 0 ? grandFuel / grandOrders : 0;

  const grandSummaryRow: Record<string, string | number> = { [EMPLOYEE_LABEL]: GRAND_TOTAL_LABEL };
  days.forEach((d) => {
    grandSummaryRow[`يوم ${d} - بنزين`] = dayTotals[d].fuel;
    grandSummaryRow[`يوم ${d} - طلبات`] = dayTotals[d].orders;
    grandSummaryRow[`يوم ${d} - كم`] = dayTotals[d].km;
  });
  grandSummaryRow[TOTAL_FUEL_HEADER] = grandFuel;
  grandSummaryRow[TOTAL_ORDERS_HEADER] = grandOrders;
  grandSummaryRow[TOTAL_KM_SUMMARY_HEADER] = grandKm;
  grandSummaryRow[CONSUMPTION_RATE_HEADER] = grandCostPerOrder > 0 ? Number(grandCostPerOrder.toFixed(2)) : 0;

  summaryRows.push(grandSummaryRow);

  /* ── 2. Fuel Metric Sheet Rows ────────────────────────────────────────── */
  const sortedRiders = [...riders].sort((a, b) => a.name.localeCompare(b.name, 'ar'));

  const fuelSheetRows: Record<string, string | number>[] = [];
  const dayFuelTotals: Record<number, number> = {};
  days.forEach((d) => { dayFuelTotals[d] = 0; });

  sortedRiders.forEach((rider) => {
    const r: Record<string, string | number> = { [EMPLOYEE_LABEL]: rider.name };
    let rowTotal = 0;
    days.forEach((d) => {
      const fuel = fuelByEmpDay.get(rider.id)?.get(d)?.fuel ?? 0;
      r[`يوم ${d}`] = fuel || 0;
      rowTotal += fuel;
      dayFuelTotals[d] += fuel;
    });
    r[TOTAL_FUEL_HEADER] = rowTotal;
    fuelSheetRows.push(r);
  });

  const grandFuelRow: Record<string, string | number> = { [EMPLOYEE_LABEL]: GRAND_TOTAL_LABEL };
  days.forEach((d) => { grandFuelRow[`يوم ${d}`] = dayFuelTotals[d]; });
  grandFuelRow[TOTAL_FUEL_HEADER] = grandFuel;
  fuelSheetRows.push(grandFuelRow);

  /* ── 3. KM Metric Sheet Rows ──────────────────────────────────────────── */
  const kmSheetRows: Record<string, string | number>[] = [];
  const dayKmTotals: Record<number, number> = {};
  days.forEach((d) => { dayKmTotals[d] = 0; });

  sortedRiders.forEach((rider) => {
    const r: Record<string, string | number> = { [EMPLOYEE_LABEL]: rider.name };
    let rowTotal = 0;
    days.forEach((d) => {
      const km = fuelByEmpDay.get(rider.id)?.get(d)?.km ?? 0;
      r[`يوم ${d}`] = km || 0;
      rowTotal += km;
      dayKmTotals[d] += km;
    });
    r[TOTAL_KM_HEADER] = rowTotal;
    kmSheetRows.push(r);
  });

  const grandKmRow: Record<string, string | number> = { [EMPLOYEE_LABEL]: GRAND_TOTAL_LABEL };
  days.forEach((d) => { grandKmRow[`يوم ${d}`] = dayKmTotals[d]; });
  grandKmRow[TOTAL_KM_HEADER] = grandKm;
  kmSheetRows.push(grandKmRow);

  /* ── Create Workbook & Append Sheets (Fuel & KM only) ────────────────── */
  const wb = await createWorkbook();

  const appendJsonSheet = (name: string, rows: Record<string, string | number>[]) => {
    const ws = wb.addWorksheet(name);
    if (rows.length > 0) {
      const headers = Object.keys(rows[0]);
      ws.addRow(headers);
      rows.forEach((row) => {
        ws.addRow(headers.map((h) => row[h] ?? ''));
      });
    }
  };

  appendJsonSheet('البنزين', fuelSheetRows);
  appendJsonSheet('الكيلومترات', kmSheetRows);

  await downloadWorkbook(wb, `استهلاك_المناديب_${monthYear}.xlsx`);
}
