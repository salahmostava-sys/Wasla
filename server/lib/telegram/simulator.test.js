import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateRider } from './simulator.js';

test('rider simulator renders the real menu without writes or Telegram calls', async () => {
  const calls = [];
  const query = {
    select(columns) { calls.push(['select', columns]); return this; },
    eq(column, value) { calls.push(['eq', column, value]); return this; },
    async maybeSingle() {
      return { data: { id: 'e1', name: 'Rider One', preferred_language: 'en', status: 'active', telegram_notifications_enabled: true }, error: null };
    },
  };
  const client = {
    from(table) { assert.equal(table, 'employees'); return query; },
    insert() { throw new Error('simulator attempted insert'); },
    update() { throw new Error('simulator attempted update'); },
    rpc() { throw new Error('simulator attempted RPC'); },
  };

  const result = await simulateRider(client, { employeeId: 'e1', screen: 'menu' });
  assert.equal(result.read_only, true);
  assert.equal(result.locale, 'en');
  assert.match(result.text, /Rider One/u);
  assert.ok(result.keyboard.keyboard.length > 0);
  assert.deepEqual(calls[1], ['eq', 'id', 'e1']);
});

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
        return { data: { id: 'e1', name: 'Rider One', preferred_language: 'en', status: 'active', telegram_notifications_enabled: true }, error: null };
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
      const result = await simulateRider(client, { employeeId: 'e1', locale: 'en', screen });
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
