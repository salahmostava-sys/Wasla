import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveRiderRequest } from './telegram/requests/review.js';
import { processTelegramUpdate } from './telegramWebhook.js';

/**
 * Stubs the transactional resolver RPC.
 *
 * resolveRiderRequest no longer writes attendance or employees itself: it reads the
 * request for notification detail, then calls resolve_telegram_rider_request, which
 * locks the row, authorizes by request_type and applies the effect in one
 * transaction. These tests therefore assert what is HANDED TO the RPC and what the
 * caller does with its verdict — the effect itself is covered at the database level
 * in supabase/tests/telegram_rider_checkin.test.sql, which is the only place it can
 * be tested honestly.
 */
function rpcClient({ request, rpcResult, rpcError = null }) {
  const rpcCalls = [];
  const writes = [];
  const client = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle() { return Promise.resolve({ data: request, error: null }); },
        // Present so that any direct write would be recorded and fail the test.
        update(payload) { writes.push({ table, op: 'update', payload }); return { eq: () => Promise.resolve({ error: null }) }; },
        upsert(payload) { writes.push({ table, op: 'upsert', payload }); return Promise.resolve({ error: null }); },
      };
    },
    rpc(name, args) {
      rpcCalls.push({ name, args });
      return Promise.resolve({ data: rpcResult, error: rpcError });
    },
  };
  return { client, rpcCalls, writes };
}

const ATTENDANCE_TYPES = ['check_in', 'check_out', 'attendance_correction'];
const ALL_TYPES = [...ATTENDANCE_TYPES, 'vehicle_fault', 'iban_update'];

test('resolveRiderRequest approves an IBAN update through the transactional RPC', async () => {
  const reqId = '11111111-1111-4111-8111-111111111111';
  const empId = '22222222-2222-4222-8222-222222222222';
  const actorId = '99999999-9999-4999-8999-999999999999';

  const { client, rpcCalls, writes } = rpcClient({
    request: {
      id: reqId, employee_id: empId, request_type: 'iban_update',
      new_iban: 'SA123456789012345678901234', status: 'pending', telegram_chat_id: '999888',
      employees: { id: empId, name: 'سائق تجريبي', telegram_chat_id: '999888' },
    },
    rpcResult: [{ applied: true, outcome: 'resolved', request_type: 'iban_update', employee_id: empId, current_status: 'resolved' }],
  });

  const res = await resolveRiderRequest(client, {
    requestId: reqId,
    decision: 'approve',
    allowedTypes: ALL_TYPES,
    resolvedBy: actorId,
    resolvedByAdminName: 'مشرف النظافة',
  });

  assert.equal(res.success, true);
  assert.equal(res.status, 'resolved');
  assert.equal(res.employeeName, 'سائق تجريبي');

  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].name, 'resolve_telegram_rider_request');
  assert.equal(rpcCalls[0].args.p_request_id, reqId);
  assert.equal(rpcCalls[0].args.p_decision, 'approve');
  // The real actor's UUID is persisted, not just a display name.
  assert.equal(rpcCalls[0].args.p_resolved_by, actorId);
  assert.deepEqual(rpcCalls[0].args.p_allowed_types, ALL_TYPES);

  // The IBAN must be written inside the transaction, never by this layer.
  assert.deepEqual(writes, [], 'resolveRiderRequest must not write tables directly');
});

test('resolveRiderRequest approves a check_in through the RPC and writes no attendance itself', async () => {
  const reqId = '33333333-3333-4333-8333-333333333333';
  const empId = '44444444-4444-4444-8444-444444444444';

  const { client, rpcCalls, writes } = rpcClient({
    request: {
      id: reqId, employee_id: empId, request_type: 'check_in', requested_date: '2026-08-16',
      telegram_photo_file_id: 'photo_abc', status: 'pending',
      submitted_at: '2026-08-16T06:15:00Z', created_at: '2026-08-16T09:15:00Z',
      telegram_chat_id: '123456',
      employees: { id: empId, name: 'سالم أحمد', telegram_chat_id: '123456' },
    },
    rpcResult: [{ applied: true, outcome: 'resolved', request_type: 'check_in', employee_id: empId, current_status: 'resolved' }],
  });

  const res = await resolveRiderRequest(client, {
    requestId: reqId,
    decision: 'approve',
    allowedTypes: ATTENDANCE_TYPES,
    resolvedByAdminName: 'المشرف العام',
  });

  assert.equal(res.success, true);
  assert.equal(res.status, 'resolved');
  assert.equal(rpcCalls[0].name, 'resolve_telegram_rider_request');
  assert.deepEqual(rpcCalls[0].args.p_allowed_types, ATTENDANCE_TYPES);
  assert.deepEqual(
    writes.filter((w) => w.table === 'attendance'),
    [],
    'attendance must be written inside the transaction, not by a separate upsert',
  );
});

