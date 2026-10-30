import { describe, expect, it } from 'vitest';
import { partitionSalarySchemes, salarySchemeUsage } from './salarySchemeArchive';

describe('partitionSalarySchemes', () => {
  it('separates archived schemes from the active workspace', () => {
    const schemes = [
      { id: 'active-1', status: 'active' },
      { id: 'archived-1', status: 'archived' },
      { id: 'active-2', status: 'active' },
    ];

    expect(partitionSalarySchemes(schemes)).toEqual({
      active: [schemes[0], schemes[2]],
      archived: [schemes[1]],
    });
  });
});

describe('salarySchemeUsage', () => {
  const apps = [
    { name: 'Keeta', scheme_id: 's1' },
    { name: 'Hunger', scheme_id: 's1' },
    { name: 'Jahez', scheme_id: 's2' },
  ];

  it('reports the platforms linked to the scheme and its pinned months in order', () => {
    expect(salarySchemeUsage('s1', apps, [{ month_year: '2026-09' }, { month_year: '2026-08' }])).toEqual({
      appNames: ['Keeta', 'Hunger'],
      months: ['2026-08', '2026-09'],
      inUse: true,
    });
  });

  it('treats a scheme with only pinned months as in use', () => {
    expect(salarySchemeUsage('s3', apps, [{ month_year: '2026-06' }]).inUse).toBe(true);
  });

  it('lets an unlinked, unpinned scheme be archived', () => {
    expect(salarySchemeUsage('s3', apps, undefined)).toEqual({ appNames: [], months: [], inUse: false });
  });
});
