import test from 'node:test';
import assert from 'node:assert/strict';

import { TELEGRAM_BOT_ROLE_OPERATIONS, TELEGRAM_BOT_ROLE_RIDER } from './core/botRoles.js';
import { handleOperationsUpdate, parseOperationsIntent, readOperationsData } from './operations.js';

const bot = { role: TELEGRAM_BOT_ROLE_OPERATIONS, token: 'server-only' };
const settings = { operations_group_id: '-10042', group_language_mode: 'bilingual' };
const update = {
  update_id: 17,
  message: {
    message_id: 8,
    chat: { id: -10042, type: 'supergroup' },
    from: { id: 7001, language_code: 'en' },
    text: '/orders',
  },
};

function actor(overrides = {}) {
  return {
    userId: '11111111-1111-4111-8111-111111111111',
    isActive: true,
    capabilities: ['operations.orders.summary'],
    ...overrides,
  };
}

test('operations intent is allowlisted and IBAN has its own capability', () => {
  assert.equal(parseOperationsIntent('/orders').capability, 'operations.orders.summary');
  assert.equal(parseOperationsIntent('/iban').capability, 'operations.requests.iban.review');
  assert.equal(parseOperationsIntent('/salary'), null);
  assert.equal(parseOperationsIntent('select * from employees'), null);
});

for (const scenario of [
  { name: 'wrong bot', bot: { role: TELEGRAM_BOT_ROLE_RIDER }, reason: 'wrong_bot_role' },
  { name: 'wrong group', update: { ...update, message: { ...update.message, chat: { id: -999, type: 'supergroup' } } }, reason: 'chat_not_operations_group' },
  { name: 'unmapped sender', resolve: async () => null, reason: 'sender_not_wasla_user' },
  { name: 'inactive Wasla user', resolve: async () => actor({ isActive: false }), reason: 'wasla_user_inactive' },
  { name: 'missing capability', resolve: async () => actor({ capabilities: [] }), reason: 'missing_operations_permission' },
]) {
  test(`operations runtime rejects ${scenario.name}`, async () => {
    const result = await handleOperationsUpdate({
      bot: scenario.bot ?? bot,
      settings,
      update: scenario.update ?? update,
      resolveActor: scenario.resolve ?? (async () => actor()),
      readData: async () => ({ text: 'never' }),
      deliver: async () => assert.fail('must not deliver'),
    });
    assert.equal(result.denied, true);
    assert.equal(result.reason, scenario.reason);
  });
}

test('authorized operations action returns a bilingual safe response', async () => {
  const deliveries = [];
  const result = await handleOperationsUpdate({
    bot,
    settings,
    update,
    resolveActor: async () => actor(),
    readData: async (_intent, context) => ({ ar: `طلبات: ${context.actor.userId}`, en: 'Orders: 42' }),
    deliver: async (delivery) => deliveries.push(delivery),
  });

  assert.equal(result.handled, true);
  assert.equal(result.capability, 'operations.orders.summary');
  assert.equal(deliveries.length, 1);
  assert.match(deliveries[0].text, /طلبات/u);
  assert.match(deliveries[0].text, /Orders: 42/u);
});

const RIDER = {
  id: '33333333-3333-4333-8333-333333333333', name: 'سالم', name_en: 'Salem', national_id: '2456789012',
  phone: '0501234567', status: 'active', city: 'الرياض', telegram_chat_id: '6325368626', telegram_username: 'salem',
};

/** Admin client for the employee intent: `canEditEmployees` is the actor's explicit employees.can_edit row. */
function employeeClient({ canEditEmployees }) {
  return {
    from(table) {
      const filters = {};
      const query = {
        select() { return query; },
        eq(column, value) { filters[column] = value; return query; },
        or() { return query; },
        is() { return query; },
        order() { return query; },
        limit() { return Promise.resolve({ data: [RIDER], error: null }); },
        maybeSingle() {
          if (table === 'profiles') return Promise.resolve({ data: { is_active: true, is_super_admin: false }, error: null });
          if (table === 'user_permissions') {
            return Promise.resolve({ data: { can_view: true, can_edit: canEditEmployees }, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
      };
      return query;
    },
    rpc() { return Promise.resolve({ data: [], error: null }); },
  };
}

const employeeActor = { actor: { userId: '11111111-1111-4111-8111-111111111111' } };

test('employee intent shows national id and phone only with the sensitive-data permission', async () => {
  const intent = { action: 'employee', query: 'سالم' };
  const withPermission = await readOperationsData(employeeClient({ canEditEmployees: true }), intent, employeeActor);
  assert.match(withPermission.ar, /2456789012/u);
  assert.match(withPermission.ar, /0501234567/u);

  const without = await readOperationsData(employeeClient({ canEditEmployees: false }), intent, employeeActor);
  assert.doesNotMatch(without.ar, /2456789012|0501234567/u);
});

test('employee intent answers a digits-only query as not found without the sensitive-data permission', async () => {
  const intent = { action: 'employee', query: '0501234567' };
  const without = await readOperationsData(employeeClient({ canEditEmployees: false }), intent, employeeActor);
  assert.equal(without.ar, 'No employee found: 0501234567');
  const withPermission = await readOperationsData(employeeClient({ canEditEmployees: true }), intent, employeeActor);
  assert.match(withPermission.ar, /سالم/u);
});

test('employee intent hides identifiers when the actor is missing', async () => {
  const result = await readOperationsData(employeeClient({ canEditEmployees: true }), { action: 'employee', query: 'سالم' });
  assert.doesNotMatch(result.ar, /2456789012|0501234567/u);
});
