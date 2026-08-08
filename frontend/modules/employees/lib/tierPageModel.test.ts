import { describe, expect, it } from 'vitest';
import type { AppRow, Employee, TierRow } from '@modules/employees/types/tier.types';
import { buildTierPageData } from './tierPageModel';

const app: AppRow = { id: 'app-1', name: 'وصلني', brand_color: '#000', text_color: '#fff' };
const tier: TierRow = {
  id: 'tier-1',
  sim_number: '0500000000',
  employee_id: 'active',
  package_type: '10GB',
  renewal_date: '2026-08-01',
  delivery_status: 'delivered',
  app_ids: ['app-1'],
  notes: null,
  created_at: '2026-08-01T00:00:00Z',
};

describe('buildTierPageData', () => {
  it('keeps excluded employees for monitoring while removing them from assignment choices', () => {
    const employees: Employee[] = [
      { id: 'active', name: 'نشط', status: 'active', sponsorship_status: 'sponsored' },
      { id: 'absconded', name: 'هروب', status: 'active', sponsorship_status: 'absconded' },
    ];

    const data = buildTierPageData([tier], employees, [app]);

    expect(data.monitoredEmployees).toHaveLength(2);
    expect(data.employees.map((employee) => employee.id)).toEqual(['active']);
  });

  it('normalizes legacy serialized app ids and rejects malformed values', () => {
    const serialized = { ...tier, id: 'serialized', app_ids: '["app-1"]' as unknown as string[] };
    const malformed = { ...tier, id: 'malformed', app_ids: '{bad' as unknown as string[] };

    const data = buildTierPageData([serialized, malformed], [], []);

    expect(data.tiers[0].app_ids).toEqual(['app-1']);
    expect(data.tiers[1].app_ids).toEqual([]);
  });
});
