import { createWorkbook, downloadWorkbook } from '@shared/lib/xlsx';
import {
  buildSalaryTableColumns,
  SALARY_COLUMN_IDS,
  type SalaryTableColumnDefinition,
  type SalaryColumnGroup,
} from './salaryTableColumns';
import { getSalaryJobTitleDisplay } from './salaryConstants';
import { getSalaryRowActivityTotals } from './salaryUtils';
import type { SalaryRow } from '../types/salary.types';
import type { computeSalaryRow } from '../hooks/useSalaryTable';
import type { CustomColumn } from '@shared/lib/customColumns';

export interface ExportSalaryTableExcelParams {
  rows: SalaryRow[];
  computeRow: (r: SalaryRow) => ReturnType<typeof computeSalaryRow>;
  selectedMonth: string;
  platforms: string[];
  appCustomColumns?: Record<string, CustomColumn[]>;
  columnDefinitions?: SalaryTableColumnDefinition[];
  visibleColumnIds?: ReadonlySet<string>;
  projectName?: string;
}

const GROUP_CONFIG: Record<SalaryColumnGroup, { label: string; headerColor: string }> = {
  identity: { label: 'بيانات المندوب', headerColor: 'FF334155' },
  monthly: { label: 'بيانات المندوب الشهرية', headerColor: 'FF1E40AF' },
  platforms: { label: 'المنصات: النشاط والراتب', headerColor: 'FF4F46E5' },
  baseSalary: { label: 'إجمالي الطلبات + الراتب الأساسي', headerColor: 'FF3730A3' },
  additions: { label: 'الإضافات', headerColor: 'FF065F46' },
  deductions: { label: 'المستقطعات', headerColor: 'FF991B1B' },
  entitlement: { label: 'المستحق', headerColor: 'FF92400E' },
  payment: { label: 'معلومات الصرف', headerColor: 'FF115E59' },
  actions: { label: 'الإجراءات', headerColor: 'FF374151' },
};

const COLUMN_CELL_WIDTHS: Record<string, number> = {
  [SALARY_COLUMN_IDS.index]: 6,
  [SALARY_COLUMN_IDS.employeeName]: 26,
  [SALARY_COLUMN_IDS.jobTitle]: 18,
  [SALARY_COLUMN_IDS.nationalId]: 16,
  [SALARY_COLUMN_IDS.platformIncome]: 14,
  [SALARY_COLUMN_IDS.workDays]: 12,
  [SALARY_COLUMN_IDS.fuelCost]: 14,
  [SALARY_COLUMN_IDS.kilometers]: 14,
  [SALARY_COLUMN_IDS.totalPlatformOrders]: 15,
  [SALARY_COLUMN_IDS.platformSalaries]: 15,
  [SALARY_COLUMN_IDS.incentives]: 14,
  [SALARY_COLUMN_IDS.sickAllowance]: 14,
  [SALARY_COLUMN_IDS.totalWithSalary]: 18,
  [SALARY_COLUMN_IDS.advanceDeduction]: 14,
  [SALARY_COLUMN_IDS.violationDeduction]: 14,
  [SALARY_COLUMN_IDS.totalDeductions]: 18,
  [SALARY_COLUMN_IDS.netSalary]: 16,
  [SALARY_COLUMN_IDS.transfer]: 14,
  [SALARY_COLUMN_IDS.remaining]: 14,
  [SALARY_COLUMN_IDS.paymentMethod]: 14,
};

export function getExportColumns(
  platforms: string[],
  appCustomColumns?: Record<string, CustomColumn[]>,
  columnDefinitions?: SalaryTableColumnDefinition[],
  visibleColumnIds?: ReadonlySet<string>,
): SalaryTableColumnDefinition[] {
  const allColumns = columnDefinitions && columnDefinitions.length > 0
    ? columnDefinitions
    : buildSalaryTableColumns(platforms, appCustomColumns || {});

  return allColumns.filter((col) => {
    if (col.id === SALARY_COLUMN_IDS.actions) return false;
    if (visibleColumnIds && visibleColumnIds.size > 0) {
      return visibleColumnIds.has(col.id);
    }
    return true;
  });
}

