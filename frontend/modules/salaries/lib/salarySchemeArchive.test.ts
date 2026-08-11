import { describe, expect, it } from 'vitest';
import { partitionSalarySchemes } from './salarySchemeArchive';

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
