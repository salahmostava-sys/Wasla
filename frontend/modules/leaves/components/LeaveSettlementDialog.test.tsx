import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LeaveSettlementDialog } from './LeaveSettlementDialog';
import type { LeaveBalance } from '@modules/leaves/types/leave.types';

vi.mock('@services/leaveService', () => ({
  leaveService: {
    settleBalance: vi.fn(),
  },
}));

const mockBalance: LeaveBalance = {
  employee_id: 'emp-1',
  employee_name: 'علي حسن',
  opening_days: 0,
  accrued_days: 30,
  carryover_days: 0,
  adjustment_days: 0,
  used_days: 10,
  encashed_days: 0,
  pending_days: 0,
  available_days: 20,
  settled_days: 20,
};

describe('LeaveSettlementDialog', () => {
  it('renders modal header when balance is provided', () => {
    render(
      <LeaveSettlementDialog
        balance={mockBalance}
        onClose={vi.fn()}
        onSettled={vi.fn()}
      />
    );

    expect(screen.getByText(/تصفية رصيد الإجازات/i)).toBeInTheDocument();
    expect(screen.getByText('علي حسن')).toBeInTheDocument();
  });

  it('calls onClose when cancel button is clicked', () => {
    const onClose = vi.fn();

    render(
      <LeaveSettlementDialog
        balance={mockBalance}
        onClose={onClose}
        onSettled={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /إلغاء/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
