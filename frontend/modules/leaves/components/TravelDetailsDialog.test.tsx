import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AbsenceRequest } from '@shared/lib/leaveAbsence';

const { updateTravelDetails } = vi.hoisted(() => ({ updateTravelDetails: vi.fn() }));
vi.mock('@services/leaveService', () => ({ leaveService: { updateTravelDetails } }));
vi.mock('@shared/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { TravelDetailsDialog } from './TravelDetailsDialog';

const traveller: AbsenceRequest = {
  id: 'r1',
  employee_id: 'e1',
  employee_name: 'سعيد',
  status: 'approved',
  start_date: '2026-12-01',
  end_date: '2026-12-20',
  returned_on: null,
  is_travel: true,
  exit_reentry_visa_no: 'V-1',
  exit_reentry_visa_expiry: '2026-12-15',
};

describe('TravelDetailsDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateTravelDetails.mockResolvedValue(undefined);
  });

  it('warns, without blocking, when the visa expires before the expected return', () => {
    render(<TravelDetailsDialog request={traveller} onClose={vi.fn()} onSaved={vi.fn()} />);

    expect(screen.getByText('التأشيرة تنتهي قبل موعد العودة المتوقع (2026-12-21)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'حفظ' })).toBeEnabled();
  });

  it('keeps typed edits when the rows are refetched', () => {
    const { rerender } = render(<TravelDetailsDialog request={traveller} onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('رقم تأشيرة الخروج والعودة'), { target: { value: 'V-2' } });

    rerender(<TravelDetailsDialog request={{ ...traveller }} onClose={vi.fn()} onSaved={vi.fn()} />);

    expect(screen.getByLabelText('رقم تأشيرة الخروج والعودة')).toHaveValue('V-2');
  });

  it('saves the edited visa number', async () => {
    const onSaved = vi.fn();
    render(<TravelDetailsDialog request={traveller} onClose={vi.fn()} onSaved={onSaved} />);

    fireEvent.change(screen.getByLabelText('رقم تأشيرة الخروج والعودة'), { target: { value: 'V-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(updateTravelDetails).toHaveBeenCalledWith('r1', {
      is_travel: true,
      exit_reentry_visa_no: 'V-2',
      exit_reentry_visa_expiry: '2026-12-15',
    });
  });
});
