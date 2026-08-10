import { createWorkbook, downloadWorkbook } from '@shared/lib/xlsx';
import type { DailyRow, Employee, MonthlyRow } from '@modules/fuel/types/fuel.types';
import {
  buildDayList,
  groupDailyByEmployeeDay,
  groupOrdersByEmployeeDay,
  readMetric,
  type OrderRowLike as OrderRow,
} from '@modules/fuel/lib/fuelAggregation';

export interface FuelExcelParams {
  monthYear: string;
  monthly: MonthlyRow[];
  daily: DailyRow[];
  dailyOrderRows: OrderRow[];
  riders: Pick<Employee, 'id' | 'name'>[];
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
  const days = buildDayList(monthYear);
  const fuelByEmpDay = groupDailyByEmployeeDay(daily);
  const ordersByEmpDay = groupOrdersByEmployeeDay(dailyOrderRows);

  /**
   * ── 1. ورقة الملخص ───────────────────────────────────────────────────────
   * تطابق قسم الملخص في تقرير الطباعة. كانت تُحسَب بالكامل ثم لا تُضاف للمصنّف
   * أبداً، فيخرج ملف Excel بورقتين بينما التقرير المطبوع من نفس البيانات بثلاثة
   * أقسام.
   */
  const summaryRows: Record<string, string | number>[] = [];
  const dayTotals: Record<number, { fuel: number; orders: number; km: number }> = {};
  days.forEach((d) => { dayTotals[d] = { fuel: 0, orders: 0, km: 0 }; });

  let grandFuel = 0;
  let grandOrders = 0;
  let grandKm = 0;

  monthly.forEach((row) => {
    const r: Record<string, string | number> = { [EMPLOYEE_LABEL]: row.employee_name };
    days.forEach((d) => {
      const entry = fuelByEmpDay.get(row.employee_id)?.get(d);
      const fuel = entry?.fuel ?? 0;
      const km = entry?.km ?? 0;
      const orders = ordersByEmpDay.get(row.employee_id)?.get(d) ?? 0;

      r[`يوم ${d} - بنزين`] = fuel;
      r[`يوم ${d} - طلبات`] = orders;
      r[`يوم ${d} - كم`] = km;

      dayTotals[d].fuel += fuel;
      dayTotals[d].orders += orders;
      dayTotals[d].km += km;
    });

    const costPerOrder = row.orders_count > 0 ? row.fuel_cost / row.orders_count : 0;
    r[TOTAL_FUEL_HEADER] = row.fuel_cost;
    r[TOTAL_ORDERS_HEADER] = row.orders_count;
    r[TOTAL_KM_SUMMARY_HEADER] = row.km_total;
    r[CONSUMPTION_RATE_HEADER] = costPerOrder > 0 ? Number(costPerOrder.toFixed(2)) : 0;

    grandFuel += row.fuel_cost;
    grandOrders += row.orders_count;
    grandKm += row.km_total;

    summaryRows.push(r);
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

  const sortedRiders = [...riders].sort((a, b) => a.name.localeCompare(b.name, 'ar'));

  /**
   * ── 2/3. ورقتا البنزين والكيلومترات ──────────────────────────────────────
   * Builds one metric sheet plus its grand-total row.
   *
   * كل أرقام الورقة — الخانات وإجمالي كل صف وصف الإجمالي الكلي — تُجمَع من
   * `sortedRiders` وحدها. صف الإجمالي كان يأخذ قيمته من `monthly` بينما بقية
   * الورقة من `riders`، والقائمتان تختلفان (مندوب سُجّل هروبه مثلاً)، فكان
   * الإجمالي المطبوع لا يساوي مجموع الصفوف التي فوقه في نفس الورقة.
   */
  const buildMetricSheetRows = (
    metric: 'km' | 'fuel',
    totalHeader: string,
  ): Record<string, string | number>[] => {
    const sheetRows: Record<string, string | number>[] = [];
    const dayTotals: Record<number, number> = {};
    days.forEach((d) => { dayTotals[d] = 0; });
    let grandTotal = 0;

    sortedRiders.forEach((rider) => {
      const r: Record<string, string | number> = { [EMPLOYEE_LABEL]: rider.name };
      let rowTotal = 0;
      days.forEach((d) => {
        const value = readMetric(fuelByEmpDay, rider.id, d, metric);
        r[`يوم ${d}`] = value;
        rowTotal += value;
        dayTotals[d] += value;
      });
      r[totalHeader] = rowTotal;
      grandTotal += rowTotal;
      sheetRows.push(r);
    });

    const grandRow: Record<string, string | number> = { [EMPLOYEE_LABEL]: GRAND_TOTAL_LABEL };
    days.forEach((d) => { grandRow[`يوم ${d}`] = dayTotals[d]; });
    grandRow[totalHeader] = grandTotal;
    sheetRows.push(grandRow);

    return sheetRows;
  };

  const fuelSheetRows = buildMetricSheetRows('fuel', TOTAL_FUEL_HEADER);
  const kmSheetRows = buildMetricSheetRows('km', TOTAL_KM_HEADER);

  /* ── Create Workbook & Append Sheets ─────────────────────────────────── */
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

  appendJsonSheet('الملخص', summaryRows);
  appendJsonSheet('البنزين', fuelSheetRows);
  appendJsonSheet('الكيلومترات', kmSheetRows);

  await downloadWorkbook(wb, `استهلاك_المناديب_${monthYear}.xlsx`);
}
