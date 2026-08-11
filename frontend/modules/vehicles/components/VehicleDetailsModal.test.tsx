import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VehicleDetailsModal } from './VehicleDetailsModal';
import { vehicleService } from '@services/vehicleService';
import type { Vehicle } from '../types';

vi.mock('@services/vehicleService', () => ({
  vehicleService: {
    getDocuments: vi.fn(),
    uploadDocument: vi.fn(),
    deleteDocument: vi.fn(),
  },
}));

vi.mock('@services/storageService', () => ({
  storageService: {
    getPublicUrl: vi.fn().mockResolvedValue('https://example.com/doc.pdf'),
  },
}));

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({
    toast: vi.fn(),
  }),
}));

const mockVehicle: Vehicle = {
  id: 'v-100',
  plate_number: 'ط ك م 9999',
  type: 'car',
  status: 'active',
  brand: 'Toyota',
  model: 'Camry',
  year: 2024,
  has_fuel_chip: false,
  insurance_expiry: '2027-01-01',
  registration_expiry: null,
  authorization_expiry: null,
  chassis_number: 'CH999',
  serial_number: 'SN999',
  notes: 'سيارة إدارية',
  rental_start_date: '2026-02-01',
  rental_monthly_amount: 2500,
  rental_lessor_name: 'شركة تأجير السيارات',
};

describe('VehicleDetailsModal', () => {
  it('renders vehicle details header and basic info', async () => {
    vi.mocked(vehicleService.getDocuments).mockResolvedValueOnce([]);

    render(
      <VehicleDetailsModal
        vehicle={mockVehicle}
        canEdit={true}
        canDelete={true}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText(/بيانات ومستندات المركبة/i)).toBeInTheDocument();
    expect(screen.getByText(/Toyota \/ Camry/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(vehicleService.getDocuments).toHaveBeenCalledWith('v-100');
    });
  });

  it('renders documents when returned from service', async () => {
    vi.mocked(vehicleService.getDocuments).mockResolvedValueOnce([
      {
        id: 'doc-1',
        vehicle_id: 'v-100',
        doc_type: 'license',
        title: null,
        file_path: 'path/doc1.pdf',
        file_name: 'doc1.pdf',
        notes: null,
        created_by: 'user-1',
        created_at: '2026-02-01T00:00:00.000Z',
      },
    ]);

    render(
      <VehicleDetailsModal
        vehicle={mockVehicle}
        canEdit={true}
        canDelete={true}
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('doc1.pdf')).toBeInTheDocument();
    });
  });

  it('calls onClose when close button is clicked', async () => {
    vi.mocked(vehicleService.getDocuments).mockResolvedValueOnce([]);

    const onClose = vi.fn();

    render(
      <VehicleDetailsModal
        vehicle={mockVehicle}
        canEdit={true}
        canDelete={true}
        onClose={onClose}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /إغلاق/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