function getColumnCellWidth(column: SalaryTableColumnDefinition): number {
  if (column.id.startsWith('platform:')) return 22;
  if (column.id.startsWith('custom:')) return 16;
  return COLUMN_CELL_WIDTHS[column.id] ?? 15;
}

export function formatPlatformCell(
  row: SalaryRow,
  platformName: string,
): string | number {
  const metric = row.platformMetrics?.[platformName];
  const orders = metric?.ordersCount ?? (row.platformOrders?.[platformName] || 0);
  const salary = row.platformSalaries?.[platformName] || 0;

  if (orders > 0 && salary > 0) {
    return `${orders} طلب (${salary.toLocaleString('en-US')} ر.س)`;
  }
  if (orders > 0) {
    return `${orders} طلب`;
  }
  if (salary > 0) {
    return `${salary.toLocaleString('en-US')} ر.س`;
  }
  return 0;
}

function getBasicRowValue(colId: string, row: SalaryRow, rowIdx: number): string | number | null {
  switch (colId) {
    case SALARY_COLUMN_IDS.index: return rowIdx + 1;
    case SALARY_COLUMN_IDS.employeeName: return row.employeeName || '';
    case SALARY_COLUMN_IDS.jobTitle: return getSalaryJobTitleDisplay(row.jobTitle, true);
    case SALARY_COLUMN_IDS.nationalId: return row.nationalId || '';
    case SALARY_COLUMN_IDS.platformIncome: return Number(row.platformIncome || 0);
    case SALARY_COLUMN_IDS.workDays: return Number(row.workDays || 0);
    case SALARY_COLUMN_IDS.fuelCost: return Number(row.fuelCost || 0);
    case SALARY_COLUMN_IDS.kilometers: return Number(row.kilometers || 0);
    case SALARY_COLUMN_IDS.incentives: return Number(row.incentives || 0);
    case SALARY_COLUMN_IDS.sickAllowance: return Number(row.sickAllowance || 0);
    case SALARY_COLUMN_IDS.advanceDeduction: return Number(row.advanceDeduction || 0);
    case SALARY_COLUMN_IDS.violationDeduction: return Number(row.violations || 0);
    case SALARY_COLUMN_IDS.transfer: return Number(row.transfer || 0);
    case SALARY_COLUMN_IDS.paymentMethod: return row.paymentMethod === 'bank' ? 'تحويل بنكي' : 'نقدي';
    default: return null;
  }
}

function getComputedRowValue(colId: string, computed: ReturnType<typeof computeSalaryRow>): number | null {
  switch (colId) {
    case SALARY_COLUMN_IDS.platformSalaries: return Number(computed.totalPlatformSalary || 0);
    case SALARY_COLUMN_IDS.totalWithSalary: return Number(computed.totalWithSalary || 0);
    case SALARY_COLUMN_IDS.totalDeductions: return Number(computed.totalDeductions || 0);
    case SALARY_COLUMN_IDS.netSalary: return Number(computed.netSalary || 0);
    case SALARY_COLUMN_IDS.remaining: return Number(computed.remaining || 0);
    default: return null;
  }
}

export function getSalaryRowExportValue(
  row: SalaryRow,
  rowIdx: number,
  column: SalaryTableColumnDefinition,
  computed: ReturnType<typeof computeSalaryRow>,
): string | number {
  const basicVal = getBasicRowValue(column.id, row, rowIdx);
  if (basicVal !== null) return basicVal;

  const compVal = getComputedRowValue(column.id, computed);
  if (compVal !== null) return compVal;

  if (column.id.startsWith('platform:')) {
    return formatPlatformCell(row, column.id.slice('platform:'.length));
  }

  if (column.id.startsWith('custom:')) {
    const fullKey = column.id.slice('custom:'.length);
    const store = column.group === 'additions' ? row.customAdditions : row.customDeductions;
    return Number(store?.[fullKey] || 0);
  }

  if (column.id === SALARY_COLUMN_IDS.totalPlatformOrders) {
    const activityTotals = getSalaryRowActivityTotals(row);
    return activityTotals.orders || Object.values(row.platformOrders || {}).reduce((s, v) => s + v, 0);
  }

  return '';
}

