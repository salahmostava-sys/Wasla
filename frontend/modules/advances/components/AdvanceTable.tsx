import React, { type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Edit, Trash2 } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import type { FilterState } from '@shared/hooks/useAdvancedFilter';
import type { Advance, AdvanceSortField, EmployeeSummary } from '@modules/advances/types/advance.types';
import { Skeleton } from '@shared/components/ui/skeleton';
import { formatCurrency } from '@shared/lib/formatters';
import { DateRangeField } from '@shared/components/DateRangeField';
import { TableScrollRegion } from '@shared/components/ui/table-scroll-region';

const SortIcon = ({ field, sortField, sortDir }: Readonly<{ field: AdvanceSortField; sortField: AdvanceSortField | null; sortDir: 'asc' | 'desc' }>) => {
  if (sortField !== field) return <span className="inline-block w-2.5 ms-0.5" aria-hidden />;
  return <span className="text-xs ms-0.5" aria-hidden>{sortDir === 'asc' ? '↑' : '↓'}</span>;
};

export interface AdvanceTableProps {
  loading: boolean;
  filtered: EmployeeSummary[];
  grandTotals: { count: number; totalDebt: number; totalPaid: number; remaining: number };
  permissions: { can_edit: boolean };
  sortField: AdvanceSortField | null;
  sortDir: 'asc' | 'desc';
  handleSort: (field: AdvanceSortField) => void;
  tableRef: RefObject<HTMLTableElement>;
  filters: FilterState;
  setFilter: (key: string, values: string[]) => void;
  resetFilters: () => void;
  activeCount: number;
  setTransactionsEmployee: (v: {
    id: string;
    name: string;
    nationalId: string;
    totalDebt: number;
    totalPaid: number;
    remaining: number;
    isWrittenOff?: boolean;
    allAdvances: Advance[];
  } | null) => void;
  setDeleteEmployeeAdvancesId: (id: string | null) => void;
}