test('resolveRiderRequest reports an already-resolved request without re-applying it', async () => {
  const reqId = '11111111-1111-4111-8111-111111111111';
  const { client, rpcCalls } = rpcClient({
    request: { id: reqId, request_type: 'check_in', status: 'resolved', employees: { name: 'علي' } },
    // The RPC saw a non-pending row under lock and refused to replay the effect.
    rpcResult: [{ applied: false, outcome: 'already_resolved', request_type: 'check_in', employee_id: null, current_status: 'resolved' }],
  });

  const res = await resolveRiderRequest(client, {
    requestId: reqId,
    decision: 'approve',
    allowedTypes: ATTENDANCE_TYPES,
    resolvedByAdminName: 'مشرف',
  });

  assert.equal(res.success, false);
  assert.equal(res.reason, 'already_resolved');
  assert.equal(res.status, 'resolved');
  assert.equal(rpcCalls.length, 1, 'the decision is the RPC\'s to make, under lock');
});

test('resolveRiderRequest refuses a request type the caller is not authorized for', async () => {
  // The RPC raises WS011 when the row's REAL type is outside p_allowed_types. An
  // attendance-scoped caller guessing an IBAN request id must be refused, and must
  // never be told it succeeded.
  const reqId = '55555555-5555-4555-8555-555555555555';
  const { client } = rpcClient({
    request: { id: reqId, request_type: 'iban_update', status: 'pending', employees: { name: 'ريان' } },
    rpcResult: null,
    rpcError: { code: 'WS011', message: 'not authorized to resolve request type iban_update' },
  });

  const res = await resolveRiderRequest(client, {
    requestId: reqId,
    decision: 'approve',
    allowedTypes: ATTENDANCE_TYPES,
    resolvedByAdminName: 'مشرف الحضور',
  });

  assert.equal(res.success, false);
  assert.equal(res.reason, 'forbidden_request_type');
});

test('resolveRiderRequest fails closed when no authorized types are supplied', async () => {
  const reqId = '66666666-6666-4666-8666-666666666666';
  const { client, rpcCalls } = rpcClient({
    request: { id: reqId, request_type: 'check_in', status: 'pending', employees: { name: 'ماجد' } },
    rpcResult: null,
    rpcError: { code: 'WS011', message: 'not authorized to resolve request type check_in' },
  });

  const res = await resolveRiderRequest(client, { requestId: reqId, decision: 'approve' });

  assert.equal(res.success, false);
  // An omitted authorization set becomes an empty array, so the RPC refuses.
  assert.deepEqual(rpcCalls[0].args.p_allowed_types, []);
});


const REVIEWER_TELEGRAM_ID = 700123;
const REVIEWER_USER_ID = '77777777-7777-4777-8777-777777777777';

/**
 * Table fixtures resolveTelegramActor reads for the person who pressed the button:
 * an active, verified operations mapping, an active profile, and settings.can_edit
 * (the operations.requests.iban.review capability). Each piece can be overridden
 * to model one broken link in that chain.
 */
function reviewerTable(table, {
  mapping = {
    id: 'mapping-1', user_id: REVIEWER_USER_ID, telegram_user_id: String(REVIEWER_TELEGRAM_ID),
    operations_enabled: true, executive_enabled: false, executive_domains: [],
    is_active: true, verified_at: '2026-08-01T00:00:00.000Z',
  },
  profile = { id: REVIEWER_USER_ID, name: 'مراجع', is_active: true },
  permission = { can_view: true, can_edit: true },
  roles = [],
} = {}) {
  const data = {
    telegram_actor_mappings: mapping, profiles: profile, user_permissions: permission, user_roles: roles,
  }[table];
  if (data === undefined) return null;
  const filters = [];
  const query = {
    filters,
    select() { return query; },
    eq(column, value) { filters.push([column, value]); return query; },
    maybeSingle() { return Promise.resolve({ data, error: null }); },
  };
  // user_roles is read as a list (a user may hold several roles), so the query
  // itself is awaited rather than narrowed with maybeSingle().
  if (table === 'user_roles') query.then = (resolve, reject) => Promise.resolve({ data, error: null }).then(resolve, reject);
  return query;
}