export interface CalculatedTotals {
  platformOrders: Record<string, number>;
  platformSalariesTotals: Record<string, number>;
  customColTotals: Record<string, number>;
  totalOrders: number;
  platformSalaries: number;
  platformIncome: number;
  workDaysSum: number;
  fuelCost: number;
  kilometers: number;
  incentives: number;
  sickAllowance: number;
  totalWithSalary: number;
  advance: number;
  violations: number;
  totalDed: number;
  net: number;
  transfer: number;
  remaining: number;
}

export function computeSalaryTotals(
  rows: SalaryRow[],
  computeRow: (r: SalaryRow) => ReturnType<typeof computeSalaryRow>,
  platforms: string[],
): CalculatedTotals {
  return rows.reduce<CalculatedTotals>(
    (acc, r) => {
      const c = computeRow(r);
      const activityTotals = getSalaryRowActivityTotals(r);

      platforms.forEach((p) => {
        acc.platformOrders[p] = (acc.platformOrders[p] || 0) +
          (r.platformMetrics?.[p]?.ordersCount ?? r.platformOrders?.[p] ?? 0);
        acc.platformSalariesTotals[p] = (acc.platformSalariesTotals[p] || 0) +
          (r.platformSalaries?.[p] || 0);
      });

      Object.keys(r.customDeductions || {}).forEach((key) => {
        acc.customColTotals[key] = (acc.customColTotals[key] || 0) + (r.customDeductions?.[key] || 0);
      });
      Object.keys(r.customAdditions || {}).forEach((key) => {
        acc.customColTotals[key] = (acc.customColTotals[key] || 0) + (r.customAdditions?.[key] || 0);
      });

      acc.totalOrders += activityTotals.orders || Object.values(r.platformOrders || {}).reduce((s, v) => s + v, 0);
      acc.platformSalaries += c.totalPlatformSalary || 0;
      acc.platformIncome += r.platformIncome || 0;
      acc.workDaysSum += r.workDays || 0;
      acc.fuelCost += r.fuelCost || 0;
      acc.kilometers += r.kilometers || 0;
      acc.incentives += r.incentives || 0;
      acc.sickAllowance += r.sickAllowance || 0;
      acc.totalWithSalary += c.totalWithSalary || 0;
      acc.advance += r.advanceDeduction || 0;
      acc.violations += r.violations || 0;
      acc.totalDed += c.totalDeductions || 0;
      acc.net += c.netSalary || 0;
      acc.transfer += r.transfer || 0;
      acc.remaining += c.remaining || 0;
      return acc;
    },
    {
      platformOrders: {},
      platformSalariesTotals: {},
      customColTotals: {},
      totalOrders: 0,
      platformSalaries: 0,
      platformIncome: 0,
      workDaysSum: 0,
      fuelCost: 0,
      kilometers: 0,
      incentives: 0,
      sickAllowance: 0,
      totalWithSalary: 0,
      advance: 0,
      violations: 0,
      totalDed: 0,
      net: 0,
      transfer: 0,
      remaining: 0,
    },
  );
}

