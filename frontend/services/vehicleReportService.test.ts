import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

const { tableResults, tableQueues, fromMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  // getVehicleReport hits `vehicle_assignments` twice (riders first, then the
  // fuel/mileage join), so a per-table FIFO queue is needed to give each call
  // its own payload. Tables without a queue fall back to `tableResults`.
  const tableQueuesLocal: Record<string, MockQueryResult[]> = {};
  return {
    tableResults: tableResultsLocal,
    tableQueues: tableQueuesLocal,
    fromMock: vi.fn((table: string) =>
      createQueryBuilder(
        tableQueuesLocal[table]?.shift() ?? tableResultsLocal[table] ?? { data: null, error: null },
      ),
    ),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
  },
}));


import { ServiceError } from '@services/serviceError';
import { getVehicleReport } from './vehicleReportService';

const FULL_VEHICLE = {
  id: 'v1',
  plate_number: 'ABC-1234',
  plate_number_en: 'ABC1234',
  type: 'car',
  brand: 'Toyota',
  model: 'Corolla',
  year: 2022,
  status: 'active',
  has_fuel_chip: true,
  insurance_expiry: '2026-12-31',
  registration_expiry: '2027-01-31',
  authorization_expiry: '2026-11-30',
  serial_number: 'SN-1',
  chassis_number: 'CH-1',
  notes: 'vehicle note',
  rental_start_date: '2026-01-01',
  rental_monthly_amount: 1500,
};

/** Queue payloads for the rider query and the fuel query, in call order. */
function setAssignments(riders: unknown, fuel: unknown) {
  tableQueues.vehicle_assignments = [
    { data: riders, error: null },
    { data: fuel, error: null },
  ];
}

