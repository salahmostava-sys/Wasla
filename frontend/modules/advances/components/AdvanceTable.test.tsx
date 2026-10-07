import { useRef, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AdvanceTable } from './AdvanceTable';
import { GlobalDataTableSorting } from '@shared/components/table/GlobalDataTableSorting';
import type { AdvanceSortField, EmployeeSummary } from '../types/advance.types';

function ReadOnlyAdvances() {
  const tableRef = useRef<HTMLTableElement>(null);
  const [viewed, setViewed] = useState('');
  const [sortField, setSortField] = useState<AdvanceSortField | null>(null);
  const summary: EmployeeSummary = { employeeId: 'demo-1', employeeName: 'محمد علي', nationalId: 'DEMO-001', totalDebt: 100, totalPaid: 20, remaining: 80, activeAdvances: [], allAdvances: [], isWrittenOff: false, latestDisbursementDate: '2026-10-01' };
  return <>
    <GlobalDataTableSorting />
    <AdvanceTable loading={false} filtered={[summary]} grandTotals={{ count: 1, totalDebt: 100, totalPaid: 20, remaining: 80 }} permissions={{ can_edit: false }} sortField={sortField} sortDir="asc" handleSort={setSortField} tableRef={tableRef} filters={{}} setFilter={() => { /* This fixture has no active filters. */ }} resetFilters={() => { /* This fixture has no active filters. */ }} activeCount={0} setTransactionsEmployee={employee => setViewed(employee?.name ?? '')} setDeleteEmployeeAdvancesId={() => { /* Deletion is unavailable to the view-only user. */ }} />
    {viewed && <p>تفاصيل السلف: {viewed}</p>}
  </>;
}

describe('advance table audit regressions', () => {
  it('offers a focusable details action without granting edit permission', () => {
    render(<ReadOnlyAdvances />);
    const view = screen.getByRole('button', { name: 'عرض سلف محمد علي' });
    view.focus();
    expect(view).toHaveFocus();
    fireEvent.click(view);
    expect(screen.getByText('تفاصيل السلف: محمد علي')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'حذف جميع سلف هذا المندوب' })).not.toBeInTheDocument();
  });

  it('announces page-managed sorting without losing column header semantics', () => {
    render(<ReadOnlyAdvances />);
    fireEvent.click(screen.getByRole('button', { name: 'اسم المندوب' }));
    expect(screen.getByRole('columnheader', { name: 'اسم المندوب' })).toHaveAttribute('aria-sort', 'ascending');
  });
});