function getBasicTotalValue(colId: string, totals: CalculatedTotals, rowCount: number): string | number | null {
  switch (colId) {
    case SALARY_COLUMN_IDS.index:
    case SALARY_COLUMN_IDS.jobTitle:
    case SALARY_COLUMN_IDS.nationalId:
    case SALARY_COLUMN_IDS.paymentMethod:
      return '—';
    case SALARY_COLUMN_IDS.employeeName:
      return 'الإجمالي';
    case SALARY_COLUMN_IDS.platformIncome: return totals.platformIncome;
    case SALARY_COLUMN_IDS.workDays: return Math.round(totals.workDaysSum / Math.max(rowCount, 1));
    case SALARY_COLUMN_IDS.fuelCost: return totals.fuelCost;
    case SALARY_COLUMN_IDS.kilometers: return totals.kilometers;
    case SALARY_COLUMN_IDS.totalPlatformOrders: return totals.totalOrders;
    case SALARY_COLUMN_IDS.platformSalaries: return totals.platformSalaries;
    case SALARY_COLUMN_IDS.incentives: return totals.incentives;
    case SALARY_COLUMN_IDS.sickAllowance: return totals.sickAllowance;
    case SALARY_COLUMN_IDS.totalWithSalary: return totals.totalWithSalary;
    case SALARY_COLUMN_IDS.advanceDeduction: return totals.advance;
    case SALARY_COLUMN_IDS.violationDeduction: return totals.violations;
    case SALARY_COLUMN_IDS.totalDeductions: return totals.totalDed;
    case SALARY_COLUMN_IDS.netSalary: return totals.net;
    case SALARY_COLUMN_IDS.transfer: return totals.transfer;
    case SALARY_COLUMN_IDS.remaining: return totals.remaining;
    default:
      return null;
  }
}

export function getSalaryTotalExportValue(
  column: SalaryTableColumnDefinition,
  totals: CalculatedTotals,
  rowCount: number,
): string | number {
  const basicVal = getBasicTotalValue(column.id, totals, rowCount);
  if (basicVal !== null) return basicVal;

  if (column.id.startsWith('platform:')) {
    const platformName = column.id.slice('platform:'.length);
    const orders = totals.platformOrders[platformName] || 0;
    const salary = totals.platformSalariesTotals[platformName] || 0;
    if (orders > 0 && salary > 0) return `${orders} طلب (${salary.toLocaleString('en-US')} ر.س)`;
    if (orders > 0) return `${orders} طلب`;
    if (salary > 0) return `${salary.toLocaleString('en-US')} ر.س`;
    return 0;
  }

  if (column.id.startsWith('custom:')) {
    const fullKey = column.id.slice('custom:'.length);
    return totals.customColTotals[fullKey] || 0;
  }

  return '';
}