export const AdvanceTable = ({
  loading,
  filtered,
  grandTotals,
  permissions,
  sortField,
  sortDir,
  handleSort,
  tableRef,
  filters,
  setFilter,
  resetFilters,
  activeCount,
  setTransactionsEmployee,
  setDeleteEmployeeAdvancesId,
}: Readonly<AdvanceTableProps>) => {
  const { t } = useTranslation();
  if (loading) {
    return (
      <div className="bg-card border border-border/50 p-8 rounded-lg flex flex-col gap-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (filtered.length === 0) {
    return <div className="text-center py-16 text-muted-foreground bg-card border border-border/50 rounded-lg">{t('advanceNoMatches')}</div>;
  }
  const colCount = permissions.can_edit ? 7 : 6;
  const dr = filters.date_range ?? ['', ''];
  const openTransactions = (summary: EmployeeSummary) => setTransactionsEmployee({
    id: summary.employeeId, name: summary.employeeName, nationalId: summary.nationalId,
    totalDebt: summary.totalDebt, totalPaid: summary.totalPaid, remaining: summary.remaining,
    isWrittenOff: summary.isWrittenOff, allAdvances: summary.allAdvances,
  });
  const columns: { field: AdvanceSortField; label: string; tone?: string }[] = [
    { field: 'employeeName', label: t('advanceRiderName') },
    { field: 'nationalId', label: t('advanceResidencyNumber') },
    { field: 'totalDebt', label: t('advanceDebt'), tone: 'text-info' },
    { field: 'totalPaid', label: t('advancePaid'), tone: 'text-success' },
    { field: 'remaining', label: t('advanceRemaining'), tone: 'text-destructive' },
  ];
  return (
    <div className="bg-card shadow-card overflow-hidden rounded-lg">
      <TableScrollRegion ariaLabel={t('advanceTable')}>
        <table ref={tableRef} data-sort-managed className="data-table w-full text-sm">
          <thead>
            <tr className="ta-thead">
              <th className="ta-th w-12">#</th>
              {columns.map(column => (
                <th key={column.field} scope="col" aria-sort={sortField === column.field ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} className={`ta-th select-none ${column.tone ?? ''}`}>
                  <Button variant="ghost" type="button" onClick={() => handleSort(column.field)} className="h-auto min-h-0 gap-1 rounded bg-transparent p-0 text-xs text-inherit hover:bg-transparent hover:text-foreground">
                    {column.label} <SortIcon field={column.field} sortField={sortField} sortDir={sortDir} />
                  </Button>
                </th>
              ))}
              {permissions.can_edit && <th className="table-col-compact ta-th w-20">{t('actions')}</th>}
            </tr>
            <tr className="no-print-table-export bg-muted/25 border-b border-border/50">
              <td colSpan={colCount} className="ta-td">
                <div className="flex flex-wrap items-center gap-3 justify-end">
                  <span className="text-xs text-muted-foreground font-medium">{t('advanceDisbursementDateFilter')}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <DateRangeField
                      from={dr[0] || ''}
                      to={dr[1] || ''}
                      onChange={({ from, to }) => setFilter('date_range', [from, to])}
                      className="w-56"
                    />
                    {activeCount > 0 && (
                      <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={resetFilters}>
                        {t('advanceClearFilter')}
                      </Button>
                    )}
                  </div>
                </div>
              </td>
            </tr>
          </thead>
          <tbody>
            {filtered.map((s, idx) => (
              <React.Fragment key={s.employeeId}>
                <tr className={`border-b border-border/30 hover:bg-muted/20 transition-colors cursor-pointer ${s.isWrittenOff ? 'opacity-60' : ''}`}
                  onClick={() => openTransactions(s)}>
                  <td className="ta-td text-muted-foreground font-mono">{idx + 1}</td>
                  <td className="ta-td">
                    <div className="flex items-center gap-2">
                      <Button variant="ghost" type="button" aria-label={t('advanceViewNamed', { name: s.employeeName })} className="h-auto min-h-0 rounded bg-transparent p-0 font-semibold text-primary text-sm hover:bg-transparent hover:underline" onClick={event => { event.stopPropagation(); openTransactions(s); }}>{s.employeeName}</Button>
                      {s.isWrittenOff && <span className="text-xs bg-destructive/10 text-destructive px-1.5 py-0.5 rounded-full font-semibold">{t('advanceWrittenOff')}</span>}
                    </div>
                  </td>
                  <td className="ta-td font-mono text-foreground"><span dir="ltr">{s.nationalId}</span></td>
                  <td className="ta-td">
                    <span className="font-bold text-info text-sm">{formatCurrency(s.totalDebt, t('currencySar'))}</span>
                  </td>
                  <td className="ta-td">
                    <span className="font-bold text-success text-sm">{formatCurrency(s.totalPaid, t('currencySar'))}</span>
                  </td>
                  <td className="ta-td">
                    <span className={`font-bold text-sm ${s.remaining > 0 ? 'text-destructive' : 'text-success'}`}>{formatCurrency(s.remaining, t('currencySar'))}</span>
                  </td>
                  {permissions.can_edit && (
                    <td className="ta-td" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center justify-center gap-1">
                        <Button variant="ghost" type="button"
                          onClick={() => openTransactions(s)}
                          className="p-1.5 rounded hover:bg-primary/10 text-muted-foreground hover:text-primary transition-colors"
                          title={t('advanceViewEdit')}
                          aria-label={t('advanceViewEditNamed', { name: s.employeeName })}
                        >
                          <Edit size={13} />
                        </Button>
                        <Button variant="ghost" type="button"
                          onClick={() => setDeleteEmployeeAdvancesId(s.employeeId)}
                          className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                          title={t('advanceDeleteAll')}
                          aria-label={t('advanceDeleteAllNamed', { name: s.employeeName })}
                        >
                          <Trash2 size={14} className="text-destructive" />
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              </React.Fragment>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-muted/70 border-t-2 border-border/60">
              <td colSpan={2} className="ta-td font-bold text-muted-foreground">
                {t('advanceTotalRiders', { count: grandTotals.count })}
              </td>
              <td className="ta-td text-muted-foreground">—</td>
              <td className="ta-td">
                <span className="font-bold text-info text-sm">{formatCurrency(grandTotals.totalDebt, t('currencySar'))}</span>
              </td>
              <td className="ta-td">
                <span className="font-bold text-success text-sm">{formatCurrency(grandTotals.totalPaid, t('currencySar'))}</span>
              </td>
              <td className="ta-td">
                <span className="font-bold text-destructive text-sm">{formatCurrency(grandTotals.remaining, t('currencySar'))}</span>
              </td>
              {permissions.can_edit && <td />}
            </tr>
          </tfoot>
        </table>
      </TableScrollRegion>
    </div>
  );
};
