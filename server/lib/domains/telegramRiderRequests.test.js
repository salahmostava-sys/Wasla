import test from 'node:test';
import assert from 'node:assert/strict';
import { getRiderRequests } from './telegram.js';

function resultBuilder(result) {
  const builder = {
    select: () => builder,
    eq: () => builder,
    in: () => builder,
    order: () => builder,
    limit: async () => result,
    then: (resolve) => resolve(result),
  };
  return builder;
}

test('loads rider requests without depending on PostgREST relationship constraint names', async () => {
  const calls = [];
  const client = {
    from(table) {
      return {
        select(columns) {
          calls.push({ table, columns });
          assert.doesNotMatch(columns, /telegram_rider_requests_.*_fkey/);
          if (table === 'telegram_rider_requests') {
            return resultBuilder({ data: [{ id: 'r1', employee_id: 'e1', vehicle_id: 'v1', status: 'pending', created_at: '2026-08-12' }], error: null });
          }
          if (table === 'employees') return resultBuilder({ data: [{ id: 'e1', name: 'أحمد', phone_number: '050', telegram_username: 'ahmed' }], error: null });
          if (table === 'vehicles') return resultBuilder({ data: [{ id: 'v1', plate_number: '9258', plate_number_en: '9258' }], error: null });
          throw new Error(`Unexpected table: ${table}`);
        },
      };
    },
  };

  const rows = await getRiderRequests(client, 'pending');

  assert.equal(rows[0].employees.name, 'أحمد');
  assert.equal(rows[0].vehicles.plate_number, '9258');
  assert.deepEqual(calls.map(({ table }) => table), ['telegram_rider_requests', 'employees', 'vehicles']);
});
