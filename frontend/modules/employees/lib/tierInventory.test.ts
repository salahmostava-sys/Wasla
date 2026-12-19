import { describe, expect, it } from 'vitest';
import {
  countUnassignedOrUnusedTierNumbers,
  findAbscondedDeliveredTierIds,
  findNextRenewalSummary,
} from './tierInventory';

describe('countUnassignedOrUnusedTierNumbers', () => {
  it('counts real SIM numbers that have no rider or are not delivered', () => {
    expect(countUnassignedOrUnusedTierNumbers([
      { sim_number: '0500000001', employee_id: 'employee-1', delivery_status: 'delivered' },
      { sim_number: '0500000002', employee_id: '', delivery_status: 'delivered' },
      { sim_number: '0500000003', employee_id: 'employee-2', delivery_status: 'not_delivered' },
      { sim_number: '   ', employee_id: '', delivery_status: 'not_delivered' },
    ])).toBe(2);
  });
});

describe('findAbscondedDeliveredTierIds', () => {
  it('returns only delivered SIM ids assigned to absconded riders', () => {
    const ids = findAbscondedDeliveredTierIds(
      [
        { id: 't-1', employee_id: 'emp-abs', delivery_status: 'delivered' },
        { id: 't-2', employee_id: 'emp-abs', delivery_status: 'not_delivered' },
        { id: 't-3', employee_id: 'emp-active', delivery_status: 'delivered' },
        { id: 't-4', employee_id: '', delivery_status: 'delivered' },
      ],
      [
        { id: 'emp-abs', sponsorship_status: 'absconded' },
        { id: 'emp-active', sponsorship_status: 'active' },
      ],
    );

    expect([...ids]).toEqual(['t-1']);
  });
});

describe('findNextRenewalSummary', () => {
  it('picks the earliest upcoming renewal date on or after today and counts lines sharing it', () => {
    expect(findNextRenewalSummary(
      [
        { renewal_date: '2026-08-01' },
        { renewal_date: '2027-03-07' },
        { renewal_date: '2027-03-07' },
        { renewal_date: '2027-05-01' },
        { renewal_date: '' },
      ],
      '2026-08-08',
    )).toEqual({ date: '2027-03-07', count: 2 });
  });

  it('falls back to the most recent past renewal date when no upcoming renewal exists', () => {
    expect(findNextRenewalSummary(
      [
        { renewal_date: '2025-11-10' },
        { renewal_date: '2026-01-15' },
        { renewal_date: '2026-01-15' },
      ],
      '2026-08-08',
    )).toEqual({ date: '2026-01-15', count: 2 });
  });

  it('returns null when no valid ISO renewal dates exist', () => {
    expect(findNextRenewalSummary([{ renewal_date: '' }, { renewal_date: 'invalid' }], '2026-08-08')).toBeNull();
  });
});
