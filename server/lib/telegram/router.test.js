/**
 * Trusted role routing end to end (§6, §31), and the backward-compatibility
 * guarantee that the existing rider webhook keeps working (§5).
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTelegramBotRegistry, deriveWebhookSecret, findBotByRole } from './core/botRegistry.js';
import { TelegramDeniedError } from './core/denyPolicy.js';
import { TelegramAuthorizationError } from './core/authorization.js';
import {
  refusalText,
  routeTelegramUpdate,
  updateCallbackData,
  updateChatId,
  updateCommandText,
  updateSender,
} from './router.js';

const SERVICE_ROLE_KEY = 'service-role-key-for-tests';
const RIDER_TOKEN = '111111111:AAErider_token_value_for_tests_xxxx';
const OPERATIONS_TOKEN = '222222222:AAEoperations_token_value_tests_yy';
const EXECUTIVE_TOKEN = '333333333:AAEexecutive_token_value_tests_zzz';

const registryOf = (settings) => buildTelegramBotRegistry({
  settings, serviceRoleKey: SERVICE_ROLE_KEY, env: {},
});

const ALL_THREE = {
  bot_token: RIDER_TOKEN,
  operations_bot_token: OPERATIONS_TOKEN,
  executive_bot_token: EXECUTIVE_TOKEN,
  operations_group_id: -100123,
};

const privateUpdate = (text) => ({
  update_id: 1,
  message: {
    message_id: 10,
    chat: { id: 123456789, type: 'private' },
    from: { id: 123456789, username: 'ahmed_rider', language_code: 'ar-SA' },
    text,
  },
});

const groupUpdate = (text, chatId = -100123) => ({
  update_id: 2,
  message: {
    message_id: 11,
    chat: { id: chatId, type: 'supergroup' },
    from: { id: 555, username: 'dispatcher' },
    text,
  },
});

const callbackUpdate = (data, chatId = -100123) => ({
  update_id: 3,
  callback_query: {
    id: 'cb-1',
    data,
    from: { id: 555, username: 'dispatcher' },
    message: { message_id: 12, chat: { id: chatId, type: 'supergroup' }, from: { id: 999, is_bot: true } },
  },
});

// ── Update field extraction ──────────────────────────────────────────────────

test('a callback query attributes the sender to the human, not the posting bot', () => {
  // message.from on a callback is the bot that posted the keyboard. Reading it as
  // the actor would make every button press look like it came from the bot itself,
  // and an authorization check on "the bot" passes trivially.
  const update = callbackUpdate('ops:riders');
  assert.equal(updateSender(update).id, 555);
  assert.notEqual(updateSender(update).id, 999);
  assert.equal(updateChatId(update), '-100123');
  assert.equal(updateCallbackData(update), 'ops:riders');
});

test('command text is read from text, caption, or neither', () => {
  assert.equal(updateCommandText(privateUpdate('/orders 2026-07-31')), '/orders 2026-07-31');
  assert.equal(updateCommandText({ update_id: 4, message: { message_id: 1, chat: { id: 1, type: 'private' }, caption: '/fault brakes' } }), '/fault brakes');
  assert.equal(updateCommandText(callbackUpdate('x')), '');
  assert.equal(updateCallbackData(privateUpdate('/orders')), null);
});

// ── Routing by resolved bot ──────────────────────────────────────────────────

test('a rider bot update reaches the rider handler and nothing else', async () => {
  const registry = registryOf(ALL_THREE);
  const called = [];
  const outcome = await routeTelegramUpdate({
    bot: findBotByRole(registry, 'rider'),
    settings: ALL_THREE,
    update: privateUpdate('/orders'),
    handlers: {
      rider: () => { called.push('rider'); return { handled: true }; },
      operations: () => { called.push('operations'); return { handled: true }; },
      executive: () => { called.push('executive'); return { handled: true }; },
    },
  });
  assert.deepEqual(called, ['rider']);
  assert.equal(outcome.handled, true);
});

test('an operations bot update reaches the operations handler and nothing else', async () => {
  const registry = registryOf(ALL_THREE);
  const called = [];
  await routeTelegramUpdate({
    bot: findBotByRole(registry, 'operations'),
    settings: ALL_THREE,
    update: groupUpdate('/stats'),
    handlers: {
      rider: () => { called.push('rider'); return { handled: true }; },
      operations: () => { called.push('operations'); return { handled: true }; },
    },
  });
  assert.deepEqual(called, ['operations']);
});

test('an executive bot update reaches the executive handler and nothing else', async () => {
  const registry = registryOf(ALL_THREE);
  const called = [];
  await routeTelegramUpdate({
    bot: findBotByRole(registry, 'executive'),
    settings: ALL_THREE,
    update: privateUpdate('/dashboard'),
    handlers: {
      rider: () => { called.push('rider'); return { handled: true }; },
      executive: () => { called.push('executive'); return { handled: true }; },
    },
  });
  assert.deepEqual(called, ['executive']);
});

test('the request body cannot redirect an update to another role', async () => {
  const registry = registryOf(ALL_THREE);
  const called = [];
  const handlers = {
    rider: () => { called.push('rider'); return { handled: true }; },
    operations: () => { called.push('operations'); return { handled: true }; },
    executive: () => { called.push('executive'); return { handled: true }; },
  };
  // Every field an attacker controls, all set to 'executive' at once.
  const hostile = {
    ...privateUpdate('/dashboard'),
    bot_role: 'executive',
    role: 'executive',
    bot: { role: 'executive' },
    settings: { operations_group_id: 123456789 },
  };
  await routeTelegramUpdate({
    bot: findBotByRole(registry, 'rider'),
    settings: ALL_THREE,
    update: hostile,
    handlers,
  });
  assert.deepEqual(called, ['rider'], 'the resolved bot decides, not the body');
});

test('callback data cannot redirect an update to another role', async () => {
  const registry = registryOf(ALL_THREE);
  const called = [];
  await routeTelegramUpdate({
    bot: findBotByRole(registry, 'rider'),
    settings: ALL_THREE,
    update: {
      update_id: 5,
      callback_query: {
        id: 'cb',
        data: 'executive:finance:payroll',
        from: { id: 1 },
        message: { message_id: 1, chat: { id: 1, type: 'private' } },
      },
    },
    handlers: {
      rider: () => { called.push('rider'); return { handled: true }; },
      executive: () => { called.push('executive'); return { handled: true }; },
    },
  });
  assert.deepEqual(called, ['rider']);
});

// ── Chat scope ───────────────────────────────────────────────────────────────

test('the operations bot ignores a private chat', async () => {
  const registry = registryOf(ALL_THREE);
  let called = false;
  const outcome = await routeTelegramUpdate({
    bot: findBotByRole(registry, 'operations'),
    settings: ALL_THREE,
    update: privateUpdate('/stats'),
    handlers: { rider: () => ({}), operations: () => { called = true; return {}; } },
  });
  assert.equal(called, false);
  assert.equal(outcome.ignored, true);
  assert.equal(outcome.reason, 'chat_type_not_allowed');
});

test('the executive bot ignores a group chat', async () => {
  const registry = registryOf(ALL_THREE);
  let called = false;
  const outcome = await routeTelegramUpdate({
    bot: findBotByRole(registry, 'executive'),
    settings: ALL_THREE,
    update: groupUpdate('/dashboard'),
    handlers: { rider: () => ({}), executive: () => { called = true; return {}; } },
  });
  assert.equal(called, false);
  assert.equal(outcome.reason, 'chat_type_not_allowed');
});

test('an update with no message is ignored', async () => {
  const outcome = await routeTelegramUpdate({
    bot: findBotByRole(registryOf(ALL_THREE), 'rider'),
    settings: ALL_THREE,
    update: { update_id: 9 },
    handlers: { rider: () => ({ handled: true }) },
  });
  assert.equal(outcome.ignored, true);
  assert.equal(outcome.reason, 'no_message');
});

// ── Backward compatibility ───────────────────────────────────────────────────

test('the existing rider webhook still works while it is the only configured bot', async () => {
  // The §5 guarantee. Only bot_token is set — today's production shape — and the
  // secret Telegram already holds still resolves to the rider bot.
  const registry = registryOf({ bot_token: RIDER_TOKEN, admin_group_id: -100777 });
  const bot = registry.find((entry) => entry.webhookSecret === deriveWebhookSecret(RIDER_TOKEN, SERVICE_ROLE_KEY));
  assert.equal(bot.role, 'rider');

  const received = [];
  await routeTelegramUpdate({
    bot,
    settings: { bot_token: RIDER_TOKEN, admin_group_id: -100777 },
    update: privateUpdate('/orders'),
    handlers: { rider: (context) => { received.push(context); return { handled: true }; } },
  });
  assert.equal(received.length, 1);
  assert.equal(received[0].bot.role, 'rider');
});

test('the legacy admin group on the rider token keeps working', async () => {
  // Today the operations group runs on the rider bot. Until an operations bot is
  // configured, group updates on that token must still reach the rider pipeline —
  // which is where the /find, /stats and approve-button handling lives.
  const settings = { bot_token: RIDER_TOKEN, admin_group_id: -100777 };
  const bot = findBotByRole(registryOf(settings), 'rider');
  assert.equal(bot.legacyCombinedSurfaces, true);

  const called = [];
  for (const update of [groupUpdate('/stats', -100777), callbackUpdate('req:approve:abc', -100777)]) {
    // eslint-disable-next-line no-await-in-loop -- sequential by intent; order is asserted
    await routeTelegramUpdate({
      bot, settings, update, handlers: { rider: () => { called.push(update.update_id); return { handled: true }; } },
    });
  }
  assert.deepEqual(called, [2, 3], 'both group surfaces still reach the rider pipeline');
});

test('configuring an operations bot takes the group off the rider bot', async () => {
  const settings = { ...ALL_THREE, admin_group_id: -100777 };
  const bot = findBotByRole(registryOf(settings), 'rider');
  let called = false;
  const outcome = await routeTelegramUpdate({
    bot, settings, update: groupUpdate('/stats', -100777),
    handlers: { rider: () => { called = true; return {}; } },
  });
  assert.equal(called, false);
  assert.equal(outcome.reason, 'chat_type_not_allowed');
});

test('the rider handler is required', async () => {
  await assert.rejects(
    () => routeTelegramUpdate({
      bot: findBotByRole(registryOf(ALL_THREE), 'rider'),
      settings: ALL_THREE,
      update: privateUpdate('/orders'),
      handlers: {},
    }),
    TypeError,
  );
});

test('routing without a resolved bot is a programming error, not a default role', async () => {
  await assert.rejects(
    () => routeTelegramUpdate({ bot: null, settings: ALL_THREE, update: privateUpdate('/x'), handlers: {} }),
    TypeError,
  );
});

// ── Payroll deny at the routing layer ────────────────────────────────────────

test('a payroll command in the operations group is denied before any handler runs', async () => {
  const registry = registryOf(ALL_THREE);
  const bot = findBotByRole(registry, 'operations');
  for (const text of ['/salary', '/payroll', 'كشف رواتب', '/base_salary']) {
    let called = false;
    // eslint-disable-next-line no-await-in-loop -- one assertion per input
    const outcome = await routeTelegramUpdate({
      bot, settings: ALL_THREE, update: groupUpdate(text),
      handlers: { rider: () => ({}), operations: () => { called = true; return {}; } },
    });
    assert.equal(called, false, `${text} must not reach the operations handler`);
    assert.equal(outcome.denied, true, text);
    assert.equal(outcome.reason, 'payroll_denied', text);
  }
});

test('a crafted payroll callback in the operations group is denied', async () => {
  const bot = findBotByRole(registryOf(ALL_THREE), 'operations');
  let called = false;
  const outcome = await routeTelegramUpdate({
    bot, settings: ALL_THREE, update: callbackUpdate('finance:salary:list'),
    handlers: { rider: () => ({}), operations: () => { called = true; return {}; } },
  });
  assert.equal(called, false);
  assert.equal(outcome.denied, true);
});

test('the payroll deny does not depend on who sent it', async () => {
  const bot = findBotByRole(registryOf(ALL_THREE), 'operations');
  // The group owner, an unknown user, and no sender at all: identical refusal. The
  // deny is about the chat, not the person.
  for (const from of [{ id: 1, username: 'owner' }, { id: 99999 }, undefined]) {
    const update = groupUpdate('/salary');
    update.message.from = from;
    // eslint-disable-next-line no-await-in-loop -- one assertion per sender
    const outcome = await routeTelegramUpdate({
      bot, settings: ALL_THREE, update, handlers: { rider: () => ({}), operations: () => ({}) },
    });
    assert.equal(outcome.denied, true);
  }
});

test('an ordinary operations command is not denied', async () => {
  const bot = findBotByRole(registryOf(ALL_THREE), 'operations');
  let called = false;
  await routeTelegramUpdate({
    bot, settings: ALL_THREE, update: groupUpdate('/stats'),
    handlers: { rider: () => ({}), operations: () => { called = true; return { handled: true }; } },
  });
  assert.equal(called, true);
});

test('an IBAN operations command reaches the action layer instead of payroll deny', async () => {
  const bot = findBotByRole(registryOf(ALL_THREE), 'operations');
  let called = false;
  const outcome = await routeTelegramUpdate({
    bot, settings: ALL_THREE, update: groupUpdate('/iban pending'),
    handlers: { rider: () => ({}), operations: () => { called = true; return { handled: true }; } },
  });
  assert.equal(called, true);
  assert.equal(outcome.denied, undefined);
});

test('the rider bot is not screened by the operations payroll deny', async () => {
  // /iban is a rider updating their own bank details — an existing feature.
  const bot = findBotByRole(registryOf(ALL_THREE), 'rider');
  let called = false;
  await routeTelegramUpdate({
    bot, settings: ALL_THREE, update: privateUpdate('/iban SA1234567890123456789012'),
    handlers: { rider: () => { called = true; return { handled: true }; } },
  });
  assert.equal(called, true);
});

// ── Unimplemented roles refuse rather than go silent ─────────────────────────

test('an operations update with no T5 handler refuses in the group language', async () => {
  const bot = findBotByRole(registryOf(ALL_THREE), 'operations');
  const outcome = await routeTelegramUpdate({
    bot,
    settings: { ...ALL_THREE, group_language_mode: 'bilingual' },
    update: groupUpdate('/stats'),
    handlers: { rider: () => ({}) },
  });
  assert.equal(outcome.unimplemented, true);
  assert.equal(outcome.groupMode, 'bilingual');
  assert.equal(outcome.messageKey, 'common.not_available');
});

test('an executive update with no T6 handler refuses in the sender language', async () => {
  const bot = findBotByRole(registryOf(ALL_THREE), 'executive');
  const update = privateUpdate('/dashboard');
  update.message.from.language_code = 'en-US';
  const outcome = await routeTelegramUpdate({
    bot, settings: ALL_THREE, update, handlers: { rider: () => ({}) },
  });
  assert.equal(outcome.unimplemented, true);
  assert.equal(outcome.locale, 'en');
});

// ── Refusal text ─────────────────────────────────────────────────────────────

test('a denial and an authorization failure read identically to the user', () => {
  // Only the log distinguishes them. A different message tells a prober which of
  // the two they hit, which is the information a probe is after.
  const denied = refusalText(new TelegramDeniedError('x', { role: 'operations', reason: 'payroll_denied' }), 'ar');
  const unauthorized = refusalText(new TelegramAuthorizationError('rider_scope_violation'), 'ar');
  for (const text of [denied, unauthorized]) {
    for (const term of ['salary', 'payroll', 'راتب', 'employee', 'scope']) {
      assert.ok(!text.toLowerCase().includes(term), `refusal must not mention ${term}`);
    }
  }
  assert.notEqual(denied, '');
  assert.notEqual(unauthorized, '');
});

test('refusal text is localized', () => {
  const error = new TelegramAuthorizationError('rider_scope_violation');
  assert.notEqual(refusalText(error, 'ar'), refusalText(error, 'en'));
  assert.equal(refusalText(error, 'ar-SA'), refusalText(error, 'ar'));
});

test('an unexpected error falls back to the generic error text', () => {
  assert.equal(refusalText(new Error('boom'), 'en'), refusalText(new Error('other'), 'en'));
  assert.ok(!refusalText(new Error('boom'), 'en').includes('boom'));
});
