import { describe, expect, it } from 'vitest';
import type { VehicleReportRow } from '@services/vehicleReportService';
import { EMPTY_VEHICLE_COLUMN_FILTERS } from '@modules/vehicles/lib/vehicleFilters';
import { filterMotorcycleRows, summarizeMotorcycleRows } from './useMotorcycleTableView';

function vehicle(id: string, overrides: Partial<VehicleReportRow> = {}): VehicleReportRow {
  return {
    id,
    plate_number: id,
    type: 'motorcycle',
    status: 'active',
    has_fuel_chip: false,
    ...overrides,
  } as VehicleReportRow;
}

describe('motorcycle table view model', () => {
  it('combines the global, status, type, and column filters', () => {
    const rows = [
      vehicle('ABC-1', { brand: 'Honda', status: 'active', has_fuel_chip: true }),
      vehicle('XYZ-2', { brand: 'Yamaha', status: 'maintenance' }),
      vehicle('ABC-3', { brand: 'Honda', type: 'car', status: 'active', has_fuel_chip: true }),
    ];

    expect(filterMotorcycleRows(rows, {
      search: 'honda',
      status: 'active',
      type: 'motorcycle',
      columns: { ...EMPTY_VEHICLE_COLUMN_FILTERS, chip: 'present' },
    }).map(({ id }) => id)).toEqual(['ABC-1']);
  });

  it('summarizes every operational status without filtering the inventory total', () => {
    const summary = summarizeMotorcycleRows([
      vehicle('one'),
      vehicle('two', { status: 'maintenance' }),
      vehicle('three', { status: 'breakdown' }),
      vehicle('four', { status: 'rental' }),
      vehicle('five', { status: 'inactive' }),
      vehicle('six', { status: 'ended' }),
    ]);

    expect(summary).toEqual({
      total: 6,
      active: 1,
      maintenance: 1,
      breakdown: 1,
      rental: 1,
      inactive: 1,
      ended: 1,
    });
  });
});
