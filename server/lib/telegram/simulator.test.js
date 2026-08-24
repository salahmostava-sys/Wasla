import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateRider } from './simulator.js';

// ─── Helper ──────────────────────────────────────────────────────────────────

const TEST_UUID = '00000000-0000-4000-8000-000000000001';

function makeEmployeeClient(employee = { id: TEST_UUID, name: 'Rider One', preferred_language: 'en', status: 'active', telegram_notifications_enabled: true }) {
  const calls = [];
  const query = {
    select(columns) { calls.push(['select', columns]); return this; },
    eq(column, value) { calls.push(['eq', column, value]); return this; },
    async maybeSingle() {
      return { data: employee, error: null };
    },
  };
  const client = {
    from(table) { assert.equal(table, 'employees'); return query; },
    insert() { throw new Error('simulator attempted insert'); },
    update() { throw new Error('simulator attempted update'); },
    rpc() { throw new Error('simulator attempted RPC'); },
  };
  return { client, calls };
}

// ─── Happy path ──────────────────────────────────────────────────────────────

test('rider simulator renders the real menu without writes or Telegram calls', async () => {
  const { client, calls } = makeEmployeeClient();

  const result = await simulateRider(client, { employeeId: TEST_UUID, screen: 'menu' });
  assert.equal(result.read_only, true);
  assert.equal(result.locale, 'en');
  assert.match(result.text, /Rider One/u);
  assert.ok(result.keyboard.keyboard.length > 0);
  assert.deepEqual(calls[1], ['eq', 'id', TEST_UUID]);
});

test('rider simulator renders Arabic menu with correct locale', async () => {
  const { client } = makeEmployeeClient({
    id: '11111111-1111-1111-1111-111111111111', name: 'أحمد', preferred_language: 'ar', status: 'active', telegram_notifications_enabled: true,
  });

  const result = await simulateRider(client, { employeeId: '11111111-1111-1111-1111-111111111111', locale: 'ar', screen: 'menu' });
  assert.equal(result.read_only, true);
  assert.equal(result.locale, 'ar');
  assert.match(result.text, /أحمد/u);
});

test('rider simulator uses the correct employee when switching', async () => {
  const { client, calls } = makeEmployeeClient({
    id: '22222222-2222-2222-2222-222222222222', name: 'Second Rider', preferred_language: 'en', status: 'active', telegram_notifications_enabled: true,
  });

  const result = await simulateRider(client, { employeeId: '22222222-2222-2222-2222-222222222222', screen: 'menu' });
  assert.equal(result.employee.id, '22222222-2222-2222-2222-222222222222');
  assert.equal(result.employee.name, 'Second Rider');
  assert.deepEqual(calls[1], ['eq', 'id', '22222222-2222-2222-2222-222222222222']);
});

// ─── UUID validation guard ───────────────────────────────────────────────────

test('rider simulator rejects undefined employeeId with 400', async () => {
  const { client } = makeEmployeeClient();

  await assert.rejects(
    () => simulateRider(client, { employeeId: undefined, screen: 'menu' }),
    (error) => {
      assert.equal(error.status, 400);
      assert.match(error.message, /employee ID/iu);
      return true;
    },
  );
});

test('rider simulator rejects string "undefined" employeeId with 400', async () => {
  const { client } = makeEmployeeClient();

  await assert.rejects(
    () => simulateRider(client, { employeeId: 'undefined', screen: 'menu' }),
    (error) => {
      assert.equal(error.status, 400);
      return true;
    },
  );
});

test('rider simulator rejects malformed UUID with 400', async () => {
  const { client } = makeEmployeeClient();

  await assert.rejects(
    () => simulateRider(client, { employeeId: 'not-a-uuid', screen: 'menu' }),
    (error) => {
      assert.equal(error.status, 400);
      return true;
    },
  );
});

test('rider simulator rejects empty string employeeId with 400', async () => {
  const { client } = makeEmployeeClient();

  await assert.rejects(
    () => simulateRider(client, { employeeId: '', screen: 'menu' }),
    (error) => {
      assert.equal(error.status, 400);
      return true;
    },
  );
});

test('rider simulator rejects null employeeId with 400', async () => {
  const { client } = makeEmployeeClient();

  await assert.rejects(
    () => simulateRider(client, { employeeId: null, screen: 'menu' }),
    (error) => {
      assert.equal(error.status, 400);
      return true;
    },
  );
});

// ─── Mutation safety ─────────────────────────────────────────────────────────

const MUTATING_SIMULATION_SCREENS = [
  'check_in',
  'check_out',
  'iban',
  'name_change',
  'document_update_id',
  'attendance_fix',
  'fault',
  'salary_slip_resend',
  'campaign_response',
];

for (const screen of MUTATING_SIMULATION_SCREENS) {
  test(`rider simulator keeps ${screen} read-only with no Telegram or database mutation`, async () => {
    const mutationCounts = { insert: 0, update: 0, rpc: 0, telegram: 0 };
    const employeeQuery = {
      select() { return this; },
      eq() { return this; },
      insert() { mutationCounts.insert += 1; throw new Error('simulator attempted insert'); },
      update() { mutationCounts.update += 1; throw new Error('simulator attempted update'); },
      async maybeSingle() {
        return { data: { id: TEST_UUID, name: 'Rider One', preferred_language: 'en', status: 'active', telegram_notifications_enabled: true }, error: null };
      },
    };
    const client = {
      from(table) { assert.equal(table, 'employees'); return employeeQuery; },
      rpc() { mutationCounts.rpc += 1; throw new Error('simulator attempted mutation RPC'); },
    };
    const originalFetch = global.fetch;
    global.fetch = async () => {
      mutationCounts.telegram += 1;
      throw new Error('simulator attempted Telegram HTTP call');
    };
    try {
      const result = await simulateRider(client, { employeeId: TEST_UUID, locale: 'en', screen });
      assert.equal(result.simulated, true);
      assert.equal(result.read_only, true);
      assert.equal(result.screen, screen);
      assert.match(result.text, /Simulation/u);
      assert.deepEqual(mutationCounts, { insert: 0, update: 0, rpc: 0, telegram: 0 });
    } finally {
      global.fetch = originalFetch;
    }
  });
}