describe('vehicleReportService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
    for (const key of Object.keys(tableQueues)) delete tableQueues[key];
  });

  describe('vehicle fetch short-circuit', () => {
    it('returns an empty array and skips every follow-up query when no vehicle matches', async () => {
      tableResults.vehicles = { data: [], error: null };

      await expect(getVehicleReport({ vehicleType: 'car', status: 'active' })).resolves.toEqual([]);
      expect(fromMock).toHaveBeenCalledTimes(1);
      expect(fromMock).toHaveBeenCalledWith('vehicles');
    });

    it('treats a null vehicles payload as no vehicles', async () => {
      tableResults.vehicles = { data: null, error: null };

      await expect(getVehicleReport()).resolves.toEqual([]);
      expect(fromMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('error propagation', () => {
    it('throws a ServiceError carrying the vehicles query message', async () => {
      tableResults.vehicles = { data: null, error: new Error('vehicles unavailable') };

      await expect(getVehicleReport()).rejects.toBeInstanceOf(ServiceError);
      await expect(getVehicleReport()).rejects.toThrow('vehicles unavailable');
    });

    it('surfaces the sanitized Arabic message for a permission-denied postgres error', async () => {
      tableResults.vehicles = {
        data: null,
        error: { message: 'permission denied for table vehicles', code: '42501' },
      };

      await expect(getVehicleReport()).rejects.toThrow(
        'عذراً، لا تملك الصلاحيات الكافية لتنفيذ هذه العملية.',
      );
    });

    it('throws when the rider assignments query fails', async () => {
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      tableQueues.vehicle_assignments = [{ data: null, error: new Error('assignments unavailable') }];

      await expect(getVehicleReport()).rejects.toThrow('assignments unavailable');
    });

    it('throws when the maintenance logs query fails', async () => {
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      setAssignments([], []);
      tableResults.maintenance_logs = { data: null, error: new Error('logs unavailable') };

      await expect(getVehicleReport()).rejects.toThrow('logs unavailable');
    });

    it('throws when the documents query fails', async () => {
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      setAssignments([], []);
      tableResults.vehicle_documents = { data: null, error: new Error('documents unavailable') };

      await expect(getVehicleReport()).rejects.toThrow('documents unavailable');
    });

    it('throws when the fuel/mileage query fails, instead of reporting a false zero', async () => {
      // Regression: this was the one query in the file whose error went
      // unchecked, so a failure used to render an all-zero fuel report —
      // indistinguishable from a vehicle that genuinely has no fuel data.
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      tableQueues.vehicle_assignments = [
        { data: [{ vehicle_id: 'v1', employees: { name: 'Ahmed' } }], error: null },
        { data: null, error: new Error('fuel join unavailable') },
      ];

      await expect(getVehicleReport()).rejects.toThrow('fuel join unavailable');
    });
  });

  describe('row shape', () => {
    it('maps a fully populated vehicle and its joins into one report row', async () => {
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      setAssignments(
        [{ vehicle_id: 'v1', employees: { name: 'Ahmed Ali' } }],
        [
          {
            vehicle_id: 'v1',
            employee_id: 'e1',
            start_date: '2026-01-01',
            end_date: null,
            employees: {
              vehicle_mileage_daily: [{ date: '2026-03-05', km_total: 120, fuel_cost: 60.5 }],
            },
          },
        ],
      );
      tableResults.maintenance_logs = {
        data: [
          {
            id: 'm1',
            vehicle_id: 'v1',
            maintenance_date: '2026-03-10',
            type: 'oil_change',
            total_cost: '250.5',
            odometer_reading: 41000,
            notes: 'log note',
            maintenance_parts: [
              { quantity_used: 2, cost_at_time: '30.25', spare_parts: { name_ar: 'فلتر زيت' } },
            ],
          },
        ],
        error: null,
      };
      tableResults.vehicle_documents = {
        data: [
          {
            id: 'd1',
            vehicle_id: 'v1',
            doc_type: 'insurance',
            title: null,
            file_path: 'docs/v1/insurance.pdf',
            file_name: 'insurance.pdf',
            created_at: '2026-02-01T00:00:00.000Z',
          },
        ],
        error: null,
      };

      const rows = await getVehicleReport();

      // The join columns (vehicle_id) must not leak into the mapped rows.
      expect(rows).toEqual([
        {
          id: 'v1',
          plate_number: 'ABC-1234',
          plate_number_en: 'ABC1234',
          type: 'car',
          brand: 'Toyota',
          model: 'Corolla',
          year: 2022,
          status: 'active',
          has_fuel_chip: true,
          insurance_expiry: '2026-12-31',
          registration_expiry: '2027-01-31',
          authorization_expiry: '2026-11-30',
          serial_number: 'SN-1',
          chassis_number: 'CH-1',
          notes: 'vehicle note',
          rental_start_date: '2026-01-01',
          rental_monthly_amount: 1500,
          rental_lessor_name: null,
          current_rider: 'Ahmed Ali',
          total_maintenance_cost: 250.5,
          maintenance_count: 1,
          total_km: 120,
          total_fuel_cost: 60.5,
          maintenance_logs: [
            {
              id: 'm1',
              maintenance_date: '2026-03-10',
              type: 'oil_change',
              total_cost: 250.5,
              odometer_reading: 41000,
              notes: 'log note',
              parts: [{ name_ar: 'فلتر زيت', quantity_used: 2, cost_at_time: 30.25 }],
            },
          ],
          documents: [
            {
              id: 'd1',
              doc_type: 'insurance',
              title: null,
              file_path: 'docs/v1/insurance.pdf',
              file_name: 'insurance.pdf',
              created_at: '2026-02-01T00:00:00.000Z',
            },
          ],
        },
      ]);
    });

    it('falls back to motorcycle/active/false and nulls for a sparse vehicle row', async () => {
      tableResults.vehicles = { data: [{ id: 'v2', plate_number: 'XYZ-9' }], error: null };

      const rows = await getVehicleReport();

      expect(rows).toEqual([
        {
          id: 'v2',
          plate_number: 'XYZ-9',
          plate_number_en: null,
          type: 'motorcycle',
          brand: null,
          model: null,
          year: null,
          status: 'active',
          has_fuel_chip: false,
          insurance_expiry: null,
          registration_expiry: null,
          authorization_expiry: null,
          serial_number: null,
          chassis_number: null,
          notes: null,
          rental_start_date: null,
          rental_monthly_amount: null,
          rental_lessor_name: null,
          current_rider: null,
          total_maintenance_cost: 0,
          maintenance_count: 0,
          total_km: 0,
          total_fuel_cost: 0,
          maintenance_logs: [],
          documents: [],
        },
      ]);
    });

    it('preserves the order the vehicles query returned', async () => {
      tableResults.vehicles = {
        data: [{ id: 'v2', plate_number: 'B' }, { id: 'v1', plate_number: 'A' }],
        error: null,
      };

      const rows = await getVehicleReport();

      expect(rows.map((r) => r.id)).toEqual(['v2', 'v1']);
    });
  });

  describe('maintenance aggregation', () => {
    it('sums total_cost per vehicle, coercing strings and treating non-numeric values as zero', async () => {
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      const log = (id: string, total_cost: unknown) => ({
        id,
        vehicle_id: 'v1',
        maintenance_date: '2026-03-01',
        type: 'repair',
        total_cost,
        odometer_reading: null,
        notes: null,
        maintenance_parts: [],
      });
      tableResults.maintenance_logs = {
        data: [log('m1', '100.25'), log('m2', null), log('m3', 'not-a-number'), log('m4', 50)],
        error: null,
      };

      const [row] = await getVehicleReport();

      expect(row.total_maintenance_cost).toBe(150.25);
      expect(row.maintenance_count).toBe(4);
      expect(row.maintenance_logs.map((l) => l.total_cost)).toEqual([100.25, 0, 0, 50]);
    });

    it('groups logs by vehicle and drops logs belonging to a vehicle outside the report', async () => {
      tableResults.vehicles = {
        data: [{ id: 'v1', plate_number: 'A' }, { id: 'v2', plate_number: 'B' }],
        error: null,
      };
      tableResults.maintenance_logs = {
        data: [
          { id: 'm1', vehicle_id: 'v1', maintenance_date: '2026-03-02', type: 'tyre', total_cost: 10, odometer_reading: null, notes: null, maintenance_parts: [] },
          { id: 'm2', vehicle_id: 'ghost', maintenance_date: '2026-03-03', type: 'tyre', total_cost: 999, odometer_reading: null, notes: null, maintenance_parts: [] },
          { id: 'm3', vehicle_id: 'v1', maintenance_date: '2026-03-04', type: 'tyre', total_cost: 5, odometer_reading: null, notes: null, maintenance_parts: [] },
        ],
        error: null,
      };

      const rows = await getVehicleReport();

      expect(rows[0].maintenance_logs.map((l) => l.id)).toEqual(['m1', 'm3']);
      expect(rows[0].total_maintenance_cost).toBe(15);
      expect(rows[1].maintenance_logs).toEqual([]);
      expect(rows[1].maintenance_count).toBe(0);
    });

    it('maps parts, falling back to an em dash when the spare part join is null', async () => {
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      tableResults.maintenance_logs = {
        data: [
          {
            id: 'm1',
            vehicle_id: 'v1',
            maintenance_date: '2026-03-01',
            type: 'repair',
            total_cost: 0,
            odometer_reading: 0,
            notes: null,
            maintenance_parts: [
              { quantity_used: 1, cost_at_time: 10, spare_parts: null },
              { quantity_used: 3, cost_at_time: 'bad', spare_parts: { name_ar: 'بطارية' } },
            ],
          },
          {
            id: 'm2',
            vehicle_id: 'v1',
            maintenance_date: '2026-02-01',
            type: 'repair',
            total_cost: 0,
            odometer_reading: null,
            notes: null,
            // postgrest omits the embedded array entirely when nothing is joined
            maintenance_parts: undefined,
          },
        ],
        error: null,
      };

      const [row] = await getVehicleReport();

      expect(row.maintenance_logs[0].parts).toEqual([
        { name_ar: '—', quantity_used: 1, cost_at_time: 10 },
        { name_ar: 'بطارية', quantity_used: 3, cost_at_time: 0 },
      ]);
      expect(row.maintenance_logs[1].parts).toEqual([]);
      // odometer_reading is passed through untouched, including a literal 0
      expect(row.maintenance_logs[0].odometer_reading).toBe(0);
      expect(row.maintenance_logs[1].odometer_reading).toBeNull();
    });
  });

  describe('current rider', () => {
    it('uses the joined employee name and stays null when the join has no usable name', async () => {
      tableResults.vehicles = {
        data: [
          { id: 'v1', plate_number: 'A' },
          { id: 'v2', plate_number: 'B' },
          { id: 'v3', plate_number: 'C' },
          { id: 'v4', plate_number: 'D' },
        ],
        error: null,
      };
      setAssignments(
        [
          { vehicle_id: 'v1', employees: { name: 'Ahmed' } },
          { vehicle_id: 'v2', employees: null },
          { vehicle_id: 'v3', employees: { name: '' } },
          // v4 has no active assignment at all
        ],
        [],
      );

      const rows = await getVehicleReport();

      expect(rows.map((r) => r.current_rider)).toEqual(['Ahmed', null, null, null]);
    });

    it('keeps the last assignment when a vehicle has more than one active row', async () => {
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      setAssignments(
        [
          { vehicle_id: 'v1', employees: { name: 'First Rider' } },
          { vehicle_id: 'v1', employees: { name: 'Second Rider' } },
        ],
        [],
      );

      const [row] = await getVehicleReport();

      expect(row.current_rider).toBe('Second Rider');
    });
  });

  describe('fuel and km aggregation', () => {
    it('sums km and fuel cost across every mileage row when no date filter is given', async () => {
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      setAssignments(
        [],
        [
          {
            vehicle_id: 'v1',
            employees: {
              vehicle_mileage_daily: [
                { date: '2026-01-05', km_total: 10.5, fuel_cost: 20.25 },
                { date: '2026-06-20', km_total: 4.5, fuel_cost: 9.75 },
              ],
            },
          },
        ],
      );

      const [row] = await getVehicleReport();

      expect(row.total_km).toBe(15);
      expect(row.total_fuel_cost).toBe(30);
    });

    it('includes mileage rows on the fromDate/toDate boundaries and excludes rows outside them', async () => {
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      setAssignments(
        [],
        [
          {
            vehicle_id: 'v1',
            employees: {
              vehicle_mileage_daily: [
                { date: '2026-02-28', km_total: 1000, fuel_cost: 1000 },
                { date: '2026-03-01', km_total: 10, fuel_cost: 1 },
                { date: '2026-03-31', km_total: 5, fuel_cost: 2 },
                { date: '2026-04-01', km_total: 1000, fuel_cost: 1000 },
              ],
            },
          },
        ],
      );

      const [row] = await getVehicleReport({ fromDate: '2026-03-01', toDate: '2026-03-31' });

      expect(row.total_km).toBe(15);
      expect(row.total_fuel_cost).toBe(3);
    });

    it('coerces non-numeric mileage values to zero instead of producing NaN', async () => {
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      setAssignments(
        [],
        [
          {
            vehicle_id: 'v1',
            employees: {
              vehicle_mileage_daily: [
                { date: '2026-03-01', km_total: '12.5', fuel_cost: null },
                { date: '2026-03-02', km_total: 'abc', fuel_cost: '7.5' },
              ],
            },
          },
        ],
      );

      const [row] = await getVehicleReport();

      expect(row.total_km).toBe(12.5);
      expect(row.total_fuel_cost).toBe(7.5);
    });

    it('tolerates an assignment whose employee join is null or carries no mileage', async () => {
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      setAssignments(
        [],
        [
          { vehicle_id: 'v1', employees: null },
          { vehicle_id: 'v1', employees: { vehicle_mileage_daily: [] } },
        ],
      );

      const [row] = await getVehicleReport();

      expect(row.total_km).toBe(0);
      expect(row.total_fuel_cost).toBe(0);
    });

    it('re-counts the same employee mileage for every assignment row of a vehicle', async () => {
      tableResults.vehicles = { data: [FULL_VEHICLE], error: null };
      const mileage = [{ date: '2026-03-01', km_total: 100, fuel_cost: 40 }];
      setAssignments(
        [],
        [
          // Same employee, two historical assignment rows on the same vehicle.
          // Each row embeds that employee's full mileage, so it is added twice.
          { vehicle_id: 'v1', employee_id: 'e1', employees: { vehicle_mileage_daily: mileage } },
          { vehicle_id: 'v1', employee_id: 'e1', employees: { vehicle_mileage_daily: mileage } },
        ],
      );

      const [row] = await getVehicleReport();

      expect(row.total_km).toBe(200);
      expect(row.total_fuel_cost).toBe(80);
    });
  });

  describe('documents', () => {
    it('groups documents by vehicle and returns an empty array for vehicles without any', async () => {
      tableResults.vehicles = {
        data: [{ id: 'v1', plate_number: 'A' }, { id: 'v2', plate_number: 'B' }],
        error: null,
      };
      tableResults.vehicle_documents = {
        data: [
          { id: 'd1', vehicle_id: 'v1', doc_type: 'istimara', title: 'استمارة', file_path: 'p1', file_name: 'f1.pdf', created_at: '2026-03-02T00:00:00.000Z' },
          { id: 'd2', vehicle_id: 'v1', doc_type: 'insurance', title: null, file_path: 'p2', file_name: 'f2.pdf', created_at: '2026-03-01T00:00:00.000Z' },
          { id: 'd3', vehicle_id: 'ghost', doc_type: 'other', title: null, file_path: 'p3', file_name: 'f3.pdf', created_at: '2026-03-03T00:00:00.000Z' },
        ],
        error: null,
      };

      const rows = await getVehicleReport();

      expect(rows[0].documents.map((d) => d.id)).toEqual(['d1', 'd2']);
      expect(rows[0].documents[0]).toEqual({
        id: 'd1',
        doc_type: 'istimara',
        title: 'استمارة',
        file_path: 'p1',
        file_name: 'f1.pdf',
        created_at: '2026-03-02T00:00:00.000Z',
      });
      expect(rows[1].documents).toEqual([]);
    });
  });
});
