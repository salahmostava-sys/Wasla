import { Button } from '@shared/components/ui/button';
import type { CSSProperties } from 'react';
import { isCustomColumnAddition, isCustomColumnDeduction } from '@shared/lib/customColumns';
import { SalarySortIcon } from './SalarySortIcon';
import {
  fixedSalaryColumnWidth,
  salaryTableFrozenWidth,
  salaryTableHeaderClass,
  salaryTableHeaderFrozenClass,
  getPayrollColumnTone,
  type SalaryCustomColumn,
} from './salaryTableLayout';
import type { SortDir } from '../types/salary.types';
import {
  customSalaryColumnId,
  getSalaryStickyOffsets,
  platformSalaryColumnId,
  SALARY_COLUMN_IDS,
} from '../lib/salaryTableColumns';
import { useTl } from '@app/i18n/literals';

/**
 * A sortable header's label and its sort-arrow slot. Every column but the name centres
 * its values, so the slot sits outside the centring (th-centered-control) and the label
 * lines up with the figures below instead of shifting by the slot's width.
 */
function SortableHeaderLabel({ label, field, sortField, sortDir, centered }: Readonly<{
  label: string | undefined;
  field: string;
  sortField: string | null;
  sortDir: SortDir;
  centered: boolean;
}>) {
  const icon = <SalarySortIcon field={field} sortField={sortField} sortDir={sortDir} />;
  if (!centered) {
    return (
      <span className="inline-flex items-center gap-0.5">
        <span>{label}</span>
        {icon}
      </span>
    );
  }
  return (
    <span className="th-centered-control th-centered-control-icon">
      <span className="truncate">{label}</span>
      {icon}
    </span>
  );
}

