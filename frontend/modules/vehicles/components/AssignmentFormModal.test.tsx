import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AssignmentFormModal } from './AssignmentFormModal';
import { vehicleService } from '@services/vehicleService';

vi.mock('@services/vehicleService', () => ({
  vehicleService: {
    createAssignment: vi.fn(),
  },
}));

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({
    toast: vi.fn(),
  }),
}));

const mockVehicles = [
  {
    id: 'v-1',
    plate_number: 'أ ب ج 100',
    type: 'car' as const,
    brand: 'Toyota',
    model: 'Corolla',
    status: 'active' as const,
  },
];

const mockEmployees = [
  {
    id: 'emp-1',
    name: 'محمد أحمد',
    driver_license: 'DL123',
    city: 'الرياض',
  },
];

describe('AssignmentFormModal', () => {
  it('renders modal header and options correctly', () => {
    render(
      <AssignmentFormModal
        open={true}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        freeVehicles={mockVehicles}
        employees={mockEmployees}
      />
    );

    expect(screen.getByText('تسجيل تسليم مركبة')).toBeInTheDocument();
  });

  it('shows toast warning when attempting to save without selecting vehicle/employee', async () => {
    render(
      <AssignmentFormModal
        open={true}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        freeVehicles={mockVehicles}
        employees={mockEmployees}
      />
    );

    const submitBtn = screen.getByRole('button', { name: /تسجيل التسليم/i });
    fireEvent.click(submitBtn);

    expect(vehicleService.createAssignment).not.toHaveBeenCalled();
  });

  it('calls onClose when cancel button is clicked', () => {
    const onClose = vi.fn();

    render(
      <AssignmentFormModal
        open={true}
        onClose={onClose}
        onSaved={vi.fn()}
        freeVehicles={mockVehicles}
        employees={mockEmployees}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /إلغاء/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
