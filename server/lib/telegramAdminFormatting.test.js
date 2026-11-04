import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatAdminRiderCard,
  formatMultipleRidersFound,
  formatPendingRequestsList,
  formatRidersStatusList,
  getOperationsDailyStats,
} from './telegram/operations/readModels.js';
import { processTelegramUpdate } from './telegramWebhook.js';

// Admin-chat messages go out WITHOUT parse_mode, so Markdown markers would be
// shown to the admin as literal * and ` characters.
const MARKDOWN_MARKERS = /[*`]/u;

test('pending list reports the real total when it exceeds the shown page', () => {
  const items = [{ id: 'r1', request_type: 'fault', description: 'x', employees: { name: 'أحمد' } }];
  const text = formatPendingRequestsList({ items, total: 37 });
  assert.match(text, /\(37\) — أحدث 1:/u);
  assert.doesNotMatch(text, MARKDOWN_MARKERS);
  assert.equal(formatPendingRequestsList({ items: [], total: 0 }), '✅ لا توجد طلبات معلقة حالياً.');
});

test('riders list reports the real total when it exceeds the shown page', () => {
  const text = formatRidersStatusList({ items: [{ name: 'سعد', telegram_chat_id: '1' }], total: 120 }, { showSensitive: true });
  assert.match(text, /\(120\) — أول 1:/u);
  assert.doesNotMatch(text, MARKDOWN_MARKERS);
});

test('admin rider cards carry no literal Markdown markers', () => {
  const card = formatAdminRiderCard({
    employee: { name: 'أحمد', status: 'active', national_id: '2456789012', phone: '0501234567', city: 'jeddah', telegram_chat_id: '5' },
    vehicle: { brand: 'Honda', plate_number: 'ABC 123' },
    orderRow: { daily_orders: 3, month_total: 40, target_orders: 100 },
    latestDate: '2026-10-19',
    monthYear: '2026-10',
  });
  assert.doesNotMatch(card, MARKDOWN_MARKERS);
  const many = formatMultipleRidersFound('أحمد', [{ id: 'e1', name: 'أحمد', status: 'active', national_id: '1', phone: '2' }]);
  assert.doesNotMatch(many, MARKDOWN_MARKERS);
});

test('daily stats fail loudly instead of reporting a failed count as 0', async () => {
  const query = (result) => ({
    select() { return this; },
    eq() { return Promise.resolve(result); },
  });
  const adminClient = {
    from(table) {
      return table === 'employees'
        ? query({ count: null, error: { message: 'permission denied' } })
        : query({ count: 5, error: null });
    },
  };
  await assert.rejects(getOperationsDailyStats(adminClient, '2026-10-20'), /permission denied/u);
});

test('approval edit is plain text, so an admin username with "_" no longer breaks it', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };
  // The button presser must resolve to an active Wasla reviewer (verified
  // operations mapping + settings.can_edit) before the approval runs.
  const reviewerRows = {
    telegram_actor_mappings: { user_id: 'user-1', telegram_user_id: '4242', operations_enabled: true, is_active: true, verified_at: '2026-08-01T00:00:00.000Z' },
    profiles: { id: 'user-1', name: 'أبو فهد', is_active: true },
    user_permissions: { can_view: true, can_edit: true },
  };
  const adminClient = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle() {
          if (reviewerRows[table]) return Promise.resolve({ data: reviewerRows[table], error: null });
          return Promise.resolve({
            data: {
              id: 'req-1', employee_id: 'emp-1', request_type: 'vehicle_fault', status: 'pending',
              telegram_chat_id: '555', employees: { id: 'emp-1', name: 'أحمد', telegram_chat_id: '555' },
            },
            error: null,
          });
        },
        update() { return { eq() { return Promise.resolve({ error: null }); } }; },
      };
    },
    rpc() {
      return Promise.resolve({
        data: [{ applied: true, outcome: 'resolved', request_type: 'vehicle_fault', employee_id: 'emp-1', current_status: 'resolved' }],
        error: null,
      });
    },
  };
  await processTelegramUpdate({
    adminClient,
    settings: { enabled: true, bot_token: 'TEST_BOT_TOKEN', admin_group_id: -100123 },
    update: {
      update_id: 1,
      callback_query: {
        id: 'cb',
        from: { id: 4242, first_name: 'أبو فهد', username: 'abu_fahad_2' },
        message: { message_id: 9, chat: { id: -100123, type: 'supergroup' }, text: 'بلاغ عطل من سائق_جديد' },
        data: 'req:approve:req-1',
      },
    },
    fetchImpl: fakeFetch,
  });
  const edit = calls.find((c) => c.url.includes('editMessageText'));
  assert.ok(edit, 'the decision is written back onto the admin message');
  assert.equal(edit.body.parse_mode, undefined);
  assert.match(edit.body.text, /@abu_fahad_2/u);
  assert.doesNotMatch(edit.body.text, MARKDOWN_MARKERS);
  assert.deepEqual(edit.body.reply_markup, { inline_keyboard: [] });
});

test('/id reply shows the chat id without literal Markdown markers', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };
  await processTelegramUpdate({
    adminClient: {},
    settings: { enabled: true, bot_token: 'TEST_BOT_TOKEN' },
    update: { update_id: 2, message: { message_id: 1, chat: { id: 777, type: 'private' }, text: '/id' } },
    fetchImpl: fakeFetch,
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0].body.text, /777/u);
  assert.doesNotMatch(calls[0].body.text, MARKDOWN_MARKERS);
});

const CARD_BASE = {
  vehicle: null, orderRow: null, latestDate: null, monthYear: '2026-10',
};

test('rider card hides the Telegram chat id without the sensitive-data permission', () => {
  const card = formatAdminRiderCard({
    ...CARD_BASE, employee: { name: 'أحمد', status: 'active', telegram_chat_id: '6325368626' },
  }, { showSensitive: false });
  assert.ok(!card.includes('6325368626'));
  assert.match(card, /✅ مربوط/u);
});

test('rider card keeps the Telegram username without the sensitive-data permission', () => {
  const card = formatAdminRiderCard({
    ...CARD_BASE,
    employee: { name: 'أحمد', status: 'active', telegram_chat_id: '6325368626', telegram_username: 'salem_rider' },
  }, { showSensitive: false });
  assert.ok(card.includes('@salem_rider'));
  assert.ok(!card.includes('6325368626'));
});

test('rider card shows the chat id fallback with the sensitive-data permission', () => {
  const employee = { name: 'أحمد', status: 'active', telegram_chat_id: '6325368626' };
  assert.ok(formatAdminRiderCard({ ...CARD_BASE, employee }, { showSensitive: true }).includes('ID: 6325368626'));
  assert.ok(formatAdminRiderCard({ ...CARD_BASE, employee }).includes('ID: 6325368626'));
});

test('rider card of an unlinked rider is unchanged for both viewers', () => {
  const employee = { name: 'أحمد', status: 'active', telegram_chat_id: null };
  for (const showSensitive of [true, false]) {
    assert.ok(formatAdminRiderCard({ ...CARD_BASE, employee }, { showSensitive }).includes('❌ غير مربوط'));
  }
});

test('riders list shows the chat id only with the sensitive-data permission', () => {
  const page = { items: [{ name: 'سعد', telegram_chat_id: '6325368626' }], total: 1 };
  assert.ok(formatRidersStatusList(page, { showSensitive: true }).includes('Chat ID: 6325368626'));
  for (const text of [formatRidersStatusList(page), formatRidersStatusList(page, { showSensitive: false })]) {
    assert.ok(!text.includes('6325368626'));
    assert.ok(text.includes('1. سعد'));
  }
});
