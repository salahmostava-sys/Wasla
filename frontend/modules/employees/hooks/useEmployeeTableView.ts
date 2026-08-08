import { useEffect, useMemo, useState } from 'react';
import { isStringRecord, usePersistentState } from '@shared/hooks/usePersistentState';
import { applyEmployeeFilters, getEmployeeCities, sortEmployees } from '@modules/employees/lib/employeeUtils';
import {
  ALL_COLUMNS,
  DEFAULT_HIDDEN_COLS,
  type ColKey,
  type Employee,
  type SortDir,
} from '@modules/employees/types/employee.types';

const FILTERS_STORAGE_KEY = 'table:employees:filters:v1';
const PAGE_SIZE_STORAGE_KEY = 'table:employees:page-size:v1';
const VISIBLE_COLUMNS_STORAGE_KEY = 'employees_visible_cols';
const EMPLOYEE_COLUMN_KEYS = new Set<string>(ALL_COLUMNS.map((column) => column.key));

const isEmployeeFilterState = (value: unknown): value is Record<string, string> =>
  isStringRecord(value) && Object.keys(value).every((key) => EMPLOYEE_COLUMN_KEYS.has(key));

const isEmployeePageSize = (value: unknown): value is number =>
  value === 25 || value === 50 || value === 100;

function defaultVisibleColumns(): Set<ColKey> {
  return new Set(ALL_COLUMNS.map((column) => column.key).filter((key) => !DEFAULT_HIDDEN_COLS.has(key)));
}

function storedVisibleColumns(): Set<ColKey> {
  try {
    const storedColumns = globalThis.localStorage?.getItem(VISIBLE_COLUMNS_STORAGE_KEY);
    if (!storedColumns) return defaultVisibleColumns();
    const parsedColumns: unknown = JSON.parse(storedColumns);
    if (!Array.isArray(parsedColumns)) return defaultVisibleColumns();
    const validColumns = parsedColumns.filter(
      (column): column is ColKey => typeof column === 'string' && EMPLOYEE_COLUMN_KEYS.has(column),
    );
    return validColumns.length > 0 ? new Set(validColumns) : defaultVisibleColumns();
  } catch {
    return defaultVisibleColumns();
  }
}

export function useEmployeeTableView(data: Employee[]) {
  const [sortField, setSortField] = useState<string | null>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [visibleCols, setVisibleCols] = useState<Set<ColKey>>(storedVisibleColumns);
  const [colFilters, setColFilters] = usePersistentState<Record<string, string>>(
    FILTERS_STORAGE_KEY,
    {},
    isEmployeeFilterState,
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePersistentState(PAGE_SIZE_STORAGE_KEY, 50, isEmployeePageSize);

  useEffect(() => {
    globalThis.localStorage?.setItem(VISIBLE_COLUMNS_STORAGE_KEY, JSON.stringify([...visibleCols]));
  }, [visibleCols]);

  const uniqueVals = useMemo(() => ({
    city: [...new Set(data.flatMap((employee) => getEmployeeCities(employee)).filter(Boolean))],
    nationality: [...new Set(data.map((employee) => employee.nationality).filter(Boolean))] as string[],
    sponsorship_status: ['sponsored', 'not_sponsored', 'absconded', 'terminated'],
    license_status: ['has_license', 'no_license', 'applied'],
    job_title: [...new Set(data.map((employee) => employee.job_title).filter(Boolean))] as string[],
    status: ['active', 'inactive', 'ended'],
  }), [data]);

  const filtered = useMemo(
    () => sortEmployees(applyEmployeeFilters(data, colFilters), sortField, sortDir),
    [data, colFilters, sortField, sortDir],
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize],
  );
  const activeCols = useMemo(
    () => ALL_COLUMNS.filter((column) => visibleCols.has(column.key)),
    [visibleCols],
  );

  return {
    sortField,
    setSortField,
    sortDir,
    setSortDir,
    visibleCols,
    setVisibleCols,
    colFilters,
    setColFilters,
    page,
    setPage,
    pageSize,
    setPageSize,
    uniqueVals,
    filtered,
    paginated,
    totalPages,
    activeCols,
    hasActiveFilters: Object.keys(colFilters).length > 0,
  };
}
