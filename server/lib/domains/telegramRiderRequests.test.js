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

const ATTENDANCE_TYPES = ['check_in', 'check_out', 'attendance_correction'];
const ALL_TYPES = [...ATTENDANCE_TYPES, 'vehicle_fault', 'iban_update'];

/** Records every filter the query builder was asked for, so the test can assert
 *  that request-type scoping happened in the QUERY and not after the fact. */
function recordingClient(rows) {
  const calls = [];
  const filters = { in: [], eq: [] };
  const client = {
    from(table) {
      return {
        select(columns) {
          calls.push({ table, columns });
          assert.doesNotMatch(columns, /telegram_rider_requests_.*_fkey/);
          const result = table === 'telegram_rider_requests'
            ? { data: rows, error: null }
            : table === 'employees'
              ? { data: [{ id: 'e1', name: 'أحمد', phone_number: '050', telegram_username: 'ahmed' }], error: null }
              : { data: [{ id: 'v1', plate_number: '9258', plate_number_en: '9258' }], error: null };
          const builder = {
            select: () => builder,
            in: (column, values) => { filters.in.push({ table, column, values }); return builder; },
            eq: (column, value) => { filters.eq.push({ table, column, value }); return builder; },
            order: () => builder,
            limit: async () => result,
            then: (resolve) => resolve(result),
          };
          return builder;
        },
      };
    },
  };
  return { client, calls, filters };
}

const REQUEST_ROW = { id: 'r1', employee_id: 'e1', vehicle_id: 'v1', request_type: 'check_in', status: 'pending', created_at: '2026-08-12' };

test('loads rider requests without depending on PostgREST relationship constraint names', async () => {
  const { client, calls } = recordingClient([REQUEST_ROW]);

  const rows = await getRiderRequests(client, 'pending', ALL_TYPES);

  assert.equal(rows[0].employees.name, 'أحمد');
  assert.equal(rows[0].vehicles.plate_number, '9258');
  assert.deepEqual(calls.map(({ table }) => table), ['telegram_rider_requests', 'employees', 'vehicles']);
});

test('restricts rider requests to the caller\'s authorized types in the QUERY, not after fetching', async () => {
  // The distinction matters: filtering the response in JS would still have pulled
  // the IBAN row (and its new_iban) out of the database and into this process.
  const { client, filters } = recordingClient([REQUEST_ROW]);

  await getRiderRequests(client, 'pending', ATTENDANCE_TYPES);

  const typeFilter = filters.in.find((f) => f.table === 'telegram_rider_requests' && f.column === 'request_type');
  assert.ok(typeFilter, 'request_type must be constrained server-side with .in()');
  assert.deepEqual(typeFilter.values, ATTENDANCE_TYPES);
  assert.ok(!typeFilter.values.includes('iban_update'), 'attendance scope must never include iban_update');
});

test('refuses to list rider requests when the caller has no authorized types', async () => {
  const { client } = recordingClient([REQUEST_ROW]);

  for (const empty of [[], null, undefined]) {
    await assert.rejects(
      () => getRiderRequests(client, 'pending', empty),
      /permission/i,
      `an empty authorization set must fail closed (got ${JSON.stringify(empty)})`,
    );
  }
});
