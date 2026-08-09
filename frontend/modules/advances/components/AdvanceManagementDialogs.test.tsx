import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DeleteAllEmployeeAdvancesDialog, employeesWithoutAdvances } from './AdvanceManagementDialogs';

describe('advance management dialogs', () => {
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
