import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RentalAssignmentDialog } from './RentalAssignmentDialog';
import { vehicleService } from '@services/vehicleService';
import { toast } from '@shared/components/ui/sonner';

vi.mock('@services/vehicleService', () => ({
  vehicleService: { createRentalAssignment: vi.fn() },
}));
vi.mock('@shared/components/ui/sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

describe('RentalAssignmentDialog validation', () => {
  it('shows each missing field under that field instead of a toast', () => {
    render(<RentalAssignmentDialog open onClose={vi.fn()} onSaved={vi.fn()} vehicles={[]} />);

    fireEvent.click(screen.getByRole('button', { name: 'تسجيل الإيجار' }));

    const messages = screen.getAllByRole('alert').map((node) => node.textContent);
    expect(messages).toEqual(['اختر المركبة', 'أدخل اسم المؤجر', 'اختر تاريخ بداية الإيجار']);
    expect(screen.getByLabelText('الشركة أو المؤجر')).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).not.toHaveBeenCalled();
    expect(vehicleService.createRentalAssignment).not.toHaveBeenCalled();
  });

  it('clears a field message as soon as that field is edited', () => {
    render(<RentalAssignmentDialog open onClose={vi.fn()} onSaved={vi.fn()} vehicles={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل الإيجار' }));

    fireEvent.change(screen.getByLabelText('الشركة أو المؤجر'), { target: { value: 'شركة النقل السريع' } });

    const messages = screen.getAllByRole('alert').map((node) => node.textContent);
    expect(messages).toEqual(['اختر المركبة', 'اختر تاريخ بداية الإيجار']);
  });
});
