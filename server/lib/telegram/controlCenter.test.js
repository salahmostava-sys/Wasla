import test from 'node:test';
import assert from 'node:assert/strict';

import { readDeliveryDetails, readDeliveryHistory, retryDelivery, sendTestToMe, executeControlCenterAction } from './controlCenter.js';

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

// ─── delivery settlement reads the Telegram envelope ──────────────────────────

function settlementClient(settleCalls) {
  const failedDelivery = {
    id: 'delivery-settle', bot_role: 'operations', recipient_type: 'operations_group',
    telegram_chat_id: '-1001', message_category: 'operations_alert', delivery_source: 'operations_alert',
    safe_preview_text: 'Safe alert preview', status: 'failed', attempt_count: 1,
  };
  return {
    from(table) {
      if (table === 'telegram_delivery_log') {
        const builder = { select() { return builder; }, eq() { return builder; }, maybeSingle: async () => ({ data: failedDelivery, error: null }) };
        return builder;
      }
      if (table === 'telegram_actor_mappings') {
        const builder = {
          select() { return builder; }, eq() { return builder; },
          maybeSingle: async () => ({ data: { telegram_user_id: '700001', operations_enabled: true, is_active: true, verified_at: '2026-08-01T00:00:00.000Z' }, error: null }),
        };
        return builder;
      }
      if (table === 'admin_action_log') return { insert: async () => ({ error: null }) };
      throw new Error(`Unexpected table ${table}`);
    },
    async rpc(name, args) {
      if (name === 'begin_telegram_delivery_attempt') return { data: 2, error: null };
      if (name === 'settle_telegram_delivery_attempt') { settleCalls.push(args); return { data: true, error: null }; }
      throw new Error(`Unexpected RPC ${name}`);
    },
  };
}

async function withFetch(fetchImpl, run) {
  const originalFetch = global.fetch;
  global.fetch = fetchImpl;
  try { return await run(); } finally { global.fetch = originalFetch; }
}

const retryContext = { actorUserId: 'admin-1', registry: [{ role: 'operations', token: 'TEST_TOKEN' }] };

test('retry records the Telegram message id from envelope.result', async () => {
  const settleCalls = [];
  const result = await withFetch(
    async () => ({ ok: true, json: async () => ({ ok: true, result: { message_id: 22 } }) }),
    () => retryDelivery(settlementClient(settleCalls), { delivery_id: 'delivery-settle' }, retryContext),
  );
  assert.equal(result.messageId, 22);
  assert.equal(settleCalls.length, 1);
  assert.equal(settleCalls[0].p_status, 'sent');
  assert.equal(settleCalls[0].p_telegram_message_id, 22);
});

test('a retry Telegram rejected is settled as failed, never as sent', async () => {
  const settleCalls = [];
  await assert.rejects(() => withFetch(
    async () => ({ ok: false, json: async () => ({ ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }) }),
    () => retryDelivery(settlementClient(settleCalls), { delivery_id: 'delivery-settle' }, retryContext),
  ));
  assert.equal(settleCalls.length, 1);
  assert.equal(settleCalls[0].p_status, 'failed');
  assert.equal(settleCalls[0].p_telegram_message_id, null);
  assert.match(settleCalls[0].p_error_code, /^telegram_rejected/u);
});