function callbackApprovalClient(reviewer = {}) {
  const rpcCalls = [];
  const tablesRead = [];
  const adminClient = {
    from(table) {
      tablesRead.push(table);
      const fixture = reviewerTable(table, reviewer);
      if (fixture) return fixture;
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle() {
          return Promise.resolve({
            data: {
              id: 'req-123', employee_id: 'emp-1', request_type: 'iban_update', status: 'pending',
              telegram_chat_id: '555444', employees: { id: 'emp-1', name: 'أحمد', telegram_chat_id: '555444' },
            },
            error: null,
          });
        },
      };
    },
    rpc(name, args) {
      rpcCalls.push({ name, args });
      return Promise.resolve({
        data: [{ applied: true, outcome: 'resolved', current_status: 'resolved' }],
        error: null,
      });
    },
  };
  return { adminClient, rpcCalls, tablesRead };
}

function approvalUpdate(from) {
  return {
    update_id: 101,
    callback_query: {
      id: 'cb-2',
      from,
      message: { message_id: 51, chat: { id: -100123456, type: 'supergroup' }, text: 'طلب تحديث IBAN' },
      data: 'req:approve:req-123',
    },
  };
}

const groupSettings = { enabled: true, bot_token: 'TEST_BOT_TOKEN', admin_group_id: -100123456 };

for (const [label, reviewer] of [
  ['has no Telegram→Wasla mapping', { mapping: null }],
  ['is mapped but not verified', { mapping: { user_id: REVIEWER_USER_ID, telegram_user_id: String(REVIEWER_TELEGRAM_ID), operations_enabled: true, is_active: true, verified_at: null } }],
  ['is mapped without the operations role', { mapping: { user_id: REVIEWER_USER_ID, telegram_user_id: String(REVIEWER_TELEGRAM_ID), operations_enabled: false, is_active: true, verified_at: '2026-08-01T00:00:00.000Z' } }],
  ['maps to an inactive Wasla user', { profile: { id: REVIEWER_USER_ID, name: 'x', is_active: false } }],
  ['lacks the request review permission', { permission: { can_view: true, can_edit: false } }],
  ['has no explicit grant and a role template without settings.can_edit', { permission: null, roles: [{ role: 'operations' }] }],
  ['is flagged Super Admin but whose Wasla account is inactive', {
    profile: { id: REVIEWER_USER_ID, name: 'x', is_active: false, is_super_admin: true }, permission: null,
  }],
]) {
  test(`a group member who ${label} cannot approve a rider request`, async () => {
    const calls = [];
    const fakeFetch = async (url, opts) => {
      calls.push({ url, body: JSON.parse(opts.body) });
      return { ok: true, json: async () => ({ ok: true, result: {} }) };
    };
    const { adminClient, rpcCalls } = callbackApprovalClient(reviewer);

    const outcome = await processTelegramUpdate({
      adminClient, settings: groupSettings, update: approvalUpdate({ id: REVIEWER_TELEGRAM_ID, first_name: 'عضو' }), fetchImpl: fakeFetch,
    });

    assert.equal(outcome.handled, true);
    assert.equal(rpcCalls.length, 0, 'the resolver must not run');
    const answer = calls.find((c) => c.url.includes('answerCallbackQuery'));
    assert.ok(answer, 'the button press is answered');
    assert.equal(answer.body.show_alert, true);
    assert.ok(!calls.some((c) => c.url.includes('editMessage')), 'the request message is left untouched');
  });
}

test('a callback without a sender id is refused before any lookup', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };
  const { adminClient, rpcCalls, tablesRead } = callbackApprovalClient();
  await processTelegramUpdate({
    adminClient, settings: groupSettings, update: approvalUpdate({ first_name: 'مجهول' }), fetchImpl: fakeFetch,
  });
  assert.equal(rpcCalls.length, 0);
  assert.deepEqual(tablesRead, []);
  assert.ok(calls.some((c) => c.url.includes('answerCallbackQuery')));
});

