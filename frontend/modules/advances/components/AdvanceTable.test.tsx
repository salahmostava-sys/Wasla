import { useRef, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { AdvanceTable } from './AdvanceTable';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import { GlobalDataTableSorting } from '@shared/components/table/GlobalDataTableSorting';
import type { AdvanceSortField, EmployeeSummary } from '../types/advance.types';

function ReadOnlyAdvances({ canEdit = false, empty = false } = {}) {
  const tableRef = useRef<HTMLTableElement>(null);
  const [viewed, setViewed] = useState('');
  const [sortField, setSortField] = useState<AdvanceSortField | null>(null);
  const [deleted, setDeleted] = useState<string | null>(null);
  const summary: EmployeeSummary = { employeeId: 'demo-1', employeeName: 'محمد علي', nationalId: 'DEMO-001', totalDebt: 100, totalPaid: 20, remaining: 80, activeAdvances: [], allAdvances: [], isWrittenOff: false, latestDisbursementDate: '2026-10-01' };
  return <>
    <GlobalDataTableSorting />
    <AdvanceTable loading={false} filtered={empty ? [] : [summary]} grandTotals={{ count: 1, totalDebt: 100, totalPaid: 20, remaining: 80 }} permissions={{ can_edit: canEdit }} sortField={sortField} sortDir="asc" handleSort={setSortField} tableRef={tableRef} filters={{}} setFilter={vi.fn()} resetFilters={vi.fn()} activeCount={0} setTransactionsEmployee={employee => setViewed(employee?.name ?? '')} setDeleteEmployeeAdvancesId={setDeleted} />
    {viewed && <p>تفاصيل السلف: {viewed}</p>}
    {deleted && <p>Delete confirmation: {deleted}</p>}
  </>;
}

describe('advance table audit regressions', () => {
  beforeEach(async () => {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'ar');
    await i18n.changeLanguage('ar');
  });
  it('localizes the English table and exposes named scrolling and employee actions', () => {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en');
    render(<LanguageProvider><ReadOnlyAdvances canEdit /></LanguageProvider>);
    expect(screen.getByRole('region', { name: 'Advances table' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('columnheader', { name: 'Rider name' })).toBeInTheDocument();
    expect(screen.getByText('Total (1 rider)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View advances for محمد علي' }));
    expect(screen.getByText('تفاصيل السلف: محمد علي')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete all advances for محمد علي' }));
    expect(screen.getByText('Delete confirmation: demo-1')).toBeInTheDocument();
  });

  it('localizes the English empty state', () => {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en');
    render(<LanguageProvider><ReadOnlyAdvances empty /></LanguageProvider>);
    expect(screen.getByText('No matching advances')).toBeInTheDocument();
  });

  it('offers a focusable details action without granting edit permission', () => {
    render(<ReadOnlyAdvances />);
    const view = screen.getByRole('button', { name: 'عرض سلف محمد علي' });
    view.focus();
    expect(view).toHaveFocus();
    fireEvent.click(view);
    expect(screen.getByText('تفاصيل السلف: محمد علي')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /حذف جميع سلف/ })).not.toBeInTheDocument();
  });

  it('announces page-managed sorting without losing column header semantics', () => {
    render(<ReadOnlyAdvances />);
    fireEvent.click(screen.getByRole('button', { name: 'اسم المندوب' }));
    expect(screen.getByRole('columnheader', { name: 'اسم المندوب' })).toHaveAttribute('aria-sort', 'ascending');
  });
});
