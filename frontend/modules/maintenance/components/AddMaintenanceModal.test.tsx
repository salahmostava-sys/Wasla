import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AddMaintenanceModal } from './AddMaintenanceModal';
import { updateMaintenanceLog } from '@services/maintenanceService';
import type { MaintenanceLogWithDetails, SparePart } from '@services/maintenanceService';

vi.mock('@modules/maintenance/hooks/useMaintenanceData', () => ({
  useInvalidateMaintenanceQueries: () => vi.fn(),
}));

vi.mock('@services/maintenanceService', () => ({
  createMaintenanceLog: vi.fn(),
  updateMaintenanceLog: vi.fn(),
}));

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({
    toast: vi.fn(),
  }),
}));

const mockVehicles = [
  { id: 'v-1', plate_number: 'أ ب ج 111', brand: 'Toyota' },
];

const mockSpareParts: SparePart[] = [
  {
    id: 'p-1',
    name_ar: 'زيت موتور',
    stock_quantity: 10,
    min_stock_alert: 2,
    unit: 'حبة',
    unit_cost: 50,
  },
];

describe('AddMaintenanceModal', () => {
  it('names the date and cost fields and each newly added part control', () => {
    render(<AddMaintenanceModal open onOpenChange={vi.fn()} vehicles={mockVehicles} spareParts={mockSpareParts} />);
    expect(screen.getByLabelText(/التاريخ/)).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText(/التكلفة الكلية/)).toHaveAttribute('type', 'number');
    expect(screen.getByRole('combobox', { name: /المركبة/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'إضافة قطعة' }));
    expect(screen.getByRole('spinbutton', { name: 'كمية القطعة 1' })).toHaveValue(1);
    expect(screen.getByRole('spinbutton', { name: 'سعر القطعة 1' })).toBeInTheDocument();
  });
  it('renders modal header for adding new maintenance log', () => {
    render(
      <AddMaintenanceModal
        open={true}
        onOpenChange={vi.fn()}
        vehicles={mockVehicles}
        spareParts={mockSpareParts}
      />
    );

    expect(screen.getByText('تسجيل عملية صيانة')).toBeInTheDocument();
  });

  it.each([false, true])('sends parts only when changed (%s)', (changeQuantity) => {
    const editLog: MaintenanceLogWithDetails = {
      id: 'm-1',
      vehicle_id: 'v-1',
      maintenance_date: '2026-03-01',
      type: 'غيار زيت',
      total_cost: 150,
      status: 'completed',
      notes: 'ملاحظة',
      odometer_reading: 50000,
      vehicles: { plate_number: 'أ ب ج 111', type: 'car' },
      maintenance_parts: [{ id: 'line', part_id: 'p-1', quantity_used: 3, cost_at_time: 50, spare_parts: { name_ar: 'زيت موتور', unit: 'حبة' } }],
    };

    render(
      <AddMaintenanceModal
        open={true}
        onOpenChange={vi.fn()}
        vehicles={mockVehicles}
        spareParts={mockSpareParts}
        editLog={editLog}
      />
    );

    expect(screen.getByText('تعديل عملية صيانة')).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue('ملاحظة'), { target: { value: 'updated' } });
    if (changeQuantity) {
      fireEvent.change(screen.getByRole('spinbutton', { name: 'كمية القطعة 1' }), { target: { value: '2' } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الصيانة' }));
    expect(updateMaintenanceLog).toHaveBeenLastCalledWith('m-1', expect.objectContaining({ notes: 'updated' }),
      changeQuantity ? [expect.objectContaining({ quantity_used: 2 })] : undefined);
  });

  it('calls onOpenChange(false) when cancel button is clicked', () => {
    const onOpenChange = vi.fn();

    render(
      <AddMaintenanceModal
        open={true}
        onOpenChange={onOpenChange}
        vehicles={mockVehicles}
        spareParts={mockSpareParts}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /إلغاء/i }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
