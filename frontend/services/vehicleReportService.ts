import { supabase } from '@services/supabase/client';
import { handleSupabaseError } from '@services/serviceError';
import { fetchAllPages } from '@shared/lib/supabaseUtils';
import { todayISO } from '@shared/lib/formatters';

export interface VehicleReportRow {
  id: string;
  plate_number: string;
  plate_number_en: string | null;
  type: 'motorcycle' | 'car';
  brand: string | null;
  model: string | null;
  year: number | null;
  status: 'active' | 'maintenance' | 'breakdown' | 'rental' | 'ended' | 'inactive';
  has_fuel_chip: boolean;
  insurance_expiry: string | null;
  registration_expiry: string | null;
  authorization_expiry: string | null;
  serial_number: string | null;
  chassis_number: string | null;
  notes: string | null;
  rental_start_date: string | null;
  rental_monthly_amount: number | null;
  rental_lessor_name?: string | null;
  // computed from joins
  current_rider: string | null;
  total_maintenance_cost: number;
  maintenance_count: number;
  total_km: number;
  total_fuel_cost: number;
  maintenance_logs: VehicleMaintenanceLog[];
  documents: VehicleDoc[];
}

export interface VehicleMaintenanceLog {
  id: string;
  maintenance_date: string;
  type: string;
  total_cost: number;
  odometer_reading: number | null;
  notes: string | null;
  parts: { name_ar: string; quantity_used: number; cost_at_time: number }[];
}

export interface VehicleDoc {
  id: string;
  doc_type: string;
  title: string | null;
  file_path: string;
  file_name: string;
  created_at: string;
}

export interface VehicleReportFilters {
  fromDate?: string;
  toDate?: string;
  vehicleType?: 'motorcycle' | 'car' | 'all';
  status?: VehicleReportRow['status'] | 'all';
}

type RiderAssignment = {
  vehicle_id: string;
  start_date: string;
  employees: { name?: string } | null;
};

export const isMileageWithinVehicleAssignment = (
  mileageDate: string,
  startDate: string,
  endDate: string | null,
) => mileageDate >= startDate && (!endDate || mileageDate <= endDate);

export const selectCurrentRider = (
  assignments: readonly RiderAssignment[],
  today: string,
): Record<string, string> => {
  const sorted = [...assignments].sort((first, second) => second.start_date.localeCompare(first.start_date));
  return sorted.reduce<Record<string, string>>((riders, assignment) => {
    const name = assignment.employees?.name;
    if (assignment.start_date <= today && name && !riders[assignment.vehicle_id]) {
      riders[assignment.vehicle_id] = name;
    }
    return riders;
  }, {});
};

const REPORT_ID_CHUNK_SIZE = 200;

async function fetchReportRows<T>(
  ids: string[],
  fetchPage: (chunk: string[], offset: number, limit: number) => Promise<{ data: T[] | null; error: unknown }>,
  context: string,
): Promise<T[]> {
  const rows: T[] = [];
  for (let index = 0; index < ids.length; index += REPORT_ID_CHUNK_SIZE) {
    const chunk = ids.slice(index, index + REPORT_ID_CHUNK_SIZE);
    const pageRows = await fetchAllPages((offset, limit) => fetchPage(chunk, offset, limit))
      .catch((error: unknown) => handleSupabaseError(error, context));
    rows.push(...pageRows);
  }
  return rows;
}

async function fetchVehicles(
  { vehicleType, status }: Pick<VehicleReportFilters, 'vehicleType' | 'status'>,
  context: string,
) {
  return await fetchAllPages(async (offset, limit) => {
    let vehicleQuery = supabase
      .from('vehicles')
      .select('*')
      .order('plate_number')
      .order('id')
      .range(offset, offset + limit - 1);
    if (vehicleType && vehicleType !== 'all') vehicleQuery = vehicleQuery.eq('type', vehicleType);
    if (status && status !== 'all') vehicleQuery = vehicleQuery.eq('status', status);
    return await vehicleQuery;
  }).catch((error: unknown) => handleSupabaseError(error, context));
}

type VehicleTableRow = Awaited<ReturnType<typeof fetchVehicles>>[number];

async function fetchCurrentRiders(vehicleIds: string[], context: string) {
  const assignments = await fetchReportRows(vehicleIds, async (ids, offset, limit) => await supabase
    .from('vehicle_assignments')
    .select('vehicle_id, start_date, employees(name)')
    .is('end_date', null)
    .is('returned_at', null)
    .in('vehicle_id', ids)
    .order('id')
    .range(offset, offset + limit - 1), context);
  return selectCurrentRider(assignments ?? [], todayISO());
}

