import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VehicleReportRow } from '@services/vehicleReportService';
import { useMotorcycleInventoryController } from './useMotorcycleInventoryController';

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  deleteVehicle: vi.fn(),
  toast: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('@services/vehicleService', () => ({
  vehicleService: {
    update: mocks.update,
    delete: mocks.deleteVehicle,
  },
}));
vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('@shared/lib/logger', () => ({ logError: mocks.logError }));

const vehicle = {
  id: 'vehicle-1',
  plate_number: 'أ ب ج 1234',
  type: 'motorcycle',
  status: 'active',
  has_fuel_chip: false,
} as VehicleReportRow;
const vehicleRows = [vehicle];

describe('useMotorcycleInventoryController', () => {
  beforeEach(() => vi.clearAllMocks());

  it('keeps the successful optimistic update when the following refresh fails', async () => {
    mocks.update.mockResolvedValue(undefined);
    const refetch = vi.fn().mockRejectedValue(new Error('refresh failed'));
    const { result } = renderHook(() => useMotorcycleInventoryController({
      vehicles: vehicleRows,
      canEdit: true,
      refetch,
      prefetchForm: vi.fn(),
    }));

    await act(async () => result.current.updateVehicle(
      vehicle,
      { status: 'maintenance' },
      'تم تغيير الحالة',
    ));

    expect(result.current.rows[0].status).toBe('maintenance');
    expect(mocks.toast).toHaveBeenCalledWith({ title: 'تم التحديث', description: 'تم تغيير الحالة' });
    await waitFor(() => expect(mocks.logError).toHaveBeenCalledWith(
      '[Motorcycles] refresh after mutation failed',
      expect.any(Error),
    ));
  });

  it('rolls the optimistic row back when the update itself fails', async () => {
    mocks.update.mockRejectedValue(new Error('update failed'));
    const { result } = renderHook(() => useMotorcycleInventoryController({
      vehicles: vehicleRows,
      canEdit: true,
      refetch: vi.fn(),
      prefetchForm: vi.fn(),
    }));

    await act(async () => result.current.updateVehicle(
      vehicle,
      { has_fuel_chip: true },
      'تم تحديث الشريحة',
    ));

    expect(result.current.rows[0].has_fuel_chip).toBe(false);
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'تعذر تحديث المركبة',
      variant: 'destructive',
    }));
  });

  it('closes the delete confirmation after a failed deletion', async () => {
    mocks.deleteVehicle.mockRejectedValue(new Error('delete failed'));
    const { result } = renderHook(() => useMotorcycleInventoryController({
      vehicles: vehicleRows,
      canEdit: true,
      refetch: vi.fn(),
      prefetchForm: vi.fn(),
    }));

    act(() => result.current.setDeleteVehicle(vehicle));
    await act(async () => result.current.confirmDeleteVehicle());

    expect(result.current.deleteVehicle).toBeNull();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'خطأ في الحذف' }));
  });
});
