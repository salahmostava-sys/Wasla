import assert from 'node:assert/strict';
import test from 'node:test';
import { processTelegramUpdate } from './telegramWebhook.js';
import { executeTelegramAction } from './domains/telegram.js';
import { TelegramRequestError } from './telegram/outbound/requestError.js';
import { hasEffectiveWaslaPermission } from './telegram/actors.js';

const USER_ID = 'user-1';
const TG_ID = 700123;

/** Key-aware in-memory admin client for one reviewer and one stored request. */
function world({
  profile = { id: USER_ID, name: 'R', is_active: true, is_super_admin: false },
  permissions = {},
  roles = [],
  requestType = 'iban_update',
} = {}) {
  const rpcCalls = [];
  const client = {
    from(table) {
      const filters = {};
      const query = {
        select() { return query; },
        eq(column, value) { filters[column] = value; return query; },
        maybeSingle() {
          const data = {
            telegram_actor_mappings: {
              id: 'm', user_id: USER_ID, telegram_user_id: String(TG_ID), operations_enabled: true,
              executive_enabled: false, executive_domains: [], is_active: true, verified_at: '2026-08-01T00:00:00Z',
            },
            profiles: profile,
            user_permissions: permissions[filters.permission_key] ?? null,
            telegram_rider_requests: requestType && {
              id: 'req-1', employee_id: 'e1', request_type: requestType, status: 'pending',
              telegram_chat_id: '555', employees: { id: 'e1', name: 'أحمد', telegram_chat_id: '555' },
            },
          }[table] ?? null;
          return Promise.resolve({ data, error: null });
        },
        then(resolve, reject) {
          const data = table === 'user_roles' ? roles.map((role) => ({ role })) : [];
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
    rpc(name, args) {
      rpcCalls.push({ name, args });
      return Promise.resolve({ data: [{ applied: true, outcome: 'resolved', current_status: 'resolved' }], error: null });
    },
  };
  return { client, rpcCalls };
}

const allow = { can_view: true, can_edit: true };
const dashboardRequest = { action: 'resolve_rider_request', request_id: 'req-1', decision: 'approve' };
const context = { actorUserId: USER_ID };

// ─── dashboard adapter ───────────────────────────────────────────────────────

test('dashboard: a user with no permission gets the 403 error and the RPC is not called', async () => {
  const { client, rpcCalls } = world({ roles: ['viewer'] });
  await assert.rejects(
    executeTelegramAction(client, null, dashboardRequest, context),
    (error) => error instanceof TelegramRequestError
      && error.status === 403
      && error.message === 'You do not have permission to use this Telegram action',
  );
  assert.equal(rpcCalls.length, 0);
});

test('dashboard: an out-of-scope request type answers {success:false, reason:forbidden_request_type}', async () => {
  const { client, rpcCalls } = world({ permissions: { attendance: allow }, requestType: 'iban_update' });
  const result = await executeTelegramAction(client, null, dashboardRequest, context);
  assert.deepEqual(result, { success: false, reason: 'forbidden_request_type' });
  assert.equal(rpcCalls.length, 0);
});

test('dashboard: an unknown request id answers {success:false, reason:not_found}', async () => {
  const { client } = world({ permissions: { settings: allow }, requestType: null });
  assert.deepEqual(
    await executeTelegramAction(client, null, dashboardRequest, context),
    { success: false, reason: 'not_found' },
  );
});

test('dashboard: success echoes resolveRiderRequest\'s raw result shape', async () => {
  const { client, rpcCalls } = world({ permissions: { settings: allow } });
  const result = await executeTelegramAction(client, null, dashboardRequest, context);
  assert.equal(result.success, true);
  assert.equal(result.status, 'resolved');
  assert.equal(result.request.id, 'req-1');
  assert.equal(result.employeeName, 'أحمد');
  assert.ok('riderChatId' in result);
  assert.deepEqual(rpcCalls[0].args.p_allowed_types.includes('iban_update'), true);
  assert.equal(rpcCalls[0].args.p_resolved_by_label, 'لوحة التحكم');
});

// ─── Telegram callback adapter ───────────────────────────────────────────────

async function press(client) {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };
  const outcome = await processTelegramUpdate({
    adminClient: client,
    settings: { enabled: true, bot_token: 'TEST_BOT_TOKEN', admin_group_id: -100123456 },
    update: {
      update_id: 1,
      callback_query: {
        id: 'cb', from: { id: TG_ID, first_name: 'م' },
        message: { message_id: 51, chat: { id: -100123456, type: 'supergroup' }, text: 'طلب' },
        data: 'req:approve:req-1',
      },
    },
    fetchImpl,
  });
  return { outcome, calls };
}

test('webhook: a reviewer scoped out of the request type gets the unauthorized alert, nothing resolved', async () => {
  const { client, rpcCalls } = world({ permissions: { attendance: allow }, requestType: 'iban_update' });
  const { outcome, calls } = await press(client);
  assert.deepEqual(outcome, { handled: true, denied: true });
  const answer = calls.find((c) => c.url.includes('answerCallbackQuery'));
  assert.match(answer.body.text, /^⛔ غير مصرح لك باعتماد أو رفض الطلبات/u);
  assert.equal(answer.body.show_alert, true);
  assert.equal(rpcCalls.length, 0);
  assert.ok(!calls.some((c) => c.url.includes('editMessage')));
});

test('webhook: an in-scope reviewer approves and the buttons are removed', async () => {
  const { client } = world({ permissions: { settings: allow } });
  const { outcome, calls } = await press(client);
  assert.deepEqual(outcome, { handled: true });
  const edit = calls.find((c) => c.url.includes('editMessageText'));
  assert.deepEqual(edit.body.reply_markup, { inline_keyboard: [] });
});

// ─── precedence pin ──────────────────────────────────────────────────────────

test('a Super Admin with an explicit deny row is still allowed (Super Admin outranks explicit rows)', async () => {
  const { client } = world({
    profile: { id: USER_ID, name: 'R', is_active: true, is_super_admin: true },
    permissions: { settings: { can_view: false, can_edit: false } },
  });
  assert.equal(await hasEffectiveWaslaPermission(client, USER_ID, { key: 'settings', field: 'can_edit' }), true);
  const result = await executeTelegramAction(client, null, dashboardRequest, context);
  assert.equal(result.success, true);
});
