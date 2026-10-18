import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import type { ViolationRecord } from '@modules/violations/types/violation.types';
import ViolationTable from './ViolationTable';

const violation: ViolationRecord = {
  id: 'vio-1',
  employee_id: 'emp-1',
  employee_name: 'أحمد علي',
  national_id: null,
  violation_details: 'مخالفة سرعة',
  incident_date: '2026-05-01',
  amount: 300,
  apply_month: '2026-05',
  status: 'approved',
  payment_status: 'unpaid',
  payroll_note: '',
  linked_advance_id: null,
  violation_number: 'V-1',
};

function renderTable(overrides: Partial<Parameters<typeof ViolationTable>[0]> = {}) {
  const props = {
    violationsLoading: false,
    filteredSortedViolations: [violation],
    toggleVSort: vi.fn(),
    vSortField: 'incident_date' as const,
    vSortDir: 'desc' as const,
    perms: { can_edit: true, can_delete: true },
    openEditViolation: vi.fn(),
    handleDeleteViolation: vi.fn().mockResolvedValue(undefined),
    deletingId: null,
    handleDeleteViolations: vi.fn().mockResolvedValue(undefined),
    handlePaymentStatusChange: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  render(<ViolationTable {...props} />);
  return props;
}

describe('ViolationTable delete confirmation', () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    await i18n.changeLanguage('ar');
    confirmSpy = vi.spyOn(globalThis, 'confirm');
  });

  afterEach(() => {
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('asks in the app dialog before deleting a single violation', async () => {
    const props = renderTable();

    fireEvent.click(screen.getByRole('button', { name: 'إجراءات المخالفة' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /حذف/u }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(i18n.t('confirmViolationDeleteDescription'));
    expect(props.handleDeleteViolation).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('cancel') }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(props.handleDeleteViolation).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'إجراءات المخالفة' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /حذف/u }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: i18n.t('confirmDeleteAction') }));
    await waitFor(() => expect(props.handleDeleteViolation).toHaveBeenCalledTimes(1));
    expect(props.handleDeleteViolation).toHaveBeenCalledWith('vio-1');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('asks in the app dialog before deleting the selected violations', async () => {
    const props = renderTable();

    fireEvent.click(screen.getByRole('checkbox', { name: 'تحديد المخالفة V-1' }));
    fireEvent.click(screen.getByRole('button', { name: /حذف المحدد/u }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(i18n.t('confirmSelectedViolationsDeleteDescription', { count: 1 }));

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('cancel') }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(props.handleDeleteViolations).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /حذف المحدد/u }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: i18n.t('confirmDeleteAction') }));
    await waitFor(() => expect(props.handleDeleteViolations).toHaveBeenCalledTimes(1));
    expect(props.handleDeleteViolations).toHaveBeenCalledWith(['vio-1']);
  });
});
