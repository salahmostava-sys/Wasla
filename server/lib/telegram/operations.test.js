import test from 'node:test';
import assert from 'node:assert/strict';

import { TELEGRAM_BOT_ROLE_OPERATIONS, TELEGRAM_BOT_ROLE_RIDER } from './core/botRoles.js';
import { handleOperationsUpdate, parseOperationsIntent } from './operations.js';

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
