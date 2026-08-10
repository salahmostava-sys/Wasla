import { describe, expect, it } from 'vitest';
import {
  applyDailyFilters,
  buildMonthlyAggMap,
  buildMonthlyRows,
  buildOrdersMap,
  filterOrderRowsByPlatform,
  mapDailyRows,
} from './fuel.types';
import type { DailyMileageResponseRow, DailyOrderRow, Employee } from './fuel.types';

const mileageRows: DailyMileageResponseRow[] = [
  {
    id: 'mileage-1',
    employee_id: 'employee-1',
    date: '2026-07-01',
    km_total: 100,
    fuel_cost: 30,
    notes: null,
    employees: { name: 'Rider One', personal_photo_url: null },
  },
  {
    id: 'mileage-2',
    employee_id: 'employee-1',
    date: '2026-07-02',
    km_total: 80,
    fuel_cost: 20,
    notes: null,
    employees: { name: 'Rider One', personal_photo_url: null },
  },
  {
    id: 'mileage-3',
    employee_id: 'employee-2',
    date: '2026-07-01',
    km_total: 50,
    fuel_cost: 15,
    notes: null,
    employees: { name: 'Rider Two', personal_photo_url: null },
  },
];

const employees: Employee[] = [
  { id: 'employee-1', name: 'Rider One', job_title: 'Delivery rider', status: 'active' },
  { id: 'employee-2', name: 'Rider Two', job_title: 'Delivery rider', status: 'active' },
];

describe('fuel row derivation', () => {
  it('reuses raw monthly data to build the summary for the selected platform', () => {
    const platformEmployeeIds = new Set(['employee-1']);
    const aggregate = buildMonthlyAggMap(mileageRows, platformEmployeeIds);
    const orders = buildOrdersMap([
      { employee_id: 'employee-1', orders_count: 4 },
      { employee_id: 'employee-1', orders_count: 6 },
      { employee_id: 'employee-2', orders_count: 8 },
    ]);

    const rows = buildMonthlyRows(
      aggregate,
      orders,
      {
        'employee-1': {
          plate_number: 'ABC 1234',
          type: 'motorcycle',
          brand: 'Honda',
          model: '2026',
        },
      },
      employees,
      platformEmployeeIds,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      employee_id: 'employee-1',
      km_total: 180,
      fuel_cost: 50,
      orders_count: 10,
      daily_count: 2,
      vehicle: { plate_number: 'ABC 1234' },
    });
  });

  it('counts only the selected platform orders for a rider working several platforms', () => {
    const orderRows: DailyOrderRow[] = [
      { employee_id: 'employee-1', app_id: 'app-jahez', date: '2026-07-01', orders_count: 4 },
      { employee_id: 'employee-1', app_id: 'app-hunger', date: '2026-07-01', orders_count: 6 },
      { employee_id: 'employee-2', app_id: 'app-jahez', date: '2026-07-02', orders_count: 8 },
    ];

    expect(buildOrdersMap(filterOrderRowsByPlatform(orderRows, 'all'))).toEqual({
      'employee-1': 10,
      'employee-2': 8,
    });
    expect(buildOrdersMap(filterOrderRowsByPlatform(orderRows, 'app-jahez'))).toEqual({
      'employee-1': 4,
      'employee-2': 8,
    });
    expect(buildOrdersMap(filterOrderRowsByPlatform(orderRows, 'app-hunger'))).toEqual({
      'employee-1': 6,
    });
  });

  it('keeps a rider whose escape was recorded after a month they had orders in', () => {
    // نفس قاعدة تبويبي البنزين والكيلومترات: من له نشاط في الشهر المعروض يبقى فيه.
    // القاعدة المطلقة السابقة كانت تُسقطه من الملخص ومن كل الإجماليات المبنية عليه،
    // بينما بيانات بنزينه ما زالت معروضة على التبويبين الآخرين.
    const absconded: Employee[] = [
      { id: 'employee-1', name: 'Rider One', job_title: 'Delivery rider', status: 'active', sponsorship_status: 'absconded' },
    ];
    const orders = buildOrdersMap([{ employee_id: 'employee-1', orders_count: 10 }]);
    const aggregate = buildMonthlyAggMap(mileageRows, null);

    expect(buildMonthlyRows(aggregate, orders, {}, absconded, null, new Set(['employee-1']))).toHaveLength(1);
    // بلا نشاط مسجّل في الشهر تبقى قاعدة الإخفاء المعتادة سارية.
    expect(buildMonthlyRows(aggregate, orders, {}, absconded, null, new Set())).toHaveLength(0);
  });

  it('still hides administrative and inventory job titles that have orders', () => {
    const staff: Employee[] = [
      { id: 'employee-1', name: 'Warehouse Keeper', job_title: 'أمين مخزون', status: 'active' },
    ];
    const orders = buildOrdersMap([{ employee_id: 'employee-1', orders_count: 10 }]);

    expect(
      buildMonthlyRows({}, orders, {}, staff, null, new Set(['employee-1'])),
    ).toHaveLength(0);
  });

  it('filters the same daily rows locally without changing their values', () => {
    const mappedRows = mapDailyRows(mileageRows);

    expect(applyDailyFilters(mappedRows, null)).toHaveLength(3);
    expect(applyDailyFilters(mappedRows, new Set(['employee-1']))).toHaveLength(2);
    expect(applyDailyFilters(mappedRows, new Set(['employee-2']))).toEqual([
      expect.objectContaining({
        id: 'mileage-3',
        employee_id: 'employee-2',
        km_total: 50,
        fuel_cost: 15,
      }),
    ]);
    // منصة بلا مناديب مرتبطين تعني «لا شيء»، لا «كل شيء».
    expect(applyDailyFilters(mappedRows, new Set())).toEqual([]);
  });
});
