import { useDeferredValue, useMemo } from 'react';
import { usePersistentState } from '@shared/hooks/usePersistentState';
import type { VehicleInventoryRow } from '@services/vehicleReportService';
import {
  EMPTY_VEHICLE_COLUMN_FILTERS,
  VEHICLE_COLUMNS_STORAGE_KEY,
  VEHICLE_SEARCH_STORAGE_KEY,
  VEHICLE_STATUS_STORAGE_KEY,
  VEHICLE_TYPE_STORAGE_KEY,
  isActiveVehicleColumnFilter,
  isVehicleColumnFilters,
  isVehicleStatusFilter,
  isVehicleTypeFilter,
  matchesVehicleColumnFilters,
} from '@modules/vehicles/lib/vehicleFilters';

interface MotorcycleTableFilters {
  search: string;
  status: string;
  type: string;
  columns: typeof EMPTY_VEHICLE_COLUMN_FILTERS;
}

export function filterMotorcycleRows(rows: VehicleInventoryRow[], filters: MotorcycleTableFilters) {
  const query = filters.search.trim().toLocaleLowerCase();
  return rows.filter((vehicle) => {
    const matchesSearch = !query || [vehicle.plate_number, vehicle.brand, vehicle.model]
      .some((field) => (field ?? '').toLocaleLowerCase().includes(query));
    return matchesSearch
      && (filters.status === 'all' || vehicle.status === filters.status)
      && (filters.type === 'all' || vehicle.type === filters.type)
      && matchesVehicleColumnFilters(vehicle, filters.columns);
  });
}

export function summarizeMotorcycleRows(rows: VehicleInventoryRow[]) {
  return {
    total: rows.length,
    active: rows.filter(({ status }) => status === 'active').length,
    maintenance: rows.filter(({ status }) => status === 'maintenance').length,
    breakdown: rows.filter(({ status }) => status === 'breakdown').length,
    rental: rows.filter(({ status }) => status === 'rental').length,
    ended: rows.filter(({ status }) => status === 'ended').length,
  };
}

export type MotorcycleSummary = ReturnType<typeof summarizeMotorcycleRows>;

export function useMotorcycleTableView(rows: VehicleInventoryRow[]) {
  const [search, setSearch] = usePersistentState(
    VEHICLE_SEARCH_STORAGE_KEY,
    '',
    (value): value is string => typeof value === 'string',
  );
  const [statusFilter, setStatusFilter] = usePersistentState(
    VEHICLE_STATUS_STORAGE_KEY,
    'all',
    isVehicleStatusFilter,
  );
  const [typeFilter, setTypeFilter] = usePersistentState(
    VEHICLE_TYPE_STORAGE_KEY,
    'all',
    isVehicleTypeFilter,
  );
  const [columnFilters, setColumnFilters] = usePersistentState(
    VEHICLE_COLUMNS_STORAGE_KEY,
    EMPTY_VEHICLE_COLUMN_FILTERS,
    isVehicleColumnFilters,
  );
  // Typed filters lag the inputs so keystrokes never wait on the table re-render.
  const deferredSearch = useDeferredValue(search);
  const deferredColumnFilters = useDeferredValue(columnFilters);
  const filteredRows = useMemo(
    () => filterMotorcycleRows(rows, {
      search: deferredSearch,
      status: statusFilter,
      type: typeFilter,
      columns: deferredColumnFilters,
    }),
    [deferredColumnFilters, rows, deferredSearch, statusFilter, typeFilter],
  );
  const stats = useMemo(() => summarizeMotorcycleRows(rows), [rows]);
  const hasActiveFilters = Boolean(
    search.trim()
      || statusFilter !== 'all'
      || typeFilter !== 'all'
      || Object.values(columnFilters).some(isActiveVehicleColumnFilter),
  );

  const updateColumnFilter = (key: keyof typeof columnFilters, value: string) => {
    setColumnFilters((current) => ({ ...current, [key]: value }));
  };
  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setTypeFilter('all');
    setColumnFilters(EMPTY_VEHICLE_COLUMN_FILTERS);
  };

  return {
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    typeFilter,
    setTypeFilter,
    columnFilters,
    updateColumnFilter,
    filteredRows,
    stats,
    hasActiveFilters,
    resetFilters,
  };
}