export function SalaryTableHeader({
  platforms,
  platformColors,
  customColumns,
  visibleColumnIds,
  sortField,
  sortDir,
  onSort,
}: Readonly<{
  platforms: string[];
  platformColors: Record<string, { header: string; headerText: string }>;
  customColumns: SalaryCustomColumn[];
  additionColumnCount?: number;
  deductionColumnCount?: number;
  visibleColumnIds?: ReadonlySet<string>;
  sortField: string | null;
  sortDir: SortDir;
  onSort: (field: string) => void;
}>) {
  const tl = useTl();
  const additionColumns = customColumns.filter(
    (column) => isCustomColumnAddition(column.columnType),
  );
  const deductionColumns = customColumns.filter(
    (column) => isCustomColumnDeduction(column.columnType),
  );
  const isVisible = (columnId: string) => !visibleColumnIds || visibleColumnIds.has(columnId);
  const visiblePlatforms = platforms.filter((platform) => isVisible(platformSalaryColumnId(platform)));
  const visibleAdditionColumns = additionColumns.filter((column) => isVisible(customSalaryColumnId(column.fullKey)));
  const visibleDeductionColumns = deductionColumns.filter((column) => isVisible(customSalaryColumnId(column.fullKey)));
  const visibleCount = (columnIds: string[]) => columnIds.filter(isVisible).length;
  const identityCount = visibleCount([SALARY_COLUMN_IDS.employeeName, SALARY_COLUMN_IDS.jobTitle, SALARY_COLUMN_IDS.nationalId]);
  const monthlyCount = visibleCount([SALARY_COLUMN_IDS.platformIncome, SALARY_COLUMN_IDS.workDays, SALARY_COLUMN_IDS.fuelCost, SALARY_COLUMN_IDS.kilometers]);
  const baseSalaryCount = visibleCount([SALARY_COLUMN_IDS.totalPlatformOrders, SALARY_COLUMN_IDS.platformSalaries]);
  const additionCount = visibleCount([SALARY_COLUMN_IDS.incentives, SALARY_COLUMN_IDS.sickAllowance, SALARY_COLUMN_IDS.totalWithSalary]) + visibleAdditionColumns.length;
  const deductionCount = visibleCount([SALARY_COLUMN_IDS.advanceDeduction, SALARY_COLUMN_IDS.violationDeduction, SALARY_COLUMN_IDS.totalDeductions]) + visibleDeductionColumns.length;
  const paymentInfoCount = visibleCount([SALARY_COLUMN_IDS.transfer, SALARY_COLUMN_IDS.remaining]);
  const stickyOffsets = getSalaryStickyOffsets(visibleColumnIds ?? new Set([
    SALARY_COLUMN_IDS.index,
    SALARY_COLUMN_IDS.employeeName,
    SALARY_COLUMN_IDS.jobTitle,
    SALARY_COLUMN_IDS.nationalId,
  ]));
  const sortableHeader = (field: string, label: string, className = salaryTableHeaderClass, style?: CSSProperties) => (
    <th className={`${className} cursor-pointer select-none hover:brightness-95`} style={style} aria-sort={sortField === field && sortDir ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}><Button variant="ghost" type="button" className="h-auto w-full rounded-sm p-0 text-[inherit] font-[inherit] text-inherit hover:bg-transparent" onClick={() => onSort(field)}>
      <SortableHeaderLabel label={label} field={field} sortField={sortField} sortDir={sortDir} centered={field !== 'employeeName'} />
    </Button></th>
  );

  return (
    <thead className="sticky top-0 z-30" style={{ backgroundColor: 'hsl(var(--card))' }}>
      <tr className="border-b border-border/50" style={{ backgroundColor: 'hsl(var(--card))' }}>
        {isVisible(SALARY_COLUMN_IDS.index) && <th className={`${salaryTableHeaderFrozenClass} text-center`} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.index), insetInlineStart: stickyOffsets.index }}>#</th>}
        {identityCount > 0 && <th colSpan={identityCount} className={`${salaryTableHeaderFrozenClass} border-e border-border/50`} style={{ insetInlineStart: stickyOffsets.employeeName }}>{tl('بيانات المندوب')}</th>}
        {monthlyCount > 0 && <th colSpan={monthlyCount} className="ta-th border-b border-border/40 border-e">{tl('بيانات المندوب الشهرية')}</th>}
        {visiblePlatforms.length > 0 && <th colSpan={visiblePlatforms.length} className="ta-th border-b border-border/50 border-e" title={tl('النشاط والراتب لكل منصة')}>{tl('المنصات: النشاط والراتب')}</th>}
        {baseSalaryCount > 0 && <th colSpan={baseSalaryCount} className="ta-th border-b border-border/40 border-e">{tl('إجمالي الطلبات + الراتب الأساسي')}</th>}
        {additionCount > 0 && <th colSpan={additionCount} className={`ta-th border-b border-border/40 border-e ${getPayrollColumnTone('addition').headerClass}`}>{tl('الإضافات')}</th>}
        {deductionCount > 0 && <th colSpan={deductionCount} className={`ta-th border-b border-border/40 border-e ${getPayrollColumnTone('deduction').headerClass}`}>{tl('المستقطعات')}</th>}
        {isVisible(SALARY_COLUMN_IDS.netSalary) && <th className="ta-th border-b border-border/40 border-e">{tl('المستحق')}</th>}
        {paymentInfoCount > 0 && <th colSpan={paymentInfoCount} className="ta-th border-b border-border/40 border-e">{tl('معلومات الصرف')}</th>}
        {isVisible(SALARY_COLUMN_IDS.paymentMethod) && <th className="ta-th border-b border-border/40 border-e">{tl('طريقة الصرف')}</th>}
        {isVisible(SALARY_COLUMN_IDS.actions) && <th className="table-col-compact ta-th border-b border-border/40 border-e">{tl('الإجراءات')}</th>}
      </tr>
      <tr style={{ backgroundColor: 'hsl(var(--card))' }}>
        {isVisible(SALARY_COLUMN_IDS.index) && <th className={`${salaryTableHeaderFrozenClass} text-center`} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.index), insetInlineStart: stickyOffsets.index }} aria-hidden="true" />}
        {isVisible(SALARY_COLUMN_IDS.employeeName) && sortableHeader('employeeName', tl('الاسم'), `${salaryTableHeaderFrozenClass} hover:text-primary`, { ...fixedSalaryColumnWidth(salaryTableFrozenWidth.name), insetInlineStart: stickyOffsets.employeeName })}
        {isVisible(SALARY_COLUMN_IDS.jobTitle) && sortableHeader('jobTitle', tl('المسمى الوظيفي'), `${salaryTableHeaderFrozenClass} hover:text-primary`, { ...fixedSalaryColumnWidth(salaryTableFrozenWidth.jobTitle), insetInlineStart: stickyOffsets.jobTitle })}
        {isVisible(SALARY_COLUMN_IDS.nationalId) && sortableHeader('nationalId', tl('رقم الهوية'), `${salaryTableHeaderFrozenClass} hover:text-primary`, { ...fixedSalaryColumnWidth(salaryTableFrozenWidth.nationalId), insetInlineStart: stickyOffsets.nationalId })}
        {isVisible(SALARY_COLUMN_IDS.platformIncome) && sortableHeader('platformIncome', tl('دخل'), 'ta-th border border-border/40')}
        {isVisible(SALARY_COLUMN_IDS.workDays) && sortableHeader('workDays', tl('أيام العمل'), 'ta-th border border-border/40')}
        {isVisible(SALARY_COLUMN_IDS.fuelCost) && sortableHeader('fuelCost', tl('البنزين'), 'ta-th border border-border/40')}
        {isVisible(SALARY_COLUMN_IDS.kilometers) && sortableHeader('kilometers', tl('الكيلومترات'), 'ta-th border border-border/40')}
        {visiblePlatforms.map((platform) => {
          const color = platformColors[platform];
          return (
            <th
              key={`${platform}-col`}
              className="ta-th salary-platform-th cursor-pointer select-none border-b border-e border-border/30 transition-opacity hover:opacity-90"
              style={{ '--salary-platform-header-bg': color?.header, '--salary-platform-header-text': color?.headerText } as CSSProperties}
              aria-sort={sortField === platform && sortDir ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
            ><Button variant="ghost" type="button" className="h-auto w-full rounded-sm p-0 text-[inherit] font-[inherit] text-inherit hover:bg-transparent" onClick={() => onSort(platform)}>
              <div className="flex flex-col items-center gap-0">
                <span>{platform}</span>
                <span className="th-centered-control th-centered-control-icon text-xs font-medium opacity-90">
                  <span>{tl('نشاط / راتب')}</span>
                  <SalarySortIcon field={platform} sortField={sortField} sortDir={sortDir} />
                </span>
              </div>
            </Button></th>
          );
        })}
        {isVisible(SALARY_COLUMN_IDS.totalPlatformOrders) && sortableHeader('totalPlatformOrders', tl('إجمالي الطلبات'), 'ta-th border border-border/30')}
        {isVisible(SALARY_COLUMN_IDS.platformSalaries) && sortableHeader('platformSalaries', tl('الراتب الأساسي'), `${salaryTableHeaderClass} bg-card`)}
        {isVisible(SALARY_COLUMN_IDS.incentives) && sortableHeader('incentives', tl('حوافز'), `${salaryTableHeaderClass} ${getPayrollColumnTone('addition').headerClass}`)}
        {isVisible(SALARY_COLUMN_IDS.sickAllowance) && sortableHeader('sickAllowance', tl('إجازة مرضية'), `${salaryTableHeaderClass} ${getPayrollColumnTone('allowance').headerClass}`)}
        {visibleAdditionColumns.map((column) => (
          <th key={column.fullKey} className={`${salaryTableHeaderClass} ${getPayrollColumnTone(column.columnType).headerClass} cursor-pointer select-none hover:brightness-95`} aria-sort={sortField === column.fullKey && sortDir ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}><Button variant="ghost" type="button" className="h-auto w-full rounded-sm p-0 text-[inherit] font-[inherit] text-inherit hover:bg-transparent" onClick={() => onSort(column.fullKey)}>
            <SortableHeaderLabel label={column.label} field={column.fullKey} sortField={sortField} sortDir={sortDir} centered />
          </Button></th>
        ))}
        {isVisible(SALARY_COLUMN_IDS.totalWithSalary) && sortableHeader('totalWithSalary', tl('الإجمالي مع الراتب'), `${salaryTableHeaderClass} ${getPayrollColumnTone('addition').headerClass} border-e border-border/40`)}
        {isVisible(SALARY_COLUMN_IDS.advanceDeduction) && sortableHeader('advanceDeduction', tl('سلف'), `${salaryTableHeaderClass} ${getPayrollColumnTone('deduction').headerClass}`)}
        {isVisible(SALARY_COLUMN_IDS.violationDeduction) && sortableHeader('violationDeduction', tl('مخالفات'), `${salaryTableHeaderClass} ${getPayrollColumnTone('deduction').headerClass}`)}
        {visibleDeductionColumns.map((column) => (
          <th key={column.fullKey} className={`${salaryTableHeaderClass} ${getPayrollColumnTone(column.columnType).headerClass} cursor-pointer select-none hover:brightness-95`} aria-sort={sortField === column.fullKey && sortDir ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}><Button variant="ghost" type="button" className="h-auto w-full rounded-sm p-0 text-[inherit] font-[inherit] text-inherit hover:bg-transparent" onClick={() => onSort(column.fullKey)}>
            <SortableHeaderLabel label={column.label} field={column.fullKey} sortField={sortField} sortDir={sortDir} centered />
          </Button></th>
        ))}
        {isVisible(SALARY_COLUMN_IDS.totalDeductions) && sortableHeader('totalDeductions', tl('إجمالي المستقطعات'), `${salaryTableHeaderClass} ${getPayrollColumnTone('deduction').headerClass} border-e border-border/40`)}
        {isVisible(SALARY_COLUMN_IDS.netSalary) && sortableHeader('netSalary', tl('المستحق'))}
        {isVisible(SALARY_COLUMN_IDS.transfer) && sortableHeader('transfer', tl('المحوّل'))}
        {isVisible(SALARY_COLUMN_IDS.remaining) && sortableHeader('remaining', tl('المتبقي'), `${salaryTableHeaderClass} border-e border-border/40`)}
        {isVisible(SALARY_COLUMN_IDS.paymentMethod) && sortableHeader('paymentMethod', tl('طريقة الصرف'), `${salaryTableHeaderClass} border-e border-border/40 hover:text-foreground`)}
        {isVisible(SALARY_COLUMN_IDS.actions) && <th className={`${salaryTableHeaderClass} border-e border-border/50`}>{tl('الإجراءات')}</th>}
      </tr>
    </thead>
  );
}