test('an authorized reviewer resolves as their Wasla user and the Telegram id is recorded', async () => {
  const fakeFetch = async () => ({ ok: true, json: async () => ({ ok: true, result: {} }) });
  const { adminClient, rpcCalls } = callbackApprovalClient();
  await processTelegramUpdate({
    adminClient, settings: groupSettings,
    update: approvalUpdate({ id: REVIEWER_TELEGRAM_ID, first_name: 'مراجع', username: 'reviewer' }),
    fetchImpl: fakeFetch,
  });
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].args.p_resolved_by, REVIEWER_USER_ID);
  assert.match(rpcCalls[0].args.p_resolved_by_label, new RegExp(String(REVIEWER_TELEGRAM_ID), 'u'));
});

async function pressApprove(reviewer, { settings = groupSettings, chat } = {}) {
  const fakeFetch = async () => ({ ok: true, json: async () => ({ ok: true, result: {} }) });
  const { adminClient, rpcCalls } = callbackApprovalClient(reviewer);
  const update = approvalUpdate({ id: REVIEWER_TELEGRAM_ID, first_name: 'مراجع' });
  if (chat) update.callback_query.message.chat = chat;
  const outcome = await processTelegramUpdate({ adminClient, settings, update, fetchImpl: fakeFetch });
  return { outcome, rpcCalls };
}

test('settings.can_edit granted by the role template (no explicit row) authorizes the reviewer', async () => {
  const { rpcCalls } = await pressApprove({ permission: null, roles: [{ role: 'operations' }, { role: 'admin' }] });
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].args.p_resolved_by, REVIEWER_USER_ID);
});

test('an active Super Admin without an explicit settings row is authorized', async () => {
  const { rpcCalls } = await pressApprove({
    profile: { id: REVIEWER_USER_ID, name: 'مدير', is_active: true, is_super_admin: true }, permission: null,
  });
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].args.p_resolved_by, REVIEWER_USER_ID);
});

test('in the admin personal chat a verified link for the executive role is enough', async () => {
  const { outcome, rpcCalls } = await pressApprove({
    mapping: {
      id: 'mapping-1', user_id: REVIEWER_USER_ID, telegram_user_id: String(REVIEWER_TELEGRAM_ID),
      operations_enabled: false, executive_enabled: true, executive_domains: ['executive.summary'],
      is_active: true, verified_at: '2026-08-01T00:00:00.000Z',
    },
  }, {
    settings: { enabled: true, bot_token: 'TEST_BOT_TOKEN', admin_personal_chat_id: String(REVIEWER_TELEGRAM_ID) },
    chat: { id: REVIEWER_TELEGRAM_ID, type: 'private' },
  });
  assert.notEqual(outcome.denied, true);
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].args.p_resolved_by, REVIEWER_USER_ID);
});

test('in the admin personal chat an unlinked Telegram account is still refused', async () => {
  const { outcome, rpcCalls } = await pressApprove({ mapping: null }, {
    settings: { enabled: true, bot_token: 'TEST_BOT_TOKEN', admin_personal_chat_id: String(REVIEWER_TELEGRAM_ID) },
    chat: { id: REVIEWER_TELEGRAM_ID, type: 'private' },
  });
  assert.equal(outcome.denied, true);
  assert.equal(rpcCalls.length, 0);
});

test('processTelegramUpdate handles admin group callback query req:approve:', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };

  const rpcCalls = [];
  const adminClient = {
    from(table) {
      const reviewer = reviewerTable(table);
      if (reviewer) return reviewer;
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
    // Approving from the admin group now goes through the transactional resolver.
    rpc(name, args) {
      rpcCalls.push({ name, args });
      return Promise.resolve({
        data: [{ applied: true, outcome: 'resolved', request_type: 'vehicle_fault', employee_id: 'emp-1', current_status: 'resolved' }],
        error: null,
      });
    },
  };

  const update = {
    update_id: 100,
    callback_query: {
      id: 'cb-1',
      from: { id: REVIEWER_TELEGRAM_ID, first_name: 'أبو فهد', username: 'abufahad' },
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

  // The approval went through the transactional resolver, and the admin group is
  // authorized for every request type it can be shown a button for.
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].name, 'resolve_telegram_rider_request');
  assert.equal(rpcCalls[0].args.p_request_id, 'req-123');
  assert.equal(rpcCalls[0].args.p_decision, 'approve');
  assert.ok(rpcCalls[0].args.p_allowed_types.includes('vehicle_fault'));
});