test('a test message Telegram rejected is settled as failed, never as sent', async () => {
  const settleCalls = [];
  const client = settlementClient(settleCalls);
  const baseFrom = client.from.bind(client);
  client.from = (table) => {
    if (table !== 'telegram_delivery_log') return baseFrom(table);
    return {
      insert(row) {
        return { select() { return { single: async () => ({ data: { id: 'delivery-test', ...row }, error: null }) }; } };
      },
    };
  };
  await assert.rejects(() => withFetch(
    async () => ({ ok: true, json: async () => ({ ok: false, error_code: 400, description: 'Bad Request: chat not found' }) }),
    () => sendTestToMe(client, { message_type: 'operations_alert', locale: 'en' }, retryContext),
  ));
  assert.equal(settleCalls.length, 1);
  assert.equal(settleCalls[0].p_status, 'failed');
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
      if (table === 'profiles') {
        return {
          select() { return this; },
          eq() { return this; },
          maybeSingle() { return Promise.resolve({ data: { is_active: true, is_super_admin: true }, error: null }); },
        };
      }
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

test('actor_link_create refuses with 403 when the target is not the authenticated user', async () => {
  const adminClient = { from() { throw new Error('must not reach database'); } };
  const request = {
    action: 'actor_link_create', user_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    roles: ['executive'], executive_domains: ['executive.finance.payroll'],
  };
  await assert.rejects(
    () => executeControlCenterAction(adminClient, request, { actorUserId: 'admin-1', registry: [] }),
    (error) => error.status === 403,
  );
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

test('executeControlCenterAction ignores prototype keys instead of treating them as runners', async () => {
  for (const action of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    assert.equal(await executeControlCenterAction({}, { action }, {}), null, action);
  }
});

test('readDeliveryHistory blocks salary_slip_delivery_id oracle and redacts payroll_summary for non-payroll viewers', async () => {
  await assert.rejects(
    () => readDeliveryHistory(historyClient(), { page: 1, page_size: 25, salary_slip_delivery_id: 's1' }, { canViewPayroll: false }),
    (error) => error.status === 403,
  );
  const payrollSummary = { ...salaryDelivery, message_category: 'payroll_summary', safe_preview_text: 'Salary slip — 2026-07' };
  const summaryClient = {
    from() {
      const builder = {
        select() { return builder; }, eq() { return builder; }, not() { return builder; },
        order() { return builder; },
        range: () => Promise.resolve({ data: [payrollSummary], count: 1, error: null }),
      };
      return builder;
    },
  };
  const result = await readDeliveryHistory(summaryClient, { page: 1, page_size: 25 }, { canViewPayroll: false });
  assert.equal(result.rows[0].employee_id, null);
  assert.equal(result.rows[0].safe_preview_text, 'Payroll summary');
});

test('retryDelivery refuses truncated preview ending with ellipsis', async () => {
  const truncated = {
    id: 'delivery-trunc', bot_role: 'operations', recipient_type: 'operations_group',
    telegram_chat_id: '-1001', message_category: 'operations_alert', delivery_source: 'operations_alert',
    safe_preview_text: 'Long text truncated…', status: 'failed', attempt_count: 1,
  };
  const client = {
    from() {
      const builder = { select() { return builder; }, eq() { return builder; }, maybeSingle: () => Promise.resolve({ data: truncated, error: null }) };
      return builder;
    },
  };
  await assert.rejects(
    () => retryDelivery(client, { delivery_id: 'delivery-trunc' }, retryContext),
    (error) => error.status === 409,
  );
});

test('actor_mapping_update refuses non-admin caller and protects Super Admin targets', async () => {
  const mappingRow = { id: 'map-1', user_id: 'super-1', executive_enabled: true, executive_domains: [] };
  const makeAdminClient = ({ callerSuper = false, callerRoles = ['operations'], targetSuper = true, targetRoles = ['admin'] }) => ({
    from(table) {
      const filters = {};
      const builder = {
        select() { return builder; },
        eq(c, v) { filters[c] = v; return builder; },
        maybeSingle() {
          if (table === 'telegram_actor_mappings') return Promise.resolve({ data: mappingRow, error: null });
          if (table === 'profiles') {
            return Promise.resolve({ data: { is_super_admin: filters.id === 'caller-1' ? callerSuper : targetSuper }, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
        then(resolve) {
          if (table === 'user_roles') {
            const roles = filters.user_id === 'caller-1' ? callerRoles : targetRoles;
            resolve({ data: roles.map((role) => ({ role })), error: null });
          } else {
            resolve({ data: [], error: null });
          }
        },
      };
      return builder;
    },
  });
  const req = {
    action: 'actor_mapping_update', mapping_id: 'map-1',
    operations_enabled: false, executive_enabled: false, executive_domains: [], is_active: false,
  };
  // Non-admin with settings.can_edit cannot modify actor mappings.
  await assert.rejects(
    () => executeControlCenterAction(makeAdminClient({ callerRoles: ['operations'] }), req, { actorUserId: 'caller-1' }),
    (error) => error.status === 403,
  );
  // Regular admin cannot disable a Super Admin's mapping.
  await assert.rejects(
    () => executeControlCenterAction(makeAdminClient({ callerRoles: ['admin'], targetSuper: true }), req, { actorUserId: 'caller-1' }),
    (error) => error.status === 403,
  );
});
