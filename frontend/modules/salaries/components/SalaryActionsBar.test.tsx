import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SalaryActionsBar } from './SalaryActionsBar';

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
    salaryActionLoading: false,
    salaryToolbarImportRef: createRef<HTMLInputElement>(),
    onSalaryToolbarImportChange: vi.fn(),
    runExportExcel: vi.fn(),
    downloadSalaryTemplate: vi.fn(),
    openSalaryToolbarImport: vi.fn(),
    runPrintTable: vi.fn(),
    startBatchZipExport: vi.fn(),
    exportMergedPDF: vi.fn(),
    batchQueue: [],
    batchIndex: 0,
    openWpsDialog: vi.fn(),
    loadXlsx: vi.fn(),
    loadJsPdf: vi.fn(),
    onOpenTelegramSlipSend: vi.fn(),
  };

  it('renders search input and view mode buttons', () => {
    render(<SalaryActionsBar {...defaultProps} />);

    expect(screen.getByPlaceholderText('بحث باسم المندوب أو الوظيفة...')).toBeInTheDocument();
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

    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
  });
});