export async function exportSalaryTableToExcel(params: ExportSalaryTableExcelParams): Promise<void> {
  const {
    rows,
    computeRow,
    selectedMonth,
    platforms,
    appCustomColumns,
    columnDefinitions,
    visibleColumnIds,
    projectName,
  } = params;

  const exportColumns = getExportColumns(platforms, appCustomColumns, columnDefinitions, visibleColumnIds);
  if (exportColumns.length === 0) return;

  const workbook = await createWorkbook();
  const worksheet = workbook.addWorksheet('جدول الرواتب', {
    views: [{ rightToLeft: true }],
  });

  // Group spans for Row 1
  type GroupSpan = {
    group: SalaryColumnGroup;
    label: string;
    startCol: number;
    endCol: number;
    headerColor: string;
  };
  const groupSpans: GroupSpan[] = [];

  exportColumns.forEach((col, idx) => {
    const colNumber = idx + 1;
    const groupKey = col.group;
    const groupLabel = col.id === SALARY_COLUMN_IDS.index ? '#' : GROUP_CONFIG[groupKey]?.label || '';
    const headerColor = GROUP_CONFIG[groupKey]?.headerColor || 'FF374151';

    const last = groupSpans[groupSpans.length - 1];
    if (last && last.group === groupKey && col.id !== SALARY_COLUMN_IDS.index) {
      last.endCol = colNumber;
    } else {
      groupSpans.push({
        group: groupKey,
        label: groupLabel,
        startCol: colNumber,
        endCol: colNumber,
        headerColor,
      });
    }
  });

  // ── Row 1: Category Groups Header ──────────────────────────────────────────
  const groupRowValues: string[] = [];
  exportColumns.forEach(() => groupRowValues.push(''));
  groupSpans.forEach((span) => {
    groupRowValues[span.startCol - 1] = span.label;
  });

  const row1 = worksheet.addRow(groupRowValues);
  row1.height = 28;

  groupSpans.forEach((span) => {
    if (span.startCol !== span.endCol) {
      worksheet.mergeCells(1, span.startCol, 1, span.endCol);
    }
    for (let c = span.startCol; c <= span.endCol; c++) {
      const cell = worksheet.getCell(1, c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: span.headerColor },
      };
      cell.font = {
        name: 'Segoe UI',
        bold: true,
        size: 11,
        color: { argb: 'FFFFFFFF' },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: 'center',
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
      };
    }
  });

  // ── Row 2: Column Headers ──────────────────────────────────────────────────
  const columnHeaders = exportColumns.map((c) => c.label);
  const row2 = worksheet.addRow(columnHeaders);
  row2.height = 24;

  for (let c = 1; c <= exportColumns.length; c++) {
    const cell = worksheet.getCell(2, c);
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF3F4F6' },
    };
    cell.font = {
      name: 'Segoe UI',
      bold: true,
      size: 10,
      color: { argb: 'FF1F2937' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
      left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
      bottom: { style: 'medium', color: { argb: 'FF9CA3AF' } },
      right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
    };
  }

  // ── Data Rows ──────────────────────────────────────────────────────────────
  rows.forEach((row, rowIdx) => {
    const computed = computeRow(row);
    const rowValues = exportColumns.map((col) =>
      getSalaryRowExportValue(row, rowIdx, col, computed),
    );
    const excelRow = worksheet.addRow(rowValues);
    excelRow.height = 22;

    const isEven = rowIdx % 2 === 0;
    const bgArgb = isEven ? 'FFFFFFFF' : 'FFF9FAFB';

    for (let c = 1; c <= exportColumns.length; c++) {
      const cell = excelRow.getCell(c);
      const colDef = exportColumns[c - 1];

      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: bgArgb },
      };
      cell.font = {
        name: 'Segoe UI',
        size: 10,
        color: { argb: 'FF111827' },
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
      };

      // Alignment
      if (colDef.id === SALARY_COLUMN_IDS.employeeName || colDef.id === SALARY_COLUMN_IDS.jobTitle) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (
        colDef.id === SALARY_COLUMN_IDS.index ||
        colDef.id === SALARY_COLUMN_IDS.nationalId ||
        colDef.id === SALARY_COLUMN_IDS.paymentMethod
      ) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (typeof cell.value === 'number') {
          cell.numFmt = '#,##0';
        }
      }
    }
  });

  // ── Totals Row ─────────────────────────────────────────────────────────────
  const totals = computeSalaryTotals(rows, computeRow, platforms);
  const totalRowValues = exportColumns.map((col) =>
    getSalaryTotalExportValue(col, totals, rows.length),
  );
  const totalRow = worksheet.addRow(totalRowValues);
  totalRow.height = 26;

  for (let c = 1; c <= exportColumns.length; c++) {
    const cell = totalRow.getCell(c);
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE5E7EB' },
    };
    cell.font = {
      name: 'Segoe UI',
      bold: true,
      size: 10.5,
      color: { argb: 'FF111827' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF4B5563' } },
      left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
      bottom: { style: 'double', color: { argb: 'FF111827' } },
      right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
    };
    if (typeof cell.value === 'number') {
      cell.numFmt = '#,##0';
    }
  }

  // ── Column Widths ──────────────────────────────────────────────────────────
  exportColumns.forEach((col, idx) => {
    const wsCol = worksheet.getColumn(idx + 1);
    wsCol.width = getColumnCellWidth(col);
  });

  // ── Download File ──────────────────────────────────────────────────────────
  const [year, month] = selectedMonth.split('-');
  const fileName = projectName
    ? `رواتب_${projectName}_${month || selectedMonth}_${year || ''}.xlsx`.replace('_.xlsx', '.xlsx')
    : `رواتب_${month || selectedMonth}_${year || ''}.xlsx`.replace('_.xlsx', '.xlsx');

  await downloadWorkbook(workbook, fileName);
}