function toVehicleInventoryRow(
  v: VehicleTableRow,
  riderMap: Record<string, string>,
  totalMaintenanceCost: number,
): VehicleInventoryRow {
  return {
    id: v.id,
    plate_number: v.plate_number,
    plate_number_en: v.plate_number_en ?? null,
    type: v.type ?? 'motorcycle',
    brand: v.brand ?? null,
    model: v.model ?? null,
    year: v.year ?? null,
    status: v.status ?? 'active',
    has_fuel_chip: v.has_fuel_chip ?? false,
    insurance_expiry: v.insurance_expiry ?? null,
    registration_expiry: v.registration_expiry ?? null,
    authorization_expiry: v.authorization_expiry ?? null,
    serial_number: v.serial_number ?? null,
    chassis_number: v.chassis_number ?? null,
    notes: v.notes ?? null,
    rental_start_date: v.rental_start_date ?? null,
    rental_monthly_amount: v.rental_monthly_amount ?? null,
    rental_lessor_name: v.rental_lessor_name ?? null,
    current_rider: riderMap[v.id] ?? null,
    total_maintenance_cost: totalMaintenanceCost,
  };
}

/** What the vehicles inventory page shows: no logs, parts, mileage or documents. */
export type VehicleInventoryRow = Omit<
  VehicleReportRow,
  'maintenance_count' | 'total_km' | 'total_fuel_cost' | 'maintenance_logs' | 'documents'
>;

/**
 * Lightweight sibling of getVehicleReport for the inventory page: fetches only
 * riders and per-vehicle maintenance totals, in parallel.
 */
export async function getVehicleInventory(): Promise<VehicleInventoryRow[]> {
  const vehicles = await fetchVehicles({}, 'vehicleReportService.getVehicleInventory.vehicles');
  const vehicleIds = vehicles.map((v) => v.id);
  if (vehicleIds.length === 0) return [];

  const [riderMap, costs] = await Promise.all([
    fetchCurrentRiders(vehicleIds, 'vehicleReportService.getVehicleInventory.assignments'),
    fetchReportRows(vehicleIds, async (ids, offset, limit) => await supabase
      .from('maintenance_logs')
      .select('vehicle_id, total_cost')
      .in('vehicle_id', ids)
      .order('id')
      .range(offset, offset + limit - 1), 'vehicleReportService.getVehicleInventory.logs'),
  ]);

  const costMap = new Map<string, number>();
  for (const log of costs) {
    costMap.set(log.vehicle_id, (costMap.get(log.vehicle_id) ?? 0) + (Number(log.total_cost) || 0));
  }
  return vehicles.map((v) => toVehicleInventoryRow(v, riderMap, costMap.get(v.id) ?? 0));
}

