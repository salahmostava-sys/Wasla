import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';

import { DeleteAllEmployeeAdvancesDialog, employeesWithoutAdvances } from './AdvanceManagementDialogs';

describe('advance management dialogs', () => {
  beforeEach(async () => { await i18n.changeLanguage('ar'); });

  it('localizes the destructive warning and keeps pending confirmation disabled in English', async () => {
    await i18n.changeLanguage('en');
    const onConfirm = vi.fn();
    const { rerender } = render(<DeleteAllEmployeeAdvancesDialog open onOpenChange={vi.fn()} deleting={false} onConfirm={onConfirm} />);
    const dialog = screen.getByRole('alertdialog', { name: 'Confirm deletion of all advances' });
    expect(dialog).toHaveAttribute('dir', 'ltr');
    expect(dialog).toHaveTextContent('All advances and installments for this rider will be permanently deleted. Continue?');
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    rerender(<DeleteAllEmployeeAdvancesDialog open onOpenChange={vi.fn()} deleting onConfirm={onConfirm} />);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Deleting...' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
  it('offers only employees who do not already have an advance', () => {
    const eligibleEmployees = employeesWithoutAdvances(
      [
        { id: 'existing', name: 'مندوب لديه سلفة' },
        { id: 'eligible', name: 'مندوب متاح' },
      ],
      [{
        employeeId: 'existing',
        employeeName: 'مندوب لديه سلفة',
        nationalId: '100',
        totalDebt: 500,
        totalPaid: 100,
        remaining: 400,
        activeAdvances: [],
        allAdvances: [],
        isWrittenOff: false,
        latestDisbursementDate: '2026-08-01',
      }],
    );

    expect(eligibleEmployees).toEqual([{ id: 'eligible', name: 'مندوب متاح' }]);
  });

  it('requires an explicit confirmation before deleting all employee advances', () => {
    const onConfirm = vi.fn();
    render(
      <DeleteAllEmployeeAdvancesDialog
        open
        onOpenChange={vi.fn()}
        deleting={false}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByText(/جميع سلف هذا المندوب/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'حذف نهائياً' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
