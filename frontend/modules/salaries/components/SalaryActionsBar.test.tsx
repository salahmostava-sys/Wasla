import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { BatchProgressBar, SalaryActionsBar } from './SalaryActionsBar';
import { buildSalaryTableColumns } from '../lib/salaryTableColumns';
import i18n from '@app/i18n';

describe('SalaryActionsBar', () => {
  const defaultProps = {
    search: '',
    setSearch: vi.fn(),
    statusFilter: 'all',
    setStatusFilter: vi.fn(),
    viewMode: 'table' as const,
    setViewMode: vi.fn(),
    pendingCount: 5,
    canEdit: true,
    canApprove: true,
    approveAll: vi.fn(),
    approveAllPending: false,
    salaryActionLoading: false,
    salaryToolbarImportRef: createRef<HTMLInputElement>(),
    onSalaryToolbarImportChange: vi.fn(),
    runExportExcel: vi.fn(),
    downloadSalaryTemplate: vi.fn(),
    openSalaryToolbarImport: vi.fn(),
    runPrintTable: vi.fn(),
    startBatchZipExport: vi.fn(),
    batchQueue: [],
    batchIndex: 0,
    openWpsDialog: vi.fn(),
    loadXlsx: vi.fn(),
    onOpenTelegramSlipSend: vi.fn(),
    columnDefinitions: buildSalaryTableColumns([], {}),
    visibleColumnIds: new Set(buildSalaryTableColumns([], {}).map((column) => column.id)),
    isRTL: true,
    onColumnVisibilityChange: vi.fn(),
    onShowAllColumns: vi.fn(),
    onResetColumns: vi.fn(),
  };

  it('renders search input and view mode buttons', () => {
    render(<SalaryActionsBar {...defaultProps} />);

    expect(screen.getByPlaceholderText('بحث باسم المندوب أو الوظيفة...')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'الأعمدة' })).toBeVisible();
  });

  it('keeps English toolbar callbacks and permission gates unchanged', async () => {
    await i18n.changeLanguage('en');
    try {
      const setSearch = vi.fn();
      const approveAll = vi.fn();
      const onZoomChange = vi.fn();
      const { rerender } = render(<SalaryActionsBar {...defaultProps} isRTL={false}
        setSearch={setSearch} approveAll={approveAll} onZoomChange={onZoomChange} />);
      fireEvent.change(screen.getByPlaceholderText('Search by rider name or job...'), { target: { value: 'محمد' } });
      expect(setSearch).toHaveBeenCalledWith('محمد');
      expect(screen.getByRole('button', { name: /Filter salary status/ })).toHaveTextContent('All statuses');
      fireEvent.click(screen.getByRole('button', { name: 'Approve all (5)' }));
      expect(approveAll).toHaveBeenCalledOnce();
      fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
      expect(onZoomChange).toHaveBeenCalledWith(75);
      rerender(<SalaryActionsBar {...defaultProps} isRTL={false} canEdit={false} canApprove={false} />);
      expect(screen.queryByRole('button', { name: 'Approve all (5)' })).not.toBeInTheDocument();
    } finally { await i18n.changeLanguage('ar'); }
  });

  it('calls setSearch when typing in search input', () => {
    const setSearch = vi.fn();
    render(<SalaryActionsBar {...defaultProps} setSearch={setSearch} />);

    const searchInput = screen.getByPlaceholderText('بحث باسم المندوب أو الوظيفة...');
    fireEvent.change(searchInput, { target: { value: 'محمد' } });

    expect(setSearch).toHaveBeenCalledWith('محمد');
  });

  it('calls setViewMode when view mode buttons are clicked', () => {
    const setViewMode = vi.fn();
    render(<SalaryActionsBar {...defaultProps} setViewMode={setViewMode} />);

    const table = screen.getByRole('button', { name: 'عرض الجدول' });
    const cards = screen.getByRole('button', { name: 'عرض البطاقات' });
    expect(table).toHaveAttribute('aria-pressed', 'true');
    expect(cards).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(cards);
    expect(setViewMode).toHaveBeenCalledWith('cards');
    fireEvent.click(table);
    expect(setViewMode).toHaveBeenCalledWith('table');
  });

  it('shows a real pending state while bulk approval is in flight', () => {
    render(<SalaryActionsBar {...defaultProps} approveAllPending />);

    expect(screen.getByRole('button', { name: 'جارٍ الاعتماد...' })).toBeDisabled();
  });

  it('does not offer a merged PDF export', () => {
    render(<SalaryActionsBar {...defaultProps} />);

    fireEvent.click(screen.getByRole('button', { name: 'إجراءات الملفات والبيانات' }));

    expect(screen.queryByText('PDF مدمج للكل')).not.toBeInTheDocument();
  });

  it('animates batch progress with scaleX instead of width', () => {
    const { container } = render(<BatchProgressBar batchQueue={['a', 'b', 'c', 'd'] as never} batchIndex={1} batchMonth="2025-01" />);
    const bar = container.querySelector('[style*="scaleX"]') as HTMLElement;
    expect(bar).not.toBeNull();
    expect(bar.style.transform).toBe('scaleX(0.25)');
    expect(bar.style.width).toBe('');
    expect(bar.className).toContain('origin-left');
    expect(bar.className).toContain('rtl:origin-right');
    expect(bar.className).toContain('motion-reduce:transition-none');
  });
});
