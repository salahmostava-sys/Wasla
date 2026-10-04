import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AddMaintenanceModal } from './AddMaintenanceModal';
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

  it('renders modal header when editing an existing log', () => {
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
      maintenance_parts: [],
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
