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
    <th className={`${className} cursor-pointer select-none hover:brightness-95`} style={style} onClick={() => onSort(field)}>
      {label} <SalarySortIcon field={field} sortField={sortField} sortDir={sortDir} />
    </th>
  );

  return (
    <thead className="sticky top-0 z-30" style={{ backgroundColor: 'hsl(var(--card))' }}>
      <tr className="border-b border-border/50" style={{ backgroundColor: 'hsl(var(--card))' }}>
        {isVisible(SALARY_COLUMN_IDS.index) && <th className={`${salaryTableHeaderFrozenClass} text-center`} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.index), insetInlineStart: stickyOffsets.index }}>#</th>}
        {identityCount > 0 && <th colSpan={identityCount} className={`${salaryTableHeaderFrozenClass} border-l border-border/50`} style={{ insetInlineStart: stickyOffsets.employeeName }}>بيانات المندوب</th>}
        {monthlyCount > 0 && <th colSpan={monthlyCount} className="ta-th border-b border-border/40 border-l">بيانات المندوب الشهرية</th>}
        {visiblePlatforms.length > 0 && <th colSpan={visiblePlatforms.length} className="ta-th border-b border-border/50 border-l" title="النشاط والراتب لكل منصة">المنصات: النشاط والراتب</th>}
        {baseSalaryCount > 0 && <th colSpan={baseSalaryCount} className="ta-th border-b border-border/40 border-l">إجمالي الطلبات + الراتب الأساسي</th>}
        {additionCount > 0 && <th colSpan={additionCount} className={`ta-th border-b border-border/40 border-l ${getPayrollColumnTone('addition').headerClass}`}>الإضافات</th>}
        {deductionCount > 0 && <th colSpan={deductionCount} className={`ta-th border-b border-border/40 border-l ${getPayrollColumnTone('deduction').headerClass}`}>المستقطعات</th>}
        {isVisible(SALARY_COLUMN_IDS.netSalary) && <th className="ta-th border-b border-border/40 border-l">المستحق</th>}
        {paymentInfoCount > 0 && <th colSpan={paymentInfoCount} className="ta-th border-b border-border/40 border-l">معلومات الصرف</th>}
        {isVisible(SALARY_COLUMN_IDS.paymentMethod) && <th className="ta-th border-b border-border/40 border-l">طريقة الصرف</th>}
        {isVisible(SALARY_COLUMN_IDS.actions) && <th className="ta-th border-b border-border/40 border-l">الإجراءات</th>}
      </tr>
      <tr style={{ backgroundColor: 'hsl(var(--card))' }}>
        {isVisible(SALARY_COLUMN_IDS.index) && <th className={`${salaryTableHeaderFrozenClass} text-center`} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.index), insetInlineStart: stickyOffsets.index }} aria-hidden="true" />}
        {isVisible(SALARY_COLUMN_IDS.employeeName) && sortableHeader('employeeName', 'الاسم', `${salaryTableHeaderFrozenClass} hover:text-primary`, { ...fixedSalaryColumnWidth(salaryTableFrozenWidth.name), insetInlineStart: stickyOffsets.employeeName })}
        {isVisible(SALARY_COLUMN_IDS.jobTitle) && sortableHeader('jobTitle', 'المسمى الوظيفي', `${salaryTableHeaderFrozenClass} hover:text-primary`, { ...fixedSalaryColumnWidth(salaryTableFrozenWidth.jobTitle), insetInlineStart: stickyOffsets.jobTitle })}
        {isVisible(SALARY_COLUMN_IDS.nationalId) && sortableHeader('nationalId', 'رقم الهوية', `${salaryTableHeaderFrozenClass} hover:text-primary`, { ...fixedSalaryColumnWidth(salaryTableFrozenWidth.nationalId), insetInlineStart: stickyOffsets.nationalId })}
        {isVisible(SALARY_COLUMN_IDS.platformIncome) && sortableHeader('platformIncome', 'دخل', 'ta-th border border-border/40')}
        {isVisible(SALARY_COLUMN_IDS.workDays) && sortableHeader('workDays', 'أيام العمل', 'ta-th border border-border/40')}
        {isVisible(SALARY_COLUMN_IDS.fuelCost) && sortableHeader('fuelCost', 'البنزين', 'ta-th border border-border/40')}
        {isVisible(SALARY_COLUMN_IDS.kilometers) && sortableHeader('kilometers', 'الكيلومترات', 'ta-th border border-border/40')}
        {visiblePlatforms.map((platform) => {
          const color = platformColors[platform];
          return (
            <th
              key={`${platform}-col`}
              className="ta-th salary-platform-th cursor-pointer select-none border-b border-l border-border/30 transition-opacity hover:opacity-90"
              style={{ '--salary-platform-header-bg': color?.header, '--salary-platform-header-text': color?.headerText } as CSSProperties}
              onClick={() => onSort(platform)}
            >
              <div className="flex flex-col items-center gap-0">
                <span>{platform}</span>
                <span className="text-[10px] font-medium opacity-90">نشاط / راتب <SalarySortIcon field={platform} sortField={sortField} sortDir={sortDir} /></span>
              </div>
            </th>
          );
        })}
        {isVisible(SALARY_COLUMN_IDS.totalPlatformOrders) && sortableHeader('totalPlatformOrders', 'إجمالي الطلبات', 'ta-th border border-border/30')}
        {isVisible(SALARY_COLUMN_IDS.platformSalaries) && sortableHeader('platformSalaries', 'الراتب الأساسي', `${salaryTableHeaderClass} bg-card`)}
        {isVisible(SALARY_COLUMN_IDS.incentives) && sortableHeader('incentives', 'حوافز', `${salaryTableHeaderClass} ${getPayrollColumnTone('addition').headerClass}`)}
        {isVisible(SALARY_COLUMN_IDS.sickAllowance) && sortableHeader('sickAllowance', 'إجازة مرضية', `${salaryTableHeaderClass} ${getPayrollColumnTone('allowance').headerClass}`)}
        {visibleAdditionColumns.map((column) => (
          <th key={column.fullKey} className={`${salaryTableHeaderClass} ${getPayrollColumnTone(column.columnType).headerClass} cursor-pointer select-none hover:brightness-95`} onClick={() => onSort(column.fullKey)}>
            {column.label} <SalarySortIcon field={column.fullKey} sortField={sortField} sortDir={sortDir} />
          </th>
        ))}
        {isVisible(SALARY_COLUMN_IDS.totalWithSalary) && sortableHeader('totalWithSalary', 'الإجمالي مع الراتب', `${salaryTableHeaderClass} ${getPayrollColumnTone('addition').headerClass} border-l border-border/40`)}
        {isVisible(SALARY_COLUMN_IDS.advanceDeduction) && sortableHeader('advanceDeduction', 'سلف', `${salaryTableHeaderClass} ${getPayrollColumnTone('deduction').headerClass}`)}
        {isVisible(SALARY_COLUMN_IDS.violationDeduction) && sortableHeader('violationDeduction', 'مخالفات', `${salaryTableHeaderClass} ${getPayrollColumnTone('deduction').headerClass}`)}
        {visibleDeductionColumns.map((column) => (
          <th key={column.fullKey} className={`${salaryTableHeaderClass} ${getPayrollColumnTone(column.columnType).headerClass} cursor-pointer select-none hover:brightness-95`} onClick={() => onSort(column.fullKey)}>
            {column.label} <SalarySortIcon field={column.fullKey} sortField={sortField} sortDir={sortDir} />
          </th>
        ))}
        {isVisible(SALARY_COLUMN_IDS.totalDeductions) && sortableHeader('totalDeductions', 'إجمالي المستقطعات', `${salaryTableHeaderClass} ${getPayrollColumnTone('deduction').headerClass} border-l border-border/40`)}
        {isVisible(SALARY_COLUMN_IDS.netSalary) && sortableHeader('netSalary', 'المستحق')}
        {isVisible(SALARY_COLUMN_IDS.transfer) && sortableHeader('transfer', 'المحوّل')}
        {isVisible(SALARY_COLUMN_IDS.remaining) && sortableHeader('remaining', 'المتبقي', `${salaryTableHeaderClass} border-l border-border/40`)}
        {isVisible(SALARY_COLUMN_IDS.paymentMethod) && sortableHeader('paymentMethod', 'طريقة الصرف', `${salaryTableHeaderClass} border-l border-border/40 hover:text-foreground`)}
        {isVisible(SALARY_COLUMN_IDS.actions) && <th className={`${salaryTableHeaderClass} border-l border-border/50`}>الإجراءات</th>}
      </tr>
    </thead>
  );
}
