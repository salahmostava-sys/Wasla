import { describe, expect, it, vi } from 'vitest';

const { fromMock } = vi.hoisted(() => ({ fromMock: vi.fn() }));
vi.mock('@services/supabase/client', () => ({ supabase: { from: fromMock } }));
import {
  getVehicleInventory,
  getVehicleReport,
  isMileageWithinVehicleAssignment,
  selectCurrentRider,
} from './vehicleReportService';

describe('vehicle report assignment boundaries', () => {
  it('counts mileage only during the vehicle assignment', () => {
    expect(isMileageWithinVehicleAssignment('2026-08-05', '2026-08-01', '2026-08-10')).toBe(true);
    expect(isMileageWithinVehicleAssignment('2026-07-31', '2026-08-01', '2026-08-10')).toBe(false);
    expect(isMileageWithinVehicleAssignment('2026-08-11', '2026-08-01', '2026-08-10')).toBe(false);
  });

  it('does not show a future assignment as the current rider', () => {
    expect(selectCurrentRider([
      { vehicle_id: 'v1', start_date: '2026-08-20', employees: { name: 'مستقبلي' } },
      { vehicle_id: 'v1', start_date: '2026-08-01', employees: { name: 'حالي' } },
    ], '2026-08-11')).toEqual({ v1: 'حالي' });
  });
});

type Row = Record<string, unknown>;

// Emulates the Data API's 1000-row cap, including its independent cap on embedded mileage.
function mockCappedTables(tables: Record<string, Row[]>, maxIds = 200) {
  fromMock.mockImplementation((table: string) => {
    let ids: string[] | undefined;
    let selection = '';
    let offset = 0;
    let limit = 1000;
    const orders: { column: string; ascending: boolean }[] = [];
    const filters: { column: string; value: string; kind: 'gte' | 'lte' }[] = [];
    let activeOnly = false;
    const execute = () => {
      if (ids && ids.length > maxIds) return { data: null, error: new Error('IN list too large') };
      let rows = (tables[table] ?? []).filter((row) =>
        (!ids || ids.includes(String(row.vehicle_id ?? row.employee_id))) &&
        (!activeOnly || (row.end_date == null && row.returned_at == null)) &&
        filters.every(({ column, value, kind }) => kind === 'gte' ? String(row[column]) >= value : String(row[column]) <= value));
      for (const { column, ascending } of [...orders].reverse()) {
        rows = [...rows].sort((a, b) => (String(a[column]) < String(b[column]) ? -1 : String(a[column]) > String(b[column]) ? 1 : 0) * (ascending ? 1 : -1));
      }
      rows = rows.slice(offset, offset + Math.min(limit, 1000));
      if (table === 'vehicle_assignments' && selection.includes('vehicle_mileage_daily')) {
        rows = rows.map((row) => ({ ...row, employees: {
          vehicle_mileage_daily: ((row.employees as Row)?.vehicle_mileage_daily as Row[] ?? []).slice(0, 1000),
        } }));
      }
      return { data: rows, error: null };
    };
    const builder = {
      select(value: string) { selection = value; return this; },
      order(column: string, options?: { ascending?: boolean }) { orders.push({ column, ascending: options?.ascending ?? true }); return this; },
      is(column: string) { if (column === 'end_date' || column === 'returned_at') activeOnly = true; return this; },
      in(_column: string, values: string[]) { ids = values; return this; },
      eq() { return this; },
      gte(column: string, value: string) { filters.push({ column, value, kind: 'gte' }); return this; },
      lte(column: string, value: string) { filters.push({ column, value, kind: 'lte' }); return this; },
      range(from: number, to: number) { offset = from; limit = to - from + 1; return Promise.resolve(execute()); },
      then(resolve: (result: ReturnType<typeof execute>) => void) { return Promise.resolve(execute()).then(resolve); },
    };
    return builder;
  });
}

