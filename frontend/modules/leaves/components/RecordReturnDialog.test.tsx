import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AbsenceRequest } from '@shared/lib/leaveAbsence';

const { recordReturn, toastError } = vi.hoisted(() => ({ recordReturn: vi.fn(), toastError: vi.fn() }));

vi.mock('@services/leaveService', () => ({ leaveService: { recordReturn } }));
vi.mock('@shared/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: toastError } }));
vi.mock('@shared/lib/formatters', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@shared/lib/formatters')>()),
  todayISO: () => '2026-12-08',
}));

import { RecordReturnDialog } from './RecordReturnDialog';

const lateRequest: AbsenceRequest = {
  id: 'r1',
  employee_id: 'e1',
  employee_name: 'سعيد',
  status: 'approved',
  start_date: '2026-11-20',
  end_date: '2026-12-03',
  returned_on: null,
  is_travel: false,
  exit_reentry_visa_expiry: null,
};

describe('RecordReturnDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    recordReturn.mockResolvedValue(undefined);
  });

  it('prefills the attendance hint date and records it', async () => {
    const onSaved = vi.fn();
    render(<RecordReturnDialog request={lateRequest} hintDate="2026-12-07" onClose={vi.fn()} onSaved={onSaved} />);

    expect(screen.getByText('التاريخ مأخوذ من الحضور: سُجّل حاضراً يوم 2026-12-07')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'سجّل المباشرة' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(recordReturn).toHaveBeenCalledWith('r1', '2026-12-07', undefined);
  });

  it('prefills the expected return for a leave approved after it ended', async () => {
    render(<RecordReturnDialog request={lateRequest} suggestedDate="2026-12-04" onClose={vi.fn()} onSaved={vi.fn()} />);

    expect(screen.getByText(/انتهت الإجازة قبل اعتمادها — اقترحنا يوم العودة المتوقع 2026-12-04/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'سجّل المباشرة' }));

    await waitFor(() => expect(recordReturn).toHaveBeenCalledWith('r1', '2026-12-04', undefined));
  });

  it('defaults the return date to today without a hint', async () => {
    render(<RecordReturnDialog request={lateRequest} onClose={vi.fn()} onSaved={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'سجّل المباشرة' }));

    await waitFor(() => expect(recordReturn).toHaveBeenCalledWith('r1', '2026-12-08', undefined));
  });

  it('offers to undo a recorded return', async () => {
    const onSaved = vi.fn();
    render(
      <RecordReturnDialog
        request={{ ...lateRequest, returned_on: '2026-12-05' }}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    );

    expect(screen.getByText('سُجّلت المباشرة يوم 2026-12-05')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'تراجع عن المباشرة' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(recordReturn).toHaveBeenCalledWith('r1', null);
  });

  it('keeps the dialog open and reports the error when saving fails', async () => {
    recordReturn.mockRejectedValue(new Error('لا تُسجَّل المباشرة إلا لإجازة معتمدة'));
    const onClose = vi.fn();
    const onSaved = vi.fn();
    render(<RecordReturnDialog request={lateRequest} onClose={onClose} onSaved={onSaved} />);

    fireEvent.click(screen.getByRole('button', { name: 'سجّل المباشرة' }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith('تعذّر حفظ المباشرة', expect.anything()));
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
