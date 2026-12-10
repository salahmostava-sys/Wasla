import { useEffect, useMemo, useState } from 'react';
import { isStringRecord, usePersistentState } from '@shared/hooks/usePersistentState';
import { applyEmployeeFilters, getEmployeeCities, sortEmployees } from '@modules/employees/lib/employeeUtils';
import {
  filterVisibleEmployeesInMonth,
  isExcludedSponsorshipStatus,
  isInventoryJobTitle,
} from '@shared/lib/employeeVisibility';
import {
  ALL_COLUMNS,
  DEFAULT_HIDDEN_COLS,
  UNFILTERABLE_COLUMN_KEYS,
  type ColKey,
} from '@modules/employees/lib/employeeColumns';
import type { Employee, SortDir } from '@modules/employees/types/employee.types';

const FILTERS_STORAGE_KEY = 'table:employees:filters:v1';
const PAGE_SIZE_STORAGE_KEY = 'table:employees:page-size:v1';
/**
 * Persisted preferences store the HIDDEN column set (not the visible one) so a
 * column added in a later release shows up by default for returning users
 * instead of staying invisible forever.
 */
const HIDDEN_COLUMNS_STORAGE_KEY = 'table:employees:hidden-cols:v1';
/** Superseded by HIDDEN_COLUMNS_STORAGE_KEY; migrated once, then removed. */
const LEGACY_VISIBLE_COLUMNS_STORAGE_KEY = 'employees_visible_cols';

const ALL_COLUMN_KEYS: readonly ColKey[] = ALL_COLUMNS.map((column) => column.key);
const EMPLOYEE_COLUMN_KEYS = new Set<string>(ALL_COLUMN_KEYS);
// Snapshot of keys supported by the legacy visible-columns preference. Keep
// this fixed so a future column is visible when an old preference is migrated.
const LEGACY_COLUMN_KEYS = new Set<ColKey>([
  'seq', 'name', 'name_en', 'national_id', 'job_title', 'city', 'phone',
  'nationality', 'platform_apps', 'commercial_record', 'qiwa_contract_value',
  'sponsorship_status', 'status', 'join_date', 'birth_date',
  'probation_end_date', 'residency_combined', 'health_insurance_expiry',
  'license_status', 'license_expiry', 'bank_account_number', 'email', 'actions',
]);

const isEmployeeFilterState = (value: unknown): value is Record<string, string> =>
  isStringRecord(value) && Object.keys(value).every((key) => EMPLOYEE_COLUMN_KEYS.has(key));

const isEmployeePageSize = (value: unknown): value is number =>
  value === 25 || value === 50 || value === 100;

const parseStoredColumnKeys = (raw: string): ColKey[] => {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (column): column is ColKey => typeof column === 'string' && EMPLOYEE_COLUMN_KEYS.has(column),
  );
};

/** One-time migration: legacy visible set → hidden set, then drop the legacy key. */
function migrateLegacyVisibleColumns(): void {
  try {
    const legacy = globalThis.localStorage?.getItem(LEGACY_VISIBLE_COLUMNS_STORAGE_KEY);
    if (!legacy) return;
    const legacyVisible = parseStoredColumnKeys(legacy);
    if (legacyVisible.length > 0) {
      const hidden = ALL_COLUMN_KEYS.filter(
        (key) => LEGACY_COLUMN_KEYS.has(key) && !legacyVisible.includes(key),
      );
      globalThis.localStorage?.setItem(HIDDEN_COLUMNS_STORAGE_KEY, JSON.stringify(hidden));
    }
    globalThis.localStorage?.removeItem(LEGACY_VISIBLE_COLUMNS_STORAGE_KEY);
  } catch {
    try {
      globalThis.localStorage?.removeItem(LEGACY_VISIBLE_COLUMNS_STORAGE_KEY);
    } catch {
      // Unreadable legacy preferences are simply dropped; defaults apply.
    }
  }
}

const DEPARTED_EMPLOYEE_STATUSES = new Set(['inactive', 'ended']);

/**
 * Departed employees (absconded, terminated, inactive, ended) are hidden from the
 * default table unless they have orders this month, but a filter that asks for one
 * of those statuses must still find them.
 */
