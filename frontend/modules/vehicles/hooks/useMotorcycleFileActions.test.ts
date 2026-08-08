import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MOTORCYCLE_IO_COLUMNS } from '@shared/constants/excelSchemas';
import type { Vehicle } from '@modules/vehicles/types';
import { buildMotorcycleIoRows, useMotorcycleFileActions } from './useMotorcycleFileActions';

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(),
  toast: vi.fn(),
  logError: vi.fn(),
  sheetToJson: vi.fn(),
}));

vi.mock('@services/vehicleService', () => ({ vehicleService: { upsert: mocks.upsert } }));
vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('@shared/lib/logger', () => ({ logError: mocks.logError }));
vi.mock('@shared/lib/xlsx', () => ({
  loadXlsx: async () => ({
    read: () => ({ SheetNames: ['vehicles'], Sheets: { vehicles: {} } }),
    utils: { sheet_to_json: mocks.sheetToJson },
  }),
}));

describe('buildMotorcycleIoRows', () => {
  it('matches the shared template order and localizes enum and boolean values', () => {
    const vehicle = {
      id: 'vehicle-1',
      plate_number: 'أ ب ج 1234',
      type: 'motorcycle',
      status: 'maintenance',
      has_fuel_chip: true,
      current_rider: 'أحمد علي',
    } as Vehicle;

    const [row] = buildMotorcycleIoRows([vehicle]);
    const byColumn = Object.fromEntries(MOTORCYCLE_IO_COLUMNS.map((column, index) => [column.key, row[index]]));

    expect(byColumn).toMatchObject({
      plate_number: 'أ ب ج 1234',
      current_rider: 'أحمد علي',
      type: 'دباب',
      status: 'صيانة',
      has_fuel_chip: 'نعم',
    });
  });
});

describe('useMotorcycleFileActions', () => {
  beforeEach(() => vi.clearAllMocks());

  it('keeps a successful import result when the following refresh fails', async () => {
    const headers = MOTORCYCLE_IO_COLUMNS.map(({ label }) => label);
    const row = MOTORCYCLE_IO_COLUMNS.map(({ key }) => key === 'plate_number' ? 'أ ب ج 1234' : '');
    mocks.sheetToJson.mockReturnValue([headers, row]);
    mocks.upsert.mockResolvedValue(undefined);
    const refetch = vi.fn().mockRejectedValue(new Error('refresh failed'));
    const { result } = renderHook(() => useMotorcycleFileActions({ rows: [], refetch }));
    const file = { arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(0)) } as unknown as File;

    await act(async () => result.current.importFile(file));

    expect(result.current.hint).toEqual(expect.objectContaining({ kind: 'ok' }));
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'تم استيراد 1 مركبة بنجاح' }));
    await waitFor(() => expect(mocks.logError).toHaveBeenCalledWith(
      '[Motorcycles] refresh after import failed',
      expect.any(Error),
    ));
  });
});