test('processTelegramUpdate handles admin command /pending in admin group', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };

  const dataRows = {
    from() {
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
  // The console resolves the sender as a Wasla actor allowed to search riders.
  const adminClient = { from: (table) => reviewerTable(table) ?? dataRows.from(table) };

  const update = {
    update_id: 101,
    message: {
      message_id: 60,
      chat: { id: -100123456, type: 'supergroup' },
      from: { id: REVIEWER_TELEGRAM_ID },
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

  const dataRows = {
    from() {
      return {
        select() {
          return {
            eq() {
              return Promise.resolve({ count: 42, error: null });
            },
          };
        },
      };
    },
  };
  const adminClient = { from: (table) => reviewerTable(table) ?? dataRows.from(table) };

  const update = {
    update_id: 102,
    message: {
      message_id: 61,
      chat: { id: -100123456, type: 'supergroup' },
      from: { id: REVIEWER_TELEGRAM_ID },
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

test('processTelegramUpdate recognizes super admin personal chat id and handles /find with rider details', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };

  const employeeRecord = {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'سالم أحمد المحمدي',
    name_en: 'Salem Ahmed',
    national_id: '2456789012',
    phone: '0501234567',
    status: 'active',
    city: 'الرياض',
    telegram_chat_id: '6325368626',
    telegram_username: 'salem_rider',
  };

  const adminClient = {
    from(table) {
      const query = {
        select() { return query; },
        eq() { return query; },
        or() { return query; },
        is() { return query; },
        order() { return query; },
        limit() {
          if (table === 'employees') {
            return Promise.resolve({ data: [employeeRecord], error: null });
          }
          return query;
        },
        maybeSingle() {
          if (table === 'vehicle_assignments') {
            return Promise.resolve({
              data: {
                vehicle_id: 'v-1',
                vehicles: {
                  id: 'v-1',
                  brand: 'Toyota',
                  model: 'Yaris',
                  year: 2024,
                  plate_number: 'أ ب ج 1234',
                  plate_number_en: '1234 ABC',
                },
              },
              error: null,
            });
          }
          if (table === 'daily_orders') {
            return Promise.resolve({ data: { date: '2026-08-15' }, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
      };
      return query;
    },
    rpc(name) {
      if (name === 'rider_daily_notification_rows') {
        return Promise.resolve({
          data: [{
            employee_id: employeeRecord.id,
            daily_orders: 22,
            month_total: 350,
            target_orders: 500,
          }],
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    },
  };

  // The console now resolves the sender as a Wasla actor allowed to search riders.
  const riderRows = adminClient.from;
  adminClient.from = (table) => reviewerTable(table) ?? riderRows.call(adminClient, table);

  const update = {
    update_id: 201,
    message: {
      message_id: 80,
      chat: { id: 6325368626, type: 'private' },
      from: { id: 6325368626, username: 'general_manager' },
      text: '/find سالم',
    },
  };

  const settings = {
    enabled: true,
    bot_token: 'TEST_BOT_TOKEN',
    admin_group_id: '-100123456789',
    admin_personal_chat_id: '6325368626',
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
  assert.ok(sendMsg.body.text.includes('سالم أحمد المحمدي'));
  assert.ok(sendMsg.body.text.includes('2456789012'));
  assert.ok(sendMsg.body.text.includes('1234 ABC'));
  assert.ok(sendMsg.body.text.includes('350'));
});

test('processTelegramUpdate handles plain text rider search for super admin in private chat', async () => {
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
        or() { return this; },
        is() { return this; },
        order() { return this; },
        limit() {
          if (table === 'employees') {
            return Promise.resolve({ data: [], error: null });
          }
          return Promise.resolve({ data: [], error: null });
        },
        maybeSingle() { return Promise.resolve({ data: null, error: null }); },
      };
    },
  };

  // The console now resolves the sender as a Wasla actor allowed to search riders.
  const riderRows = adminClient.from;
  adminClient.from = (table) => reviewerTable(table) ?? riderRows.call(adminClient, table);

  const update = {
    update_id: 202,
    message: {
      message_id: 81,
      chat: { id: 6325368626, type: 'private' },
      from: { id: 6325368626, username: 'general_manager' },
      text: 'غير_موجود',
    },
  };

  const settings = {
    enabled: true,
    bot_token: 'TEST_BOT_TOKEN',
    admin_personal_chat_id: '6325368626',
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
  assert.ok(sendMsg.body.text.includes('لم يتم العثور على أي مندوب يطابق'));
});