export function filtersTargetDepartedEmployees(colFilters: Record<string, string>): boolean {
  const sponsorshipStatuses = (colFilters.sponsorship_status ?? '').split(',').map((status) => status.trim());
  return sponsorshipStatuses.some(isExcludedSponsorshipStatus)
    || DEPARTED_EMPLOYEE_STATUSES.has(colFilters.status ?? '');
}

function defaultVisibleColumns(): Set<ColKey> {
  return new Set(ALL_COLUMN_KEYS.filter((key) => !DEFAULT_HIDDEN_COLS.has(key)));
}

function storedVisibleColumns(): Set<ColKey> {
  migrateLegacyVisibleColumns();
  try {
    const storedHidden = globalThis.localStorage?.getItem(HIDDEN_COLUMNS_STORAGE_KEY);
    if (!storedHidden) return defaultVisibleColumns();
    const hidden = new Set(parseStoredColumnKeys(storedHidden));
    // Visible = all columns minus the explicitly hidden ones; anything saved
    // before a column existed stays visible by default.
    return new Set(ALL_COLUMN_KEYS.filter((key) => !hidden.has(key)));
  } catch {
    return defaultVisibleColumns();
  }
}

export function useEmployeeTableView(
  data: Employee[],
  activeEmployeeIdsInMonth?: ReadonlySet<string> | null,
) {
  const [sortField, setSortField] = useState<string | null>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [visibleCols, setVisibleCols] = useState<Set<ColKey>>(storedVisibleColumns);
  const [storedFilters, setColFilters] = usePersistentState<Record<string, string>>(
    FILTERS_STORAGE_KEY,
    {},
    isEmployeeFilterState,
  );
  // The toolbar controls the name search even though the name column has no filter menu.
  // Ignore filters without either control so legacy preferences cannot hide rows.
  const colFilters = useMemo(
    () => Object.fromEntries(
      Object.entries(storedFilters).filter(([key]) => key === 'name' || !UNFILTERABLE_COLUMN_KEYS.has(key)),
    ),
    [storedFilters],
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePersistentState(PAGE_SIZE_STORAGE_KEY, 50, isEmployeePageSize);

  useEffect(() => {
    const hidden = ALL_COLUMN_KEYS.filter((key) => !visibleCols.has(key));
    globalThis.localStorage?.setItem(HIDDEN_COLUMNS_STORAGE_KEY, JSON.stringify(hidden));
  }, [visibleCols]);

  const uniqueVals = useMemo(() => ({
    city: [...new Set(data.flatMap((employee) => getEmployeeCities(employee)).filter(Boolean))],
    nationality: [...new Set(data.map((employee) => employee.nationality).filter(Boolean))] as string[],
    sponsorship_status: ['sponsored', 'not_sponsored', 'absconded', 'terminated'],
    license_status: ['has_license', 'no_license', 'applied'],
    job_title: [...new Set(data.map((employee) => employee.job_title).filter(Boolean))] as string[],
    status: ['active', 'inactive', 'ended'],
  }), [data]);

  /** Rows the table shows with no departed-status filter (monthly visibility rule). */
  const defaultRows = useMemo(
    () => filterVisibleEmployeesInMonth(data, activeEmployeeIdsInMonth),
    [data, activeEmployeeIdsInMonth],
  );
  /** Every row the table can ever show; warehouse staff are never listed here. */
  const allRows = useMemo(
    () => data.filter((employee) => !isInventoryJobTitle(employee.job_title ?? null)),
    [data],
  );
  const includeDeparted = Boolean(colFilters.name?.trim()) || filtersTargetDepartedEmployees(colFilters);
  const sourceRows = includeDeparted ? allRows : defaultRows;

  const filtered = useMemo(
    () => sortEmployees(applyEmployeeFilters(sourceRows, colFilters), sortField, sortDir),
    [sourceRows, colFilters, sortField, sortDir],
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  // Clamp at the source: a shrinking list (delete on the last page, realtime
  // refetch) must never slice past the last page into an empty table.
  const safePage = Math.min(page, totalPages);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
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
    page: safePage,
    setPage,
    pageSize,
    setPageSize,
    uniqueVals,
    defaultRows,
    allRows,
    sourceRows,
    filtered,
    paginated,
    totalPages,
    activeCols,
    hasActiveFilters: Object.keys(colFilters).length > 0,
  };
}
