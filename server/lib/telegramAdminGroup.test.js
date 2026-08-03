import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getOperationsDailyStats,
  getPendingRequestsSummary,
  getRidersStatusOverview,
  resolveRiderRequest,
} from './telegramRiderSelfService.js';
import { processTelegramUpdate } from './telegramWebhook.js';

test('resolveRiderRequest approves IBAN update and updates employee record', async () => {
  const reqId = '11111111-1111-4111-8111-111111111111';
  const empId = '22222222-2222-4222-8222-222222222222';
  const updates = [];

  const adminClient = {
    from(table) {
      return {
        select() { return this; },
        eq(field, val) { return this; },
        maybeSingle() {
          if (table === 'telegram_rider_requests') {
            return Promise.resolve({
              data: {
                id: reqId,
                employee_id: empId,
                request_type: 'iban_update',
                new_iban: 'SA123456789012345678901234',
                status: 'pending',
                telegram_chat_id: '999888',
                employees: { id: empId, name: 'سائق تجريبي', telegram_chat_id: '999888' },
              },
              error: null,
            });
          }
          return Promise.resolve({ data: null, error: null });
        },
        update(payload) {
          updates.push({ table, payload });
          return {
            eq() { return Promise.resolve({ error: null }); },
          };
        },
      };
    },
  };

  const res = await resolveRiderRequest(adminClient, {
    requestId: reqId,
    decision: 'approve',
    resolvedByAdminName: 'مشرف النظافة',
  });

  assert.equal(res.success, true);
  assert.equal(res.status, 'resolved');
  assert.equal(res.employeeName, 'سائق تجريبي');
  assert.equal(res.riderChatId, '999888');

  // Verify DB updates
  const ibanUpdate = updates.find((u) => u.table === 'employees');
  assert.equal(ibanUpdate?.payload.iban, 'SA123456789012345678901234');

  const requestUpdate = updates.find((u) => u.table === 'telegram_rider_requests');
  assert.equal(requestUpdate?.payload.status, 'resolved');
});

test('resolveRiderRequest prevents double resolution of already resolved request', async () => {
  const reqId = '11111111-1111-4111-8111-111111111111';
  const adminClient = {
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle() {
          return Promise.resolve({
            data: { id: reqId, status: 'resolved', employees: { name: 'علي' } },
            error: null,
          });
        },
      };
    },
  };

  const res = await resolveRiderRequest(adminClient, {
    requestId: reqId,
    decision: 'approve',
    resolvedByAdminName: 'مشرف',
  });

  assert.equal(res.success, false);
  assert.equal(res.reason, 'already_resolved');
  assert.equal(res.status, 'resolved');
});

test('processTelegramUpdate handles admin group callback query req:approve:', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };

  const adminClient = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle() {
          return Promise.resolve({
            data: {
              id: 'req-123',
              employee_id: 'emp-1',
              request_type: 'vehicle_fault',
              status: 'pending',
              telegram_chat_id: '555444',
              employees: { id: 'emp-1', name: 'أحمد', telegram_chat_id: '555444' },
            },
            error: null,
          });
        },
        update() {
          return {
            eq() { return Promise.resolve({ error: null }); },
          };
        },
      };
    },
  };

  const update = {
    update_id: 100,
    callback_query: {
      id: 'cb-1',
      from: { first_name: 'أبو فهد', username: 'abufahad' },
      message: { message_id: 50, chat: { id: -100123456, type: 'supergroup' }, text: '🚨 بلاغ عطل' },
      data: 'req:approve:req-123',
    },
  };

  const settings = {
    enabled: true,
    bot_token: 'TEST_BOT_TOKEN',
    admin_group_id: -100123456,
  };

  const outcome = await processTelegramUpdate({
    adminClient,
    settings,
    update,
    fetchImpl: fakeFetch,
  });

  assert.equal(outcome.handled, true);
  assert.ok(calls.some((c) => c.url.includes('answerCallbackQuery')));
  assert.ok(calls.some((c) => c.url.includes('editMessageText')));
  assert.ok(calls.some((c) => c.url.includes('sendMessage') && String(c.body.chat_id) === '555444'));
});

test('processTelegramUpdate handles admin command /pending in admin group', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };

  const adminClient = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        order() { return this; },
        limit() {
          return Promise.resolve({
            data: [
              { id: 'req-1', request_type: 'vehicle_fault', description: 'عطل إطار', employees: { name: 'خالد' } },
            ],
            error: null,
          });
        },
      };
    },
  };

  const update = {
    update_id: 101,
    message: {
      message_id: 60,
      chat: { id: -100123456, type: 'supergroup' },
      text: '/pending',
    },
  };

  const settings = {
    enabled: true,
    bot_token: 'TEST_BOT_TOKEN',
    admin_group_id: -100123456,
  };

  const outcome = await processTelegramUpdate({
    adminClient,
    settings,
    update,
    fetchImpl: fakeFetch,
  });

  assert.equal(outcome.handled, true);
  const sendMsg = calls.find((c) => c.url.includes('sendMessage'));
  assert.ok(sendMsg);
  assert.ok(sendMsg.body.text.includes('الطلبات المعلقة'));
  assert.ok(sendMsg.body.text.includes('خالد'));
});

test('processTelegramUpdate handles admin command /stats in admin group', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };

  const adminClient = {
    from(table) {
      return {
        select(cols, opts) {
          return {
            eq() {
              return Promise.resolve({ count: 42, error: null });
            },
          };
        },
      };
    },
  };

  const update = {
    update_id: 102,
    message: {
      message_id: 61,
      chat: { id: -100123456, type: 'supergroup' },
      text: '/stats',
    },
  };

  const settings = {
    enabled: true,
    bot_token: 'TEST_BOT_TOKEN',
    admin_group_id: -100123456,
  };

  const outcome = await processTelegramUpdate({
    adminClient,
    settings,
    update,
    fetchImpl: fakeFetch,
  });

  assert.equal(outcome.handled, true);
  const sendMsg = calls.find((c) => c.url.includes('sendMessage'));
  assert.ok(sendMsg);
  assert.ok(sendMsg.body.text.includes('ملخص عمليات وصلة'));
});

test('processTelegramUpdate responds to /id in any group with the chat id', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };

  const update = {
    update_id: 103,
    message: {
      message_id: 62,
      chat: { id: -100999888, type: 'supergroup' },
      text: '/id@Muhimmatbot',
    },
  };

  const settings = {
    enabled: true,
    bot_token: 'TEST_BOT_TOKEN',
    admin_group_id: null,
  };

  const outcome = await processTelegramUpdate({
    adminClient: {},
    settings,
    update,
    fetchImpl: fakeFetch,
  });

  assert.equal(outcome.handled, true);
  const sendMsg = calls.find((c) => c.url.includes('sendMessage'));
  assert.ok(sendMsg);
  assert.ok(sendMsg.body.text.includes('-100999888'));
});

test('processTelegramUpdate silently ignores non-admin commands in admin group without sending messages', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };

  const update = {
    update_id: 104,
    message: {
      message_id: 63,
      chat: { id: -100123456789, type: 'supergroup' },
      text: '/violations@Muhimmatbot',
    },
  };

  const settings = {
    enabled: true,
    bot_token: 'TEST_BOT_TOKEN',
    admin_group_id: '-100123456789',
  };

  const outcome = await processTelegramUpdate({
    adminClient: {},
    settings,
    update,
    fetchImpl: fakeFetch,
  });

  assert.equal(outcome.handled, true);
  const sendMsg = calls.find((c) => c.url.includes('sendMessage'));
  assert.equal(sendMsg, undefined);
});


