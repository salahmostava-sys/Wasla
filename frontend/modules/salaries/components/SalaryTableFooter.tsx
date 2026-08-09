import { formatCurrency } from '@shared/lib/formatters';
import {
  fixedSalaryColumnWidth,
  salaryTableFooterCellClass,
  salaryTableFrozenLeft,
  salaryTableFrozenWidth,
  type SalaryTableTotals,
} from './salaryTableLayout';

export function SalaryTableFooter({
  totals,
  rowCount,
  platforms,
  customColumns,
}: Readonly<{
  totals: SalaryTableTotals;
  rowCount: number;
  platforms: string[];
  customColumns: Array<{ fullKey: string }>;
}>) {
  const cellClass = salaryTableFooterCellClass;
  const stickyBackground = 'hsl(var(--muted))';

  return (
    <tfoot className="sticky bottom-0 z-20" style={{ backgroundColor: stickyBackground }}>
      <tr className="border-t-2 border-border">
        <td className={`${cellClass} sticky text-center`} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.index), left: salaryTableFrozenLeft.index, zIndex: 20, backgroundColor: stickyBackground }}>—</td>
        <td className={`${cellClass} sticky border-l border-border/30 text-center`} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.name), left: salaryTableFrozenLeft.name, zIndex: 20, backgroundColor: stickyBackground }}>الإجمالي</td>
        <td className={cellClass} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.jobTitle), position: 'sticky', left: salaryTableFrozenLeft.jobTitle, zIndex: 20, backgroundColor: stickyBackground }} />
        <td className={`${cellClass} border-l border-border/30`} style={{ ...fixedSalaryColumnWidth(salaryTableFrozenWidth.nationalId), position: 'sticky', left: salaryTableFrozenLeft.nationalId, zIndex: 20, backgroundColor: stickyBackground }} />
        <td className="ta-td border border-border/40 bg-info/10 font-bold text-foreground">{totals.platformIncome.toLocaleString('en-US')}</td>
        <td className="ta-td border border-border/40 bg-info/10 font-bold text-foreground">{Math.round(totals.workDaysSum / Math.max(rowCount, 1))}</td>
        <td className="ta-td border border-border/40 bg-info/10 font-bold text-foreground">{totals.fuelCost.toLocaleString('en-US')}</td>
        <td className="ta-td border border-border/40 bg-info/10 font-bold text-foreground">{totals.kilometers.toLocaleString('en-US')}</td>
        {platforms.map((platform) => {
          const totalOrders = totals.platformOrders[platform] || 0;
          const totalShiftDays = totals.platformShiftDays[platform] || 0;
          const totalSalary = totals.platformSalariesTotals[platform] || 0;
          return (
            <td key={`${platform}-col`} className={`${cellClass} border-l border-border/20 text-foreground`}>
              <div className="flex flex-col items-center leading-tight">
                <span>{totalOrders.toLocaleString('en-US')} طلب</span>
                {totalShiftDays > 0 ? <span className="text-[10px] font-normal opacity-75">{totalShiftDays.toLocaleString('en-US')} دوام</span> : null}
                <span className="text-[10px] font-normal opacity-75">{formatCurrency(totalSalary)}</span>
              </div>
            </td>
          );
        })}
        <td className={`${cellClass} border-l border-border/20 text-center font-bold text-foreground`}>
          <div className="flex flex-col items-center leading-tight">
            <span>{totals.totalOrders.toLocaleString('en-US')} طلب</span>
            {totals.totalShiftDays > 0 ? <span className="text-[10px] font-normal opacity-75">{totals.totalShiftDays.toLocaleString('en-US')} دوام</span> : null}
          </div>
        </td>
        <td className={`${cellClass} border-l border-border/30 text-foreground`}>{totals.platformSalaries.toLocaleString('en-US')}</td>
        <td className={`${cellClass} text-foreground`}>{totals.incentives.toLocaleString('en-US')}</td>
        <td className={`${cellClass} text-foreground`}>{totals.sickAllowance.toLocaleString('en-US')}</td>
        <td className={`${cellClass} border-l border-border/30 text-foreground`}>{totals.totalWithSalary.toLocaleString('en-US')}</td>
        <td className={`${cellClass} text-foreground`}>{totals.advance.toLocaleString('en-US')}</td>
        <td className={`${cellClass} text-foreground`}>{totals.violations.toLocaleString('en-US')}</td>
        {customColumns.map((column) => {
          const total = totals.customColTotals[column.fullKey] || 0;
          return <td key={column.fullKey} className={`${cellClass} text-foreground`}>{total > 0 ? total.toLocaleString('en-US') : '—'}</td>;
        })}
        <td className={`${cellClass} border-l border-border/30 text-foreground`}>{totals.totalDed.toLocaleString('en-US')}</td>
        <td className={`${cellClass} text-base text-foreground ${totals.net < 0 ? 'text-destructive' : ''}`}>{totals.net.toLocaleString('en-US')}</td>
        <td className={cellClass}>{totals.transfer.toLocaleString('en-US')}</td>
        <td className={`${cellClass} border-l border-border/30`}>{totals.remaining.toLocaleString('en-US')}</td>
        <td className={cellClass} />
        <td className={`${cellClass} border-l border-border/30`} />
        <td className={cellClass} />
      </tr>
    </tfoot>
  );
}
