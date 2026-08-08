import { describe, expect, it } from 'vitest';
import { nextTierSortState } from './useTierTableView';

describe('nextTierSortState', () => {
  it('cycles a selected column from ascending to descending to inactive', () => {
    expect(nextTierSortState(null, null, 'sim_number')).toEqual({
      field: 'sim_number',
      direction: 'asc',
    });
    expect(nextTierSortState('sim_number', 'asc', 'sim_number')).toEqual({
      field: 'sim_number',
      direction: 'desc',
    });
    expect(nextTierSortState('sim_number', 'desc', 'sim_number')).toEqual({
      field: null,
      direction: null,
    });
  });

  it('starts ascending when a different column is selected', () => {
    expect(nextTierSortState('sim_number', 'desc', 'employee_name')).toEqual({
      field: 'employee_name',
      direction: 'asc',
    });
  });
});
