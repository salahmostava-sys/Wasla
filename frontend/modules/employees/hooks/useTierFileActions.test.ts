import { describe, expect, it } from 'vitest';
import type { AppRow, Employee, TierRow } from '@modules/employees/types/tier.types';
import { buildTierSpreadsheetRows } from './useTierFileActions';

const tier: TierRow = {
  id: 'tier-1',
  sim_number: '0500000000',
  employee_id: 'employee-1',
  package_type: '20GB',
  renewal_date: '2026-09-01',
  delivery_status: 'delivered',
  app_ids: ['app-2', 'app-1'],
  notes: 'شريحة احتياطية',
  created_at: '2026-08-01T00:00:00Z',
};

describe('buildTierSpreadsheetRows', () => {
  it('exports the current employee and platform labels in template column order', () => {
    const apps: AppRow[] = [
      { id: 'app-1', name: 'مرسول', brand_color: '#000', text_color: '#fff' },
      { id: 'app-2', name: 'جاهز', brand_color: '#000', text_color: '#fff' },
    ];
    const employeeMap: Record<string, Employee> = {
      'employee-1': { id: 'employee-1', name: 'أحمد علي', sponsorship_status: 'active' },
    };

    expect(buildTierSpreadsheetRows([tier], apps, employeeMap)).toEqual([[
      '0500000000',
      'أحمد علي',
      '20GB',
      'مسلّمة',
      'مرسول، جاهز',
      'شريحة احتياطية',
    ]]);
  });
});
