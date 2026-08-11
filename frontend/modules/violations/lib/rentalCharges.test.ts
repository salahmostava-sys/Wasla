import { describe, expect, it } from 'vitest';
import {
  buildRentalChargeExportRows,
  groupChargesByLessor,
  rentalChargeTotals,
  toRentalChargeStatus,
  type RentalViolationCharge,
} from './rentalCharges';

const charge = (overrides: Partial<RentalViolationCharge> = {}): RentalViolationCharge => ({
  id: 'charge-1',
  violation_number: 'V-101',
  incident_date: '2026-08-04',
  violation_time: '17:44',
  violation_city: 'جدة',
  amount: 113,
  violation_description: 'تجاوز السرعة',
  violation_plate_number: '9771 ب أ',
  violation_vehicle_brand: 'هوندا',
  note: null,
  lessor_name: 'شركة الرياض للتأجير',
  status: 'due',
  settled_at: null,
  ...overrides,
});

describe('toRentalChargeStatus', () => {
  it('treats anything unrecognised as still owed, never as collected', () => {
    expect(toRentalChargeStatus('settled')).toBe('settled');
    expect(toRentalChargeStatus('invoiced')).toBe('invoiced');
    expect(toRentalChargeStatus('')).toBe('due');
    expect(toRentalChargeStatus('something_new')).toBe('due');
  });
});

describe('groupChargesByLessor', () => {
  it('sorts the company owing the most outstanding first', () => {
    const groups = groupChargesByLessor([
      charge({ id: 'a', lessor_name: 'مؤسسة جدة', amount: 200 }),
      charge({ id: 'b', lessor_name: 'شركة الرياض', amount: 500 }),
      charge({ id: 'c', lessor_name: 'شركة الرياض', amount: 300 }),
    ]);

    expect(groups.map((group) => group.lessorName)).toEqual(['شركة الرياض', 'مؤسسة جدة']);
    expect(groups[0].total).toBe(800);
    expect(groups[0].charges).toHaveLength(2);
  });

  it('excludes collected charges from the outstanding balance but keeps them in the total', () => {
    const [group] = groupChargesByLessor([
      charge({ id: 'a', amount: 400, status: 'settled' }),
      charge({ id: 'b', amount: 100, status: 'invoiced' }),
    ]);

    expect(group.total).toBe(500);
    expect(group.outstanding).toBe(100);
    expect(group.settledCount).toBe(1);
    expect(group.dueCount).toBe(1);
  });

  it('groups charges with no lessor recorded under one visible bucket', () => {
    const groups = groupChargesByLessor([
      charge({ id: 'a', lessor_name: '   ' }),
      charge({ id: 'b', lessor_name: '' }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].lessorName).toBe('غير محددة');
  });

  it('handles amounts arriving as strings from the database', () => {
    const [group] = groupChargesByLessor([charge({ amount: '113.50' })]);
    expect(group.total).toBe(113.5);
  });
});

describe('rentalChargeTotals', () => {
  it('counts distinct lessors and separates outstanding from the total', () => {
    expect(rentalChargeTotals([
      charge({ id: 'a', amount: 100 }),
      charge({ id: 'b', amount: 200, status: 'settled' }),
      charge({ id: 'c', amount: 300, lessor_name: 'مؤسسة جدة' }),
    ])).toEqual({
      count: 3,
      total: 600,
      outstanding: 400,
      outstandingCount: 2,
      lessorCount: 2,
    });
  });

  it('reports zeroes rather than NaN for an empty list', () => {
    expect(rentalChargeTotals([])).toEqual({
      count: 0, total: 0, outstanding: 0, outstandingCount: 0, lessorCount: 0,
    });
  });
});

describe('buildRentalChargeExportRows', () => {
  it('exports the Arabic status rather than the stored value', () => {
    const [row] = buildRentalChargeExportRows([charge({ status: 'settled' })]);
    expect(row['الحالة']).toBe('محصّلة');
    expect(row['الشركة المأجرة']).toBe('شركة الرياض للتأجير');
    expect(row['المبلغ']).toBe(113);
  });
});
