import { describe, expect, it } from 'vitest';
import {
  collectMotorcycleImportPayloads,
  mapRowToVehiclePayload,
  validateMotorcycleRow,
} from '@modules/vehicles/lib/import';

describe('validateMotorcycleRow', () => {
  it('accepts a row with a plate and returns the trimmed value', () => {
    expect(validateMotorcycleRow({ plate_number: '  أ ب ج 1234  ' })).toEqual({
      isValid: true,
      plate: 'أ ب ج 1234',
    });
  });

  it('accepts the Arabic header key as the plate source', () => {
    expect(validateMotorcycleRow({ 'رقم اللوحة': 'ABC-1' }).plate).toBe('ABC-1');
  });

  it.each([{}, { plate_number: '' }, { plate_number: '   ' }, { plate_number: null }])(
    'rejects %j',
    (row) => {
      expect(validateMotorcycleRow(row)).toEqual({ isValid: false, plate: null });
    },
  );
});

describe('mapRowToVehiclePayload', () => {
  it('maps a fully populated row', () => {
    const payload = mapRowToVehiclePayload(
      {
        type: 'سيارة',
        brand: 'Toyota',
        model: 'Hilux',
        year: '2021',
        status: 'صيانة',
        has_fuel_chip: 'نعم',
        plate_number_en: ' ABC 123 ',
        chassis_number: '  CH-1  ',
        notes: 'ملاحظة',
      },
      'أ ب ج 1234',
    );

    expect(payload).toMatchObject({
      plate_number: 'أ ب ج 1234',
      plate_number_en: 'ABC 123',
      type: 'car',
      brand: 'Toyota',
      model: 'Hilux',
      year: 2021,
      status: 'maintenance',
      has_fuel_chip: true,
      chassis_number: 'CH-1',
      notes: 'ملاحظة',
    });
  });

  it('applies documented fallbacks for a bare row', () => {
    const payload = mapRowToVehiclePayload({}, 'أ ب ج 1234');
    expect(payload).toMatchObject({
      plate_number: 'أ ب ج 1234',
      type: 'motorcycle',
      status: 'active',
      has_fuel_chip: false,
      year: null,
      brand: null,
      notes: null,
    });
  });

  it('nulls a non-numeric year rather than emitting NaN', () => {
    expect(mapRowToVehiclePayload({ year: 'غير معروف' }, 'P').year).toBeNull();
    expect(mapRowToVehiclePayload({ year: '' }, 'P').year).toBeNull();
  });

  it('parses a year given as a number', () => {
    expect(mapRowToVehiclePayload({ year: 2019 }, 'P').year).toBe(2019);
  });

  it('trims identifier fields but preserves free-text spacing', () => {
    const payload = mapRowToVehiclePayload(
      { serial_number: '  S-9  ', notes: ' leading space kept' },
      'P',
    );
    expect(payload.serial_number).toBe('S-9');
    expect(payload.notes).toBe(' leading space kept');
  });
});

describe('collectMotorcycleImportPayloads', () => {
  it('maps valid rows and counts the ones without a plate', () => {
    const { payloads, skippedRows } = collectMotorcycleImportPayloads([
      { plate_number: 'A-1' },
      { plate_number: '' },
      { plate_number: 'B-2' },
      {},
    ]);

    expect(payloads.map((p) => p.plate_number)).toEqual(['A-1', 'B-2']);
    expect(skippedRows).toBe(2);
  });

  it('returns empty results for an empty sheet', () => {
    expect(collectMotorcycleImportPayloads([])).toEqual({ payloads: [], skippedRows: 0 });
  });

  it('skips every row when none carries a plate', () => {
    const result = collectMotorcycleImportPayloads([{ brand: 'Honda' }, { brand: 'Yamaha' }]);
    expect(result.payloads).toHaveLength(0);
    expect(result.skippedRows).toBe(2);
  });
});
