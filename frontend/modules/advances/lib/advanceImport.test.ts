import { describe, expect, it } from 'vitest';
import { ADVANCE_IO_COLUMNS } from '@shared/constants/excelSchemas';
import { AdvanceImportError, prepareAdvanceImport } from './advanceImport';

describe('advance import header validation', () => {
  it('rejects a missing interior header before accepting a financial row', () => {
    const headers = ADVANCE_IO_COLUMNS.map(column => column.label);
    Reflect.deleteProperty(headers, 2);
    const employee = { id: 'fixture-rider', name: 'Fixture Rider', national_id: 'FIXTURE-001' };
    const row = [employee.name, employee.national_id, 100, 25, '2026-10-01', '2026-11'];

    expect(() => prepareAdvanceImport([headers, row], [employee]))
      .toThrow(new AdvanceImportError('advanceImportHeadersInvalid'));
  });
});