describe('P14 vehicle report pagination', () => {
  it('includes capped secondary pages and mileage past the embedded row cap', async () => {
    const mileage = Array.from({ length: 1001 }, (_, index) => ({ id: `m${index}`, employee_id: 'e1', date: '2026-01-01', km_total: 1, fuel_cost: 2 }));
    mockCappedTables({
      vehicles: [{ id: 'v1', plate_number: '001' }],
      vehicle_assignments: [{ id: 'a1', vehicle_id: 'v1', employee_id: 'e1', start_date: '2025-01-01', end_date: null, returned_at: null, employees: { name: 'Rider', vehicle_mileage_daily: mileage } }],
      vehicle_mileage_daily: mileage,
      maintenance_logs: Array.from({ length: 1001 }, (_, index) => ({ id: `l${index}`, vehicle_id: 'v1', maintenance_date: '2026-01-01', total_cost: 3, maintenance_parts: [] })),
      vehicle_documents: Array.from({ length: 1001 }, (_, index) => ({ id: `d${index}`, vehicle_id: 'v1', created_at: '2026-01-01', doc_type: 'registration', title: null, file_path: 'p', file_name: 'f' })),
    });

    const [report] = await getVehicleReport();
    expect(report.current_rider).toBe('Rider');
    expect(report.maintenance_count).toBe(1001);
    expect(report.total_maintenance_cost).toBe(3003);
    expect(report.documents).toHaveLength(1001);
    expect(report.total_km).toBe(1001);
    expect(report.total_fuel_cost).toBe(2002);
  });

  it('keeps vehicles beyond a bounded IN list in every secondary source', async () => {
    const vehicles = Array.from({ length: 201 }, (_, index) => ({ id: `v${String(index).padStart(3, '0')}`, plate_number: String(index) }));
    const lastId = 'v200';
    mockCappedTables({
      vehicles,
      vehicle_assignments: [{ id: 'a1', vehicle_id: lastId, employee_id: 'e1', start_date: '2025-01-01', end_date: null, returned_at: null, employees: { name: 'Rider', vehicle_mileage_daily: [{ date: '2026-01-01', km_total: 7, fuel_cost: 9 }] } }],
      vehicle_mileage_daily: [{ id: 'm1', employee_id: 'e1', date: '2026-01-01', km_total: 7, fuel_cost: 9 }],
      maintenance_logs: [{ id: 'l1', vehicle_id: lastId, maintenance_date: '2026-01-01', total_cost: 3, maintenance_parts: [] }],
      vehicle_documents: [{ id: 'd1', vehicle_id: lastId, created_at: '2026-01-01', doc_type: 'registration', title: null, file_path: 'p', file_name: 'f' }],
    });

    const report = await getVehicleReport();
    expect(report).toHaveLength(201);
    const lastVehicle = report.find((row) => row.id === lastId);
    expect(lastVehicle).toMatchObject({ current_rider: 'Rider', maintenance_count: 1, total_km: 7, total_fuel_cost: 9 });
    expect(lastVehicle?.documents).toHaveLength(1);
  });
});

describe('vehicle inventory', () => {
  it('totals maintenance cost past a capped page and skips mileage, parts and documents', async () => {
    fromMock.mockClear();
    mockCappedTables({
      vehicles: [{ id: 'v1', plate_number: '001' }, { id: 'v2', plate_number: '002' }],
      vehicle_assignments: [{ id: 'a1', vehicle_id: 'v1', employee_id: 'e1', start_date: '2025-01-01', end_date: null, returned_at: null, employees: { name: 'Rider' } }],
      maintenance_logs: Array.from({ length: 1001 }, (_, index) => ({ id: `l${String(index).padStart(4, '0')}`, vehicle_id: 'v1', total_cost: 3 })),
    });

    const rows = await getVehicleInventory();

    expect(rows).toEqual([
      expect.objectContaining({ id: 'v1', current_rider: 'Rider', total_maintenance_cost: 3003 }),
      expect.objectContaining({ id: 'v2', current_rider: null, total_maintenance_cost: 0 }),
    ]);
    const tables = fromMock.mock.calls.map(([table]) => table);
    expect(tables).not.toContain('vehicle_mileage_daily');
    expect(tables).not.toContain('vehicle_documents');
  });
});

describe('vehicle report stages', () => {
  it('requests documents while maintenance logs are still loading', async () => {
    mockCappedTables({
      vehicles: [{ id: 'v1', plate_number: '001' }],
      vehicle_assignments: [],
      vehicle_mileage_daily: [],
      maintenance_logs: [{ id: 'l1', vehicle_id: 'v1', maintenance_date: '2026-01-01', total_cost: 3, maintenance_parts: [] }],
      vehicle_documents: [],
    });
    const capped = fromMock.getMockImplementation()!;
    let releaseLogs!: () => void;
    const logsGate = new Promise<void>((resolve) => { releaseLogs = resolve; });
    fromMock.mockImplementation((table: string) => {
      const builder = capped(table);
      if (table !== 'maintenance_logs') return builder;
      const range = builder.range.bind(builder);
      builder.range = async (from: number, to: number) => {
        await logsGate;
        return range(from, to);
      };
      return builder;
    });

    const pending = getVehicleReport();
    await vi.waitFor(() => {
      const tables = fromMock.mock.calls.map(([table]) => table);
      expect(tables).toContain('vehicle_documents');
    });
    releaseLogs();

    const [report] = await pending;
    expect(report.maintenance_count).toBe(1);
  });
});