// eslint-disable-next-line sonarjs/cognitive-complexity
export async function getVehicleReport(filters: VehicleReportFilters = {}): Promise<VehicleReportRow[]> {
  const { fromDate, toDate, vehicleType, status } = filters;

  // 1. Fetch all vehicles
  const vehicles = await fetchVehicles(
    { vehicleType, status },
    'vehicleReportService.getVehicleReport.vehicles',
  );

  const vehicleIds = vehicles.map((v) => v.id);
  if (vehicleIds.length === 0) return [];

  // Steps 2–4 depend only on vehicleIds, so they run in parallel.
  // One vehicle_assignments pass supplies both current riders and fuel attribution.
  const [logs, { riderMap, fuelAssignments, mileage }, docs] = await Promise.all([
    // 2. Maintenance logs (with parts)
    fetchReportRows(vehicleIds, async (ids, offset, limit) => {
      let logsQuery = supabase
        .from('maintenance_logs')
        .select(`
          id, vehicle_id, maintenance_date, type, total_cost, odometer_reading, notes,
          maintenance_parts(quantity_used, cost_at_time, spare_parts(name_ar))
        `)
        .in('vehicle_id', ids)
        .order('maintenance_date', { ascending: false })
        .order('id');
      if (fromDate) logsQuery = logsQuery.gte('maintenance_date', fromDate);
      if (toDate) logsQuery = logsQuery.lte('maintenance_date', toDate);
      return await logsQuery.range(offset, offset + limit - 1);
    }, 'vehicleReportService.getVehicleReport.logs'),

    // 3. Assignments (both active riders and historical fuel ranges) + mileage
    (async () => {
      const assignments = await fetchReportRows(vehicleIds, async (ids, offset, limit) => await supabase
        .from('vehicle_assignments')
        .select('vehicle_id, employee_id, start_date, end_date, returned_at, employees!inner(id, name)')
        .in('vehicle_id', ids)
        .order('id')
        .range(offset, offset + limit - 1), 'vehicleReportService.getVehicleReport.fuel');
      const activeAssignments = assignments.filter((a) => a.end_date == null && a.returned_at == null);
      const currentRiderMap = selectCurrentRider(activeAssignments, todayISO());
      const employeeIds = [...new Set(assignments.map((assignment) => assignment.employee_id))];
      const mileageRows = await fetchReportRows(employeeIds, async (ids, offset, limit) => {
        let query = supabase
          .from('vehicle_mileage_daily')
          .select('id, employee_id, date, km_total, fuel_cost')
          .in('employee_id', ids)
          .order('id');
        if (fromDate) query = query.gte('date', fromDate);
        if (toDate) query = query.lte('date', toDate);
        return await query.range(offset, offset + limit - 1);
      }, 'vehicleReportService.getVehicleReport.fuel');
      return { riderMap: currentRiderMap, fuelAssignments: assignments, mileage: mileageRows };
    })(),

    // 4. Vehicle documents
    fetchReportRows(vehicleIds, async (ids, offset, limit) => await supabase
      .from('vehicle_documents')
      .select('id, vehicle_id, doc_type, title, file_path, file_name, created_at')
      .in('vehicle_id', ids)
      .order('created_at', { ascending: false })
      .order('id')
      .range(offset, offset + limit - 1), 'vehicleReportService.getVehicleReport.documents'),
  ]);
  logs.sort((a, b) => b.maintenance_date.localeCompare(a.maintenance_date) || a.id.localeCompare(b.id));
  docs.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));

  const mileageByEmployee = new Map<string, typeof mileage>();
  for (const row of mileage) {
    const rows = mileageByEmployee.get(row.employee_id) ?? [];
    rows.push(row);
    mileageByEmployee.set(row.employee_id, rows);
  }

  // Build lookup maps
  type LogRow = {
    id: string;
    vehicle_id: string;
    maintenance_date: string;
    type: string;
    total_cost: number;
    odometer_reading: number | null;
    notes: string | null;
    maintenance_parts: { quantity_used: number; cost_at_time: number; spare_parts: { name_ar: string } | null }[];
  };

  const logsMap: Record<string, VehicleMaintenanceLog[]> = {};
  for (const log of (logs ?? []) as LogRow[]) {
    if (!logsMap[log.vehicle_id]) logsMap[log.vehicle_id] = [];
    logsMap[log.vehicle_id].push({
      id: log.id,
      maintenance_date: log.maintenance_date,
      type: log.type,
      total_cost: Number(log.total_cost) || 0,
      odometer_reading: log.odometer_reading,
      notes: log.notes,
      parts: (log.maintenance_parts ?? []).map((p) => ({
        name_ar: p.spare_parts?.name_ar ?? '—',
        quantity_used: p.quantity_used,
        cost_at_time: Number(p.cost_at_time) || 0,
      })),
    });
  }

  // Fuel map per vehicle
  const fuelMap: Record<string, { km: number; cost: number }> = {};
  for (const assign of fuelAssignments ?? []) {
    const vid = assign.vehicle_id;
    for (const row of mileageByEmployee.get(assign.employee_id) ?? []) {
      if (fromDate && row.date < fromDate) continue;
      if (toDate && row.date > toDate) continue;
      if (!isMileageWithinVehicleAssignment(row.date, assign.start_date, assign.end_date)) continue;
      if (!fuelMap[vid]) fuelMap[vid] = { km: 0, cost: 0 };
      fuelMap[vid].km += Number(row.km_total) || 0;
      fuelMap[vid].cost += Number(row.fuel_cost) || 0;
    }
  }

  // Docs map
  type DocRow = { id: string; vehicle_id: string; doc_type: string; title: string | null; file_path: string; file_name: string; created_at: string };
  const docsMap: Record<string, VehicleDoc[]> = {};
  for (const doc of (docs ?? []) as DocRow[]) {
    if (!docsMap[doc.vehicle_id]) docsMap[doc.vehicle_id] = [];
    docsMap[doc.vehicle_id].push({
      id: doc.id,
      doc_type: doc.doc_type,
      title: doc.title,
      file_path: doc.file_path,
      file_name: doc.file_name,
      created_at: doc.created_at,
    });
  }

  // Assemble final rows
  return vehicles.map((v) => {
    const vLogs = logsMap[v.id] ?? [];
    const vFuel = fuelMap[v.id] ?? { km: 0, cost: 0 };
    return {
      ...toVehicleInventoryRow(v, riderMap, vLogs.reduce((s, l) => s + l.total_cost, 0)),
      maintenance_count: vLogs.length,
      total_km: vFuel.km,
      total_fuel_cost: vFuel.cost,
      maintenance_logs: vLogs,
      documents: docsMap[v.id] ?? [],
    };
  });
}
