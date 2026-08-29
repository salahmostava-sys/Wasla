import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildSalaryTableColumns, SALARY_COLUMN_IDS } from '../lib/salaryTableColumns';
import {
  salaryColumnVisibilityStorageKey,
  useSalaryColumnVisibility,
} from './useSalaryColumnVisibility';

const columns = buildSalaryTableColumns(['Jahez'], {});

describe('useSalaryColumnVisibility', () => {
  beforeEach(() => localStorage.clear());

  it('hides and shows a fixed or dynamic column without allowing the employee name to hide', () => {
    const { result } = renderHook(() => useSalaryColumnVisibility('user-1', columns));

    act(() => result.current.setColumnVisible(SALARY_COLUMN_IDS.jobTitle, false));
    act(() => result.current.setColumnVisible('platform:Jahez', false));
    act(() => result.current.setColumnVisible(SALARY_COLUMN_IDS.employeeName, false));

    expect(result.current.visibleColumnIds.has(SALARY_COLUMN_IDS.jobTitle)).toBe(false);
    expect(result.current.visibleColumnIds.has('platform:Jahez')).toBe(false);
    expect(result.current.visibleColumnIds.has(SALARY_COLUMN_IDS.employeeName)).toBe(true);

    act(() => result.current.setColumnVisible(SALARY_COLUMN_IDS.jobTitle, true));
    expect(result.current.visibleColumnIds.has(SALARY_COLUMN_IDS.jobTitle)).toBe(true);
  });

  it('reloads a saved user-scoped preference and can reset or show all columns', async () => {
    localStorage.setItem(
      salaryColumnVisibilityStorageKey('user-1'),
      JSON.stringify([SALARY_COLUMN_IDS.jobTitle, 'platform:Jahez']),
    );

    const { result } = renderHook(() => useSalaryColumnVisibility('user-1', columns));
    expect(result.current.visibleColumnIds.has(SALARY_COLUMN_IDS.jobTitle)).toBe(false);
    expect(result.current.visibleColumnIds.has('platform:Jahez')).toBe(false);

    act(() => result.current.showAll());
    expect(result.current.visibleColumnIds).toHaveLength(columns.length);

    act(() => result.current.setColumnVisible(SALARY_COLUMN_IDS.jobTitle, false));
    act(() => result.current.reset());
    expect(result.current.visibleColumnIds).toHaveLength(columns.length);

    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem(salaryColumnVisibilityStorageKey('user-1')) ?? 'null')).toEqual([]);
    });
  });
});
