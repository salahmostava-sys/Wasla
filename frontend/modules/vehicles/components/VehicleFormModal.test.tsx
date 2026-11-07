import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VehicleFormModal } from './VehicleFormModal';
import { vehicleService } from '@services/vehicleService';
import type { Vehicle } from '../types';
import i18n from '@app/i18n';

vi.mock('@services/vehicleService', () => ({
  vehicleService: {
    create: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({
    toast: vi.fn(),
  }),
}));

const mockVehicle: Vehicle = {
  id: 'veh-1',
  plate_number: 'أ ب ج 1234',
  type: 'motorcycle',
  status: 'active',
  brand: 'Yamaha',
  model: '2023',
  year: 2023,
  has_fuel_chip: true,
  insurance_expiry: '2026-12-31',
  registration_expiry: '2026-12-31',
  authorization_expiry: null,
  chassis_number: 'CH123',
  serial_number: 'SN123',
  notes: 'ملاحظات',
  rental_start_date: '2026-01-01',
  rental_monthly_amount: 1200,
  rental_lessor_name: 'شركة الإيجار',
};

const mockVehicleServiceReturn = {
  ...mockVehicle,
  plate_number_en: null,
  chassis_number: 'CH123',
  serial_number: 'SN123',
  current_rider: null,
  rental_start_date: '2026-01-01',
  rental_monthly_amount: 1200,
  rental_lessor_name: 'شركة الإيجار',
  created_at: '2026-01-01',
  updated_at: '2026-01-01',
};

describe('VehicleFormModal', () => {
  it('validates rental details in English and saves the original status, amount and user text', async () => {
    await i18n.changeLanguage('en');
    try {
      const onSaved = vi.fn();
      vi.mocked(vehicleService.update).mockResolvedValueOnce(mockVehicleServiceReturn);
      render(<VehicleFormModal open onClose={vi.fn()} onSaved={onSaved}
        editVehicle={{ ...mockVehicle, status: 'rental', rental_lessor_name: '' }} />);
      expect(screen.getByRole('dialog')).toHaveAttribute('dir', 'ltr');
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
      expect(await screen.findByText('Enter the lessor’s name or company')).toBeVisible();
      expect(onSaved).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText('Lessor’s name or company *'), { target: { value: 'شركة الإيجار' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
      await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
      expect(vehicleService.update).toHaveBeenLastCalledWith('veh-1', expect.objectContaining({
        status: 'rental', rental_monthly_amount: 1200, rental_start_date: '2026-01-01',
        rental_lessor_name: 'شركة الإيجار', plate_number: 'أ ب ج 1234', notes: 'ملاحظات',
      }));
    } finally {
      await i18n.changeLanguage('ar');
    }
  });
  it('announces and focuses the invalid plate field', async () => {
    await i18n.changeLanguage('en');
    render(<VehicleFormModal open onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add vehicle' }));
    const plate = document.getElementById('vehicle-plate-ar');
    await waitFor(() => expect(plate).toHaveAttribute('aria-invalid', 'true'));
    expect(plate).toHaveAttribute('aria-describedby', 'vehicle-plate-ar-error');
    await waitFor(() => expect(plate).toHaveFocus());
    await i18n.changeLanguage('ar');
  });

  it('asks before dismissing a modified vehicle', async () => {
    await i18n.changeLanguage('en');
    const onClose = vi.fn();
    render(<VehicleFormModal open onClose={onClose} onSaved={vi.fn()} />);
    fireEvent.change(document.getElementById('vehicle-plate-ar')!, { target: { value: 'ABC 123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'You have unsaved changes' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(onClose).toHaveBeenCalledOnce();
    await i18n.changeLanguage('ar');
  });

  it('renders modal title correctly for new vehicle creation', () => {
    render(
      <VehicleFormModal
        open={true}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    );

    expect(screen.getByText('إضافة مركبة جديدة')).toBeInTheDocument();
  });

  it('renders modal title and populates fields when editing a vehicle', () => {
    render(
      <VehicleFormModal
        open={true}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        editVehicle={mockVehicle}
      />
    );

    expect(screen.getByText('تعديل بيانات المركبة')).toBeInTheDocument();
    expect(screen.getByDisplayValue('أ ب ج 1234')).toBeInTheDocument();
  });

  it('calls vehicleService.create on valid form submit for new vehicle', async () => {
    vi.mocked(vehicleService.create).mockResolvedValueOnce(mockVehicleServiceReturn);

    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(
      <VehicleFormModal
        open={true}
        onClose={onClose}
        onSaved={onSaved}
      />
    );

    const plateInput = screen.getByPlaceholderText('مثال: أ ب ج 1234');
    fireEvent.change(plateInput, {
      target: { value: 'س ص ع 5678' },
    });

    const submitBtn = screen.getByRole('button', { name: /حفظ البيانات|إضافة المركبة/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(vehicleService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          plate_number: 'س ص ع 5678',
        })
      );
      expect(onSaved).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('calls vehicleService.update on submit when editing', async () => {
    vi.mocked(vehicleService.update).mockResolvedValueOnce(mockVehicleServiceReturn);

    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(
      <VehicleFormModal
        open={true}
        onClose={onClose}
        onSaved={onSaved}
        editVehicle={mockVehicle}
      />
    );

    const submitBtn = screen.getByRole('button', { name: /حفظ البيانات|حفظ التعديلات/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(vehicleService.update).toHaveBeenCalledWith(
        'veh-1',
        expect.objectContaining({
          plate_number: 'أ ب ج 1234',
        })
      );
      expect(onSaved).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('calls onClose when cancel button is clicked', () => {
    const onClose = vi.fn();

    render(
      <VehicleFormModal
        open={true}
        onClose={onClose}
        onSaved={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /إلغاء/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
