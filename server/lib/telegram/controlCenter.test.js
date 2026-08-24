import test from 'node:test';
import assert from 'node:assert/strict';

import { readDeliveryDetails, readDeliveryHistory, retryDelivery, executeControlCenterAction } from './controlCenter.js';

const salaryDelivery = {
  id: 'delivery-1', bot_role: 'rider', recipient_type: 'rider', employee_id: 'employee-1',
  salary_slip_delivery_id: 'salary-delivery-1', message_category: 'salary_slip', delivery_source: 'salary_slip',
  safe_preview_text: 'Salary slip — 2026-07', status: 'sent', attempt_count: 1,
};

function historyClient(orderCalls = []) {
  return {
    from(table) {
      if (table === 'telegram_delivery_log') {
        const builder = {
          select() { return builder; }, eq() { return builder; }, gte() { return builder; }, lt() { return builder; },
          order(column, options) { orderCalls.push([column, options]); return builder; },
          range: async () => ({ data: [salaryDelivery], count: 1, error: null }),
          maybeSingle: async () => ({ data: salaryDelivery, error: null }),
        };
        return builder;
      }
      if (table === 'telegram_delivery_attempts') {
        const builder = { select() { return builder; }, eq() { return builder; }, order: async () => ({ data: [], error: null }) };
        return builder;
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };
}

test('generic Outbox history redacts salary identity and never exposes salary figures', async () => {
  const orderCalls = [];
  const result = await readDeliveryHistory(historyClient(orderCalls), { page: 1, page_size: 25 }, { canViewPayroll: false });
  assert.equal(result.rows[0].employee_id, null);
  assert.equal(result.rows[0].salary_slip_delivery_id, null);
  assert.equal(result.rows[0].safe_preview_text, 'Salary slip');
  assert.doesNotMatch(JSON.stringify(result.rows[0]), /salary_amount|net_salary|gross_salary|12,?345/iu);
  assert.deepEqual(orderCalls, [
    ['created_at', { ascending: false }],
    ['id', { ascending: false }],
  ]);
});

test('authorized Payroll details retain only the safe document label and period', async () => {
  const result = await readDeliveryDetails(historyClient(), { delivery_id: 'delivery-1' }, { canViewPayroll: true });
  assert.equal(result.delivery.safe_preview_text, 'Salary slip — 2026-07');
  assert.doesNotMatch(JSON.stringify(result.delivery), /salary_amount|net_salary|gross_salary|12,?345/iu);
});

test('retry records the initiating Wasla actor without copying message content or secrets into audit metadata', async () => {
  const auditRows = [];
  const failedDelivery = {
    id: 'delivery-retry', bot_role: 'operations', recipient_type: 'operations_group',
    telegram_chat_id: '-1001', message_category: 'operations_alert', delivery_source: 'operations_alert',
    safe_preview_text: 'Safe alert preview', status: 'failed', attempt_count: 1,
  };
  const client = {
    from(table) {
      if (table === 'telegram_delivery_log') {
        const builder = { select() { return builder; }, eq() { return builder; }, maybeSingle: async () => ({ data: failedDelivery, error: null }) };
        return builder;
      }
      if (table === 'admin_action_log') {
        return { insert: async (payload) => { auditRows.push(payload); return { error: null }; } };
      }
      throw new Error(`Unexpected table ${table}`);
    },
    async rpc(name) {
      if (name === 'begin_telegram_delivery_attempt') return { data: 2, error: null };
      if (name === 'settle_telegram_delivery_attempt') return { data: true, error: null };
      throw new Error(`Unexpected RPC ${name}`);
    },
  };
  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => ({ ok: true, result: { message_id: 22 } }) });
  try {
    await retryDelivery(client, { delivery_id: failedDelivery.id }, {
      actorUserId: 'admin-1',
      registry: [{ role: 'operations', token: 'TEST_TOKEN' }],
    });
  } finally {
    global.fetch = originalFetch;
  }

  assert.deepEqual(auditRows, [{
    user_id: 'admin-1', action: 'telegram_delivery_retry_invoked',
    table_name: 'telegram_delivery_log', record_id: failedDelivery.id,
    meta: { bot_role: 'operations', delivery_source: 'operations_alert' },
  }]);
  assert.doesNotMatch(JSON.stringify(auditRows), /Safe alert preview|TEST_TOKEN|bot_token|webhook/iu);
});

// ─── rider_simulator dispatch: snake_case → camelCase mapping ────────────────

test('executeControlCenterAction passes snake_case employee_id to simulateRider correctly', async () => {
  const VALID_UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const receivedQueries = [];

  const employeeQuery = {
    select() { return this; },
    eq(col, val) { receivedQueries.push([col, val]); return this; },
    async maybeSingle() {
      return {
        data: {
          id: VALID_UUID, name: 'Integration Test Rider',
          preferred_language: 'ar', status: 'active', telegram_notifications_enabled: true,
        },
        error: null,
      };
    },
  };
  const adminClient = {
    from(table) {
      assert.equal(table, 'employees');
      return employeeQuery;
    },
    insert() { throw new Error('unexpected insert'); },
    update() { throw new Error('unexpected update'); },
    rpc() { throw new Error('unexpected RPC'); },
  };

  // This is the exact shape the HTTP validation produces — snake_case employee_id.
  const request = { action: 'rider_simulator', employee_id: VALID_UUID, screen: 'menu' };
  const context = { actorUserId: 'admin-1', registry: {}, allowedRequestTypes: [] };

  const result = await executeControlCenterAction(adminClient, request, context);

  // The Supabase query must have received the real UUID, not undefined.
  assert.ok(result, 'executeControlCenterAction returned a result');
  assert.equal(result.simulated, true);
  assert.equal(result.read_only, true);
  assert.equal(result.employee.id, VALID_UUID);
  assert.deepEqual(receivedQueries[0], ['id', VALID_UUID]);
});

test('executeControlCenterAction rejects rider_simulator with undefined employee_id', async () => {
  const adminClient = {
    from() { throw new Error('should not reach database'); },
  };

  const request = { action: 'rider_simulator', employee_id: undefined, screen: 'menu' };
  const context = { actorUserId: 'admin-1', registry: {}, allowedRequestTypes: [] };

  await assert.rejects(
    () => executeControlCenterAction(adminClient, request, context),
    (error) => {
      assert.equal(error.status, 400);
      assert.match(error.message, /employee ID/iu);
      return true;
    },
  );
});
