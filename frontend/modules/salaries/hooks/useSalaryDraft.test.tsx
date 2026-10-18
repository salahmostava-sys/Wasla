import { afterEach, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSalaryDraft } from './useSalaryDraft';
import type { SalaryRow } from '../types/salary.types';

afterEach(() => { sessionStorage.clear(); });

it('does not mirror previous month rows under a newly selected month', () => {
  const rows = [{ id: 'employee-1', isDirty: true }] as SalaryRow[];
  const { rerender } = renderHook((props) => useSalaryDraft(props), {
    initialProps: { rows, loadingData: false, selectedMonth: '2026-07', rowsMonth: '2026-07', salariesDraftKey: 'draft:2026-07', userId: 'user-1' },
  });
  rerender({ rows, loadingData: false, selectedMonth: '2026-08', rowsMonth: '2026-07', salariesDraftKey: 'draft:2026-08', userId: 'user-1' });
  expect(sessionStorage.getItem('draft:2026-08')).toBeNull();
});
