import { describe, expect, it } from 'vitest';
import { salaryQueryKeys } from './queryKeys';

describe('salaryQueryKeys', () => {
  it('changes the full-data identity when monthly active employees change', () => {
    const initialKey = salaryQueryKeys.fullData({
      uid: 'user-1', month: '2026-08', contextUpdatedAt: 10, previewUpdatedAt: 20,
      activeEmployeeIds: new Set(['employee-1']),
    });
    const recalculatedKey = salaryQueryKeys.fullData({
      uid: 'user-1', month: '2026-08', contextUpdatedAt: 10, previewUpdatedAt: 20,
      activeEmployeeIds: new Set(['employee-1', 'employee-2']),
    });

    expect(recalculatedKey).not.toEqual(initialKey);
  });

  it('keeps the full-data identity stable when only set insertion order changes', () => {
    const firstKey = salaryQueryKeys.fullData({
      uid: 'user-1', month: '2026-08', contextUpdatedAt: 10, previewUpdatedAt: 20,
      activeEmployeeIds: new Set(['employee-2', 'employee-1']),
    });
    const secondKey = salaryQueryKeys.fullData({
      uid: 'user-1', month: '2026-08', contextUpdatedAt: 10, previewUpdatedAt: 20,
      activeEmployeeIds: new Set(['employee-1', 'employee-2']),
    });

    expect(secondKey).toEqual(firstKey);
  });
});
