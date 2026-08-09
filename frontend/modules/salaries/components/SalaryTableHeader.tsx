import type { CSSProperties } from 'react';
import { SalarySortIcon } from './SalarySortIcon';
import {
  fixedSalaryColumnWidth,
  salaryTableFrozenLeft,
  salaryTableFrozenWidth,
  salaryTableHeaderClass,
  salaryTableHeaderFrozenClass,
} from './salaryTableLayout';
import type { SortDir } from '../types/salary.types';

type CustomSalaryColumn = { fullKey: string; label: string };

export function SalaryTableHeader({
  platforms,
  platformColors,
  customColumns,
  deductionColumnCount,
  sortField,
  sortDir,
  onSort,
}: Readonly<{
  platforms: string[];
  platformColors: Record<string, { header: string; headerText: string }>;
  customColumns: CustomSalaryColumn[];
  deductionColumnCount: number;
  sortField: string | null;
  sortDir: SortDir;
  onSort: (field: string) => void;
}>) {
  const sortableHeader = (field: string, label: string, className = salaryTableHeaderClass, style?: CSSProperties) => (
    <th className={`${className} cursor-pointer select-none hover:brightness-95`} style={style} onClick={() => onSort(field)}>
      {label} <SalarySortIcon field={field} sortField={sortField} sortDir={sortDir} />
    </th>
  );

  return (
    <thead className="sticky top-0 z-30" style={{ backgroundColor: 'hsl(var(--card))' }}>
      <tr className="border-b border-border/50" style={{ backgroundColor: 'hsl(var(--card))' }}>
        <th className={`${salaryTableHeaderFrozenClass} text-center`} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.index), left: salaryTableFrozenLeft.index }}>#</th>
        <th colSpan={3} className={`${salaryTableHeaderFrozenClass} border-l border-border/50`} style={{ left: salaryTableFrozenLeft.name }}>بيانات المندوب</th>
        <th colSpan={4} className="ta-th border-b border-border/40 border-l">بيانات المندوب الشهرية</th>
        {platforms.length > 0 ? <th colSpan={platforms.length} className="ta-th border-b border-border/50 border-l" title="النشاط والراتب لكل منصة">المنصات: النشاط والراتب</th> : null}
        <th colSpan={2} className="ta-th border-b border-border/40 border-l">إجمالي الطلبات + الراتب الأساسي</th>
        <th colSpan={3} className="ta-th border-b border-border/40 border-l">الإضافات</th>
        <th colSpan={deductionColumnCount} className="ta-th border-b border-border/40 border-l">المستقطعات</th>
        <th className="ta-th border-b border-border/40 border-l">المستحق</th>
        <th colSpan={2} className="ta-th border-b border-border/40 border-l">معلومات الصرف</th>
        <th className="ta-th border-b border-border/40 border-l">طريقة الصرف</th>
        <th className="ta-th border-b border-border/40 border-l">الإجراءات</th>
      </tr>
      <tr style={{ backgroundColor: 'hsl(var(--card))' }}>
        <th className={`${salaryTableHeaderFrozenClass} text-center`} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.index), left: salaryTableFrozenLeft.index }} aria-hidden="true" />
        {sortableHeader('employeeName', 'الاسم', `${salaryTableHeaderFrozenClass} hover:text-primary`, { ...fixedSalaryColumnWidth(salaryTableFrozenWidth.name), left: salaryTableFrozenLeft.name })}
        {sortableHeader('jobTitle', 'المسمى الوظيفي', `${salaryTableHeaderFrozenClass} hover:text-primary`, { ...fixedSalaryColumnWidth(salaryTableFrozenWidth.jobTitle), left: salaryTableFrozenLeft.jobTitle })}
        {sortableHeader('nationalId', 'رقم الهوية', `${salaryTableHeaderFrozenClass} hover:text-primary`, { ...fixedSalaryColumnWidth(salaryTableFrozenWidth.nationalId), left: salaryTableFrozenLeft.nationalId })}
        {sortableHeader('platformIncome', 'دخل', 'ta-th border border-border/40')}
        {sortableHeader('workDays', 'أيام العمل', 'ta-th border border-border/40')}
        {sortableHeader('fuelCost', 'البنزين', 'ta-th border border-border/40')}
        {sortableHeader('kilometers', 'الكيلومترات', 'ta-th border border-border/40')}
        {platforms.map((platform) => {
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
        {sortableHeader('totalPlatformOrders', 'إجمالي الطلبات', 'ta-th border border-border/30')}
        {sortableHeader('platformSalaries', 'الراتب الأساسي', `${salaryTableHeaderClass} bg-card`)}
        {sortableHeader('incentives', 'حوافز')}
        {sortableHeader('sickAllowance', 'إجازة مرضية')}
        {sortableHeader('totalWithSalary', 'الإجمالي مع الراتب', `${salaryTableHeaderClass} border-l border-border/40`)}
        {sortableHeader('advanceDeduction', 'سلف')}
        {sortableHeader('violationDeduction', 'مخالفات')}
        {customColumns.map((column) => (
          <th key={column.fullKey} className={`${salaryTableHeaderClass} cursor-pointer select-none hover:brightness-95`} onClick={() => onSort(column.fullKey)}>
            {column.label} <SalarySortIcon field={column.fullKey} sortField={sortField} sortDir={sortDir} />
          </th>
        ))}
        {sortableHeader('totalDeductions', 'إجمالي المستقطعات', `${salaryTableHeaderClass} border-l border-border/40`)}
        {sortableHeader('netSalary', 'المستحق')}
        {sortableHeader('transfer', 'المحوّل')}
        {sortableHeader('remaining', 'المتبقي', `${salaryTableHeaderClass} border-l border-border/40`)}
        {sortableHeader('paymentMethod', 'طريقة الصرف', `${salaryTableHeaderClass} border-l border-border/40 hover:text-foreground`)}
        <th className={`${salaryTableHeaderClass} border-l border-border/50`}>الإجراءات</th>
      </tr>
    </thead>
  );
}
