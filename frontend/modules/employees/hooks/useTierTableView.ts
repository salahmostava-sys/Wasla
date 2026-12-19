import { useMemo, useState } from 'react';
import { usePersistentState } from '@shared/hooks/usePersistentState';
import {
  compareTierRowsForSort,
  tierRowsMatchFilters,
} from '@modules/employees/lib/tierImport';
import type {
  Employee,
  SortDir,
  TierRow,
  TierSortField,
} from '@modules/employees/types/tier.types';
import {
  STATUS_DELIVERED,
  STATUS_NOT_DELIVERED,
} from '@modules/employees/types/tier.types';

const TIER_SEARCH_STORAGE_KEY = 'table:employee-tiers:search:v1';
const TIER_STATUS_STORAGE_KEY = 'table:employee-tiers:status:v1';

function isTierStatusFilter(value: unknown): value is string {
  return value === 'all'
    || value === STATUS_DELIVERED
    || value === STATUS_NOT_DELIVERED
    || value === 'absconded';
}

export function nextTierSortState(
  currentField: string | null,
  currentDirection: SortDir,
  selectedField: string,
) {
  if (currentField !== selectedField) return { field: selectedField, direction: 'asc' as const };
  if (currentDirection === 'asc') return { field: selectedField, direction: 'desc' as const };
  return { field: null, direction: null };
}

export function useTierTableView(tiers: TierRow[], employees: Employee[]) {
  const [search, setSearch] = usePersistentState(
    TIER_SEARCH_STORAGE_KEY,
    '',
    (value): value is string => typeof value === 'string',
  );
  const [statusFilter, setStatusFilter] = usePersistentState(
    TIER_STATUS_STORAGE_KEY,
    'all',
    isTierStatusFilter,
  );
  const [sortField, setSortField] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);
  const employeeMap = useMemo(
    () => Object.fromEntries(employees.map((employee) => [employee.id, employee])),
    [employees],
  );
  const rows = useMemo(() => {
    const matchingRows = tiers.filter((tier) => (
      tierRowsMatchFilters(tier, search, statusFilter, employeeMap)
    ));
    if (!sortField || !sortDir) return matchingRows;
    return [...matchingRows].sort((first, second) => (
      compareTierRowsForSort(
        first,
        second,
        sortField as TierSortField,
        sortDir,
        employeeMap,
      )
    ));
  }, [employeeMap, search, sortDir, sortField, statusFilter, tiers]);

  const handleSort = (field: string) => {
    const next = nextTierSortState(sortField, sortDir, field);
    setSortField(next.field);
    setSortDir(next.direction);
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
  };

  return {
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    sortField,
    sortDir,
    handleSort,
    employeeMap,
    rows,
    hasActiveFilters: Boolean(search.trim() || statusFilter !== 'all'),
    resetFilters,
  };
}
