import { formatCurrency } from '@shared/lib/formatters';
import { isCustomColumnAddition, isCustomColumnDeduction } from '@shared/lib/customColumns';
import {
  fixedSalaryColumnWidth,
  salaryTableFooterCellClass,
  salaryTableFrozenWidth,
  getPayrollColumnTone,
  type SalaryCustomColumn,
  type SalaryTableTotals,
} from './salaryTableLayout';
import {
  customSalaryColumnId,
  getSalaryStickyOffsets,
  platformSalaryColumnId,
  SALARY_COLUMN_IDS,
} from '../lib/salaryTableColumns';
import { useTl } from '@app/i18n/literals';

export function SalaryTableFooter({
  totals,
  rowCount,
  platforms,
  customColumns,
  visibleColumnIds,
}: Readonly<{
  totals: SalaryTableTotals;
  rowCount: number;
  platforms: string[];
  customColumns: SalaryCustomColumn[];
  visibleColumnIds?: ReadonlySet<string>;
}>) {
  const tl = useTl();
  const cellClass = salaryTableFooterCellClass;
  const stickyBackground = 'hsl(var(--muted))';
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
  const stickyOffsets = getSalaryStickyOffsets(visibleColumnIds ?? new Set([
    SALARY_COLUMN_IDS.index,
    SALARY_COLUMN_IDS.employeeName,
    SALARY_COLUMN_IDS.jobTitle,
    SALARY_COLUMN_IDS.nationalId,
  ]));

  return (
    <tfoot className="sticky bottom-0 z-20" style={{ backgroundColor: stickyBackground }}>
      <tr className="border-t-2 border-border">
        {isVisible(SALARY_COLUMN_IDS.index) && <td className={`${cellClass} sticky text-center`} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.index), insetInlineStart: stickyOffsets.index, zIndex: 20, backgroundColor: stickyBackground }}>—</td>}
        {isVisible(SALARY_COLUMN_IDS.employeeName) && <td className={`${cellClass} sticky border-e border-border/30 text-center`} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.name), insetInlineStart: stickyOffsets.employeeName, zIndex: 20, backgroundColor: stickyBackground }}>{tl('الإجمالي')}</td>}
        {isVisible(SALARY_COLUMN_IDS.jobTitle) && <td className={cellClass} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.jobTitle), position: 'sticky', insetInlineStart: stickyOffsets.jobTitle, zIndex: 20, backgroundColor: stickyBackground }} />}
        {isVisible(SALARY_COLUMN_IDS.nationalId) && <td className={`${cellClass} border-e border-border/30`} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.nationalId), position: 'sticky', insetInlineStart: stickyOffsets.nationalId, zIndex: 20, backgroundColor: stickyBackground }} />}
        {isVisible(SALARY_COLUMN_IDS.platformIncome) && <td className="ta-td border border-border/40 bg-info/10 font-bold text-foreground">{totals.platformIncome.toLocaleString('en-US')}</td>}
        {isVisible(SALARY_COLUMN_IDS.workDays) && <td className="ta-td border border-border/40 bg-info/10 font-bold text-foreground">{Math.round(totals.workDaysSum / Math.max(rowCount, 1))}</td>}
        {isVisible(SALARY_COLUMN_IDS.fuelCost) && <td className="ta-td border border-border/40 bg-info/10 font-bold text-foreground">{totals.fuelCost.toLocaleString('en-US')}</td>}
        {isVisible(SALARY_COLUMN_IDS.kilometers) && <td className="ta-td border border-border/40 bg-info/10 font-bold text-foreground">{totals.kilometers.toLocaleString('en-US')}</td>}
        {visiblePlatforms.map((platform) => {
          const totalOrders = totals.platformOrders[platform] || 0;
          const totalShiftDays = totals.platformShiftDays[platform] || 0;
          const totalSalary = totals.platformSalariesTotals[platform] || 0;
          return (
            <td key={`${platform}-col`} className={`${cellClass} border-e border-border/20 text-foreground`}>
              <div className="flex flex-col items-center leading-tight">
                <span>{tl('{{value}} طلب', { value: totalOrders.toLocaleString('en-US') })}</span>
                {totalShiftDays > 0 ? <span className="text-xs font-normal opacity-75">{tl('{{value}} دوام', { value: totalShiftDays.toLocaleString('en-US') })}</span> : null}
                <span className="text-xs font-normal opacity-75">{formatCurrency(totalSalary)}</span>
              </div>
            </td>
          );
        })}
        {isVisible(SALARY_COLUMN_IDS.totalPlatformOrders) && <td className={`${cellClass} border-e border-border/20 text-center font-bold text-foreground`}>
          <div className="flex flex-col items-center leading-tight">
            <span>{tl('{{value}} طلب', { value: totals.totalOrders.toLocaleString('en-US') })}</span>
            {totals.totalShiftDays > 0 ? <span className="text-xs font-normal opacity-75">{tl('{{value}} دوام', { value: totals.totalShiftDays.toLocaleString('en-US') })}</span> : null}
          </div>
        </td>}
        {isVisible(SALARY_COLUMN_IDS.platformSalaries) && <td className={`${cellClass} border-e border-border/30 text-foreground`}>{totals.platformSalaries.toLocaleString('en-US')}</td>}
        {isVisible(SALARY_COLUMN_IDS.incentives) && <td className={`${cellClass} ${getPayrollColumnTone('addition').footerClass} text-foreground`}>{totals.incentives.toLocaleString('en-US')}</td>}
        {isVisible(SALARY_COLUMN_IDS.sickAllowance) && <td className={`${cellClass} ${getPayrollColumnTone('allowance').footerClass} text-foreground`}>{totals.sickAllowance.toLocaleString('en-US')}</td>}
        {visibleAdditionColumns.map((column) => {
          const total = totals.customColTotals[column.fullKey] || 0;
          return <td key={column.fullKey} className={`${cellClass} ${getPayrollColumnTone(column.columnType).footerClass} text-foreground`}>{total > 0 ? total.toLocaleString('en-US') : '—'}</td>;
        })}
        {isVisible(SALARY_COLUMN_IDS.totalWithSalary) && <td className={`${cellClass} ${getPayrollColumnTone('addition').footerClass} border-e border-border/30 text-foreground`}>{totals.totalWithSalary.toLocaleString('en-US')}</td>}
        {isVisible(SALARY_COLUMN_IDS.advanceDeduction) && <td className={`${cellClass} ${getPayrollColumnTone('deduction').footerClass} text-foreground`}>{totals.advance.toLocaleString('en-US')}</td>}
        {isVisible(SALARY_COLUMN_IDS.violationDeduction) && <td className={`${cellClass} ${getPayrollColumnTone('deduction').footerClass} text-foreground`}>{totals.violations.toLocaleString('en-US')}</td>}
        {visibleDeductionColumns.map((column) => {
          const total = totals.customColTotals[column.fullKey] || 0;
          return <td key={column.fullKey} className={`${cellClass} ${getPayrollColumnTone(column.columnType).footerClass} text-foreground`}>{total > 0 ? total.toLocaleString('en-US') : '—'}</td>;
        })}
        {isVisible(SALARY_COLUMN_IDS.totalDeductions) && <td className={`${cellClass} ${getPayrollColumnTone('deduction').footerClass} border-e border-border/30 text-foreground`}>{totals.totalDed.toLocaleString('en-US')}</td>}
        {isVisible(SALARY_COLUMN_IDS.netSalary) && <td className={`${cellClass} text-base text-foreground ${totals.net < 0 ? 'text-destructive' : ''}`}>{totals.net.toLocaleString('en-US')}</td>}
        {isVisible(SALARY_COLUMN_IDS.transfer) && <td className={cellClass}>{totals.transfer.toLocaleString('en-US')}</td>}
        {isVisible(SALARY_COLUMN_IDS.remaining) && <td className={`${cellClass} border-e border-border/30`}>{totals.remaining.toLocaleString('en-US')}</td>}
        {isVisible(SALARY_COLUMN_IDS.paymentMethod) && <td className={cellClass} />}
        {isVisible(SALARY_COLUMN_IDS.actions) && <td className={`${cellClass} border-e border-border/30`} />}
      </tr>
    </tfoot>
  );
}
