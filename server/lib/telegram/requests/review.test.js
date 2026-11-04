import test from 'node:test';
import assert from 'node:assert/strict';

import { reviewRiderRequest } from './review.js';
import { REQUEST_TYPES_BY_MODULE } from './catalog.js';

const TG_ID = 700123;
const USER_ID = 'user-1';

/**
 * In-memory admin client. `world` describes one reviewer:
 *  - profile: { is_active, is_super_admin }
 *  - permissions: { [key]: { can_view, can_edit } } (explicit user_permissions rows)
 *  - roles: ['admin', ...]
 *  - mapping: telegram_actor_mappings row (null = unlinked)
 *  - requestType: stored request_type (null = no such request)
 */
function fakeClient(world = {}) {
  const {
    profile = { is_active: true, is_super_admin: false },
    permissions = {},
    roles = [],
    mapping = {
      id: 'm1', user_id: USER_ID, telegram_user_id: String(TG_ID), operations_enabled: true,
      executive_enabled: false, executive_domains: [], is_active: true, verified_at: '2026-08-01T00:00:00Z',
    },
    requestType = 'iban_update',
  } = world;
  return {
    from(table) {
      const filters = {};
      const query = {
        select() { return query; },
        eq(column, value) { filters[column] = value; return query; },
        maybeSingle() {
          const data = {
            telegram_actor_mappings: mapping,
            profiles: profile && { id: USER_ID, name: 'Reviewer', ...profile },
            user_permissions: permissions[filters.permission_key] ?? null,
            telegram_rider_requests: requestType ? { id: 'req-1', request_type: requestType } : null,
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
  };
}

function harness(world, { resolveResult, editFails = false } = {}) {
  const resolveCalls = [];
  const edits = [];
  const resolve = async (_client, args) => {
    resolveCalls.push(args);
    return resolveResult ?? { success: true, status: 'resolved', request: {}, riderChatId: 1 };
  };
  const transport = {
    editMessageReplyMarkup: async (payload) => {
      edits.push(payload);
      if (editFails) throw new Error('telegram down');
    },
  };
  return { client: fakeClient(world), resolveCalls, edits, transport, resolve };
}

const dash = { kind: 'dashboard', userId: USER_ID };
/** A reviewer whose explicit settings row grants request review. */
const SETTINGS_EDITOR = { permissions: { settings: { can_view: true, can_edit: true } } };
const tg = { kind: 'telegram', telegramUserId: TG_ID };

function review(h, extra = {}) {
  return reviewRiderRequest(h.client, {
    reviewer: dash, requestId: 'req-1', decision: 'approve', transport: h.transport, resolve: h.resolve, ...extra,
  });
}

test('a dashboard reviewer who is a Super Admin can approve', async () => {
  const h = harness({ profile: { is_active: true, is_super_admin: true } });
  const res = await review(h);
  assert.equal(res.status, 'approved');
  assert.deepEqual(h.resolveCalls[0].allowedTypes, REQUEST_TYPES_BY_MODULE.settings);
});

test('the admin role alone, without an explicit settings row, is forbidden (no role-template fallback)', async () => {
  const h = harness({ roles: ['admin'] });
  const res = await review(h);
  assert.equal(res.status, 'forbidden');
  assert.equal(res.reason, 'no_permission');
  assert.equal(h.resolveCalls.length, 0);
});

test('an explicit user_permissions DENY row forbids an admin-role reviewer', async () => {
  const h = harness({ roles: ['admin'], permissions: { settings: { can_view: true, can_edit: false } } });
  const res = await review(h);
  assert.equal(res.status, 'forbidden');
  assert.equal(h.resolveCalls.length, 0);
});

test('a user with no permission is forbidden and nothing is resolved or edited', async () => {
  const h = harness({ roles: ['viewer'] });
  const res = await review(h, { notice: { chatId: -1, messageId: 5 } });
  assert.equal(res.status, 'forbidden');
  assert.equal(res.reason, 'no_permission');
  assert.equal(h.resolveCalls.length, 0);
  assert.equal(h.edits.length, 0);
});

test('an inactive profile is forbidden even as Super Admin', async () => {
  const h = harness({ profile: { is_active: false, is_super_admin: true } });
  assert.equal((await review(h)).status, 'forbidden');
  assert.equal(h.resolveCalls.length, 0);
});

test('nobody loses a right an explicit allow row gives them today', async () => {
  const settings = harness({ permissions: { settings: { can_view: true, can_edit: true } } });
  assert.equal((await review(settings)).status, 'approved');
  assert.deepEqual(settings.resolveCalls[0].allowedTypes, REQUEST_TYPES_BY_MODULE.settings);

  const attendance = harness({ permissions: { attendance: { can_view: true, can_edit: true } }, requestType: 'check_in' });
  assert.equal((await review(attendance)).status, 'approved');
  assert.deepEqual(attendance.resolveCalls[0].allowedTypes, REQUEST_TYPES_BY_MODULE.attendance);
});

test('type scoping unchanged: attendance-only reviewer cannot resolve a settings-owned type', async () => {
  const settingsOnly = REQUEST_TYPES_BY_MODULE.settings.filter((t) => !REQUEST_TYPES_BY_MODULE.attendance.includes(t));
  for (const type of settingsOnly) {
    const h = harness({ permissions: { attendance: { can_view: true, can_edit: true } }, requestType: type });
    const res = await review(h);
    assert.equal(res.status, 'forbidden', type);
    assert.equal(res.reason, 'forbidden_request_type');
    assert.equal(h.resolveCalls.length, 0, type);
  }
});

test('a request type outside the catalog is forbidden even for a Super Admin', async () => {
  const h = harness({ profile: { is_active: true, is_super_admin: true }, requestType: 'salary_advance' });
  const res = await review(h);
  assert.equal(res.status, 'forbidden');
  assert.equal(h.resolveCalls.length, 0);
});

test('a telegram reviewer resolves through the actor mapping and the same rule', async () => {
  const h = harness({ permissions: { settings: { can_view: true, can_edit: true } } });
  const res = await review(h, { reviewer: tg });
  assert.equal(res.status, 'approved');
  assert.equal(h.resolveCalls[0].resolvedBy, USER_ID);
});

test('telegram: an unlinked user, an unverified link and a missing operations link are forbidden', async () => {
  const base = { id: 'm1', user_id: USER_ID, telegram_user_id: String(TG_ID), operations_enabled: true, is_active: true, verified_at: '2026-08-01T00:00:00Z' };
  for (const world of [
    { mapping: null },
    { mapping: { ...base, verified_at: null } },
    { mapping: { ...base, operations_enabled: false } },
  ]) {
    const h = harness({ profile: { is_active: true, is_super_admin: true }, ...world });
    assert.equal((await review(h, { reviewer: tg })).status, 'forbidden');
    assert.equal(h.resolveCalls.length, 0);
  }
});

test('telegram: requireOperationsLink false accepts a verified link without the operations role', async () => {
  const mapping = { id: 'm1', user_id: USER_ID, telegram_user_id: String(TG_ID), operations_enabled: false, is_active: true, verified_at: '2026-08-01T00:00:00Z' };
  const h = harness({ mapping, ...SETTINGS_EDITOR });
  assert.equal((await review(h, { reviewer: tg, requireOperationsLink: false })).status, 'approved');
});

test('telegram: an attendance-only reviewer may resolve attendance types only', async () => {
  const perms = { attendance: { can_view: true, can_edit: true } };
  const ok = harness({ permissions: perms, requestType: 'check_out' });
  assert.equal((await review(ok, { reviewer: tg })).status, 'approved');
  const no = harness({ permissions: perms, requestType: 'iban_update' });
  assert.equal((await review(no, { reviewer: tg })).status, 'forbidden');
});

test('a notice removes the group buttons (empty inline_keyboard) after approval', async () => {
  const h = harness(SETTINGS_EDITOR);
  await review(h, { notice: { chatId: -100123, messageId: 51 } });
  assert.equal(h.edits.length, 1);
  assert.deepEqual(h.edits[0], { chat_id: -100123, message_id: 51, reply_markup: { inline_keyboard: [] } });
});

test('without a notice no group edit is attempted (dashboard keeps #68 open)', async () => {
  const h = harness(SETTINGS_EDITOR);
  assert.equal((await review(h)).status, 'approved');
  assert.equal(h.edits.length, 0);
});

test('a failing group-message edit does not undo or fail the decision', async () => {
  const h = harness(SETTINGS_EDITOR, { editFails: true, resolveResult: { success: true, status: 'rejected' } });
  const res = await review(h, { notice: { chatId: -1, messageId: 2 }, decision: 'reject' });
  assert.equal(res.status, 'rejected');
  assert.equal(h.edits.length, 1);
});

test('already resolved request returns already_resolved, and edits nothing', async () => {
  const h = harness(SETTINGS_EDITOR, { resolveResult: { success: false, reason: 'already_resolved', status: 'resolved' } });
  const res = await review(h, { notice: { chatId: -1, messageId: 2 } });
  assert.equal(res.status, 'already_resolved');
  assert.equal(res.currentStatus, 'resolved');
  assert.equal(h.edits.length, 0);
});

test('unknown request id returns not_found', async () => {
  const h = harness({ ...SETTINGS_EDITOR, requestType: null });
  const res = await review(h);
  assert.equal(res.status, 'not_found');
  assert.equal(h.resolveCalls.length, 0);
});

test('the RPC refusing the type surfaces as forbidden', async () => {
  const h = harness(SETTINGS_EDITOR, { resolveResult: { success: false, reason: 'forbidden_request_type' } });
  const res = await review(h);
  assert.equal(res.status, 'forbidden');
  assert.equal(res.reason, 'forbidden_request_type');
});
