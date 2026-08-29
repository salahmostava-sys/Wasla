import { useCallback, useMemo } from 'react';
import { usePersistentState } from '@shared/hooks/usePersistentState';
import type { SalaryTableColumnDefinition } from '../lib/salaryTableColumns';

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string');

export const salaryColumnVisibilityStorageKey = (userId?: string | null) =>
  `payroll:column-visibility:${userId || 'anonymous'}`;

export function useSalaryColumnVisibility(
  userId: string | null | undefined,
  columns: SalaryTableColumnDefinition[],
) {
  const [hiddenColumnIds, setHiddenColumnIds] = usePersistentState<string[]>(
    salaryColumnVisibilityStorageKey(userId),
    [],
    isStringArray,
  );
  const mandatoryColumnIds = useMemo(
    () => new Set(columns.filter((column) => column.mandatory).map((column) => column.id)),
    [columns],
  );
  const hiddenSet = useMemo(() => new Set(hiddenColumnIds), [hiddenColumnIds]);
  const visibleColumnIds = useMemo(
    () => new Set(columns
      .filter((column) => column.mandatory || !hiddenSet.has(column.id))
      .map((column) => column.id)),
    [columns, hiddenSet],
  );

  const setColumnVisible = useCallback((columnId: string, visible: boolean) => {
    if (!visible && mandatoryColumnIds.has(columnId)) return;
    setHiddenColumnIds((current) => {
      const next = new Set(current);
      if (visible) next.delete(columnId);
      else next.add(columnId);
      return [...next];
    });
  }, [mandatoryColumnIds, setHiddenColumnIds]);

  const showAll = useCallback(() => setHiddenColumnIds([]), [setHiddenColumnIds]);
  const reset = useCallback(() => setHiddenColumnIds([]), [setHiddenColumnIds]);

  return { visibleColumnIds, setColumnVisible, showAll, reset };
}
