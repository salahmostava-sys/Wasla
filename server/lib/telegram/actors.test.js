import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createTelegramLinkChallenge,
  EXECUTIVE_DOMAINS,
  hasEffectiveWaslaPermission,
  hashTelegramLinkCode,
  permissionForTelegramCapability,
  validateExecutiveDomains,
  verifyTelegramLinkChallenge,
} from './actors.js';

test('link codes are stored only as deterministic SHA-256 hashes', () => {
  const hash = hashTelegramLinkCode('ABCD-EFGH');
  assert.match(hash, /^[a-f0-9]{64}$/u);
  assert.equal(hashTelegramLinkCode('ABCD-EFGH'), hash);
  assert.notEqual(hash, 'ABCD-EFGH');
});

test('executive domains are explicit and reject wildcard aliases', () => {
  assert.deepEqual(validateExecutiveDomains(['executive.summary', 'executive.fleet']), [
    'executive.summary', 'executive.fleet',
  ]);
  for (const denied of ['*', 'all', 'full_access', 'executive.unknown']) {
    assert.throws(() => validateExecutiveDomains([denied]), /executive domain/iu);
  }
  assert.ok(EXECUTIVE_DOMAINS.includes('executive.finance.payroll'));
});

test('capabilities map to canonical Wasla permission modules', () => {
  assert.deepEqual(permissionForTelegramCapability('operations.requests.iban.review'), { key: 'settings', field: 'can_edit' });
  assert.deepEqual(permissionForTelegramCapability('operations.orders.summary'), { key: 'orders', field: 'can_view' });
  assert.deepEqual(permissionForTelegramCapability('executive.finance.payroll'), { key: 'salaries', field: 'can_view' });
  assert.equal(permissionForTelegramCapability('executive.unknown'), null);
});

/**
 * Admin client for hasEffectiveWaslaPermission: one profile, explicit rows by key,
 * and the roles the user holds. Records every table read.
 */
function permissionClient({ profile = { is_active: true, is_super_admin: false }, rows = {}, roles = [] } = {}) {
  const tablesRead = [];
  return {
    tablesRead,
    from(table) {
      tablesRead.push(table);
      const filters = {};
      const query = {
        select() { return query; },
        eq(column, value) { filters[column] = value; return query; },
        maybeSingle() {
          if (table === 'profiles') return Promise.resolve({ data: profile, error: null });
          if (table === 'user_permissions') return Promise.resolve({ data: rows[filters.permission_key] ?? null, error: null });
          return Promise.resolve({ data: null, error: null });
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

const SETTINGS_EDIT = { key: 'settings', field: 'can_edit' };

test('effective permission: an explicit row decides, allow and deny alike', async () => {
  assert.equal(await hasEffectiveWaslaPermission(
    permissionClient({ rows: { settings: { can_view: true, can_edit: true } } }), 'u1', SETTINGS_EDIT,
  ), true);
  assert.equal(await hasEffectiveWaslaPermission(
    permissionClient({ rows: { settings: { can_view: true, can_edit: false } }, roles: ['admin'] }), 'u1', SETTINGS_EDIT,
  ), false, 'an explicit deny wins over the admin role');
});

test('effective permission: a missing row denies whatever the role, and roles are never read', async () => {
  for (const roles of [['admin'], ['hr'], ['operations', 'admin'], []]) {
    const client = permissionClient({ roles });
    assert.equal(await hasEffectiveWaslaPermission(client, 'u1', SETTINGS_EDIT), false, roles.join(','));
    assert.equal(await hasEffectiveWaslaPermission(client, 'u1', { key: 'attendance', field: 'can_edit' }), false);
    assert.ok(!client.tablesRead.includes('user_roles'), 'no role-template lookup');
  }
});

test('effective permission: Super Admin allows without a row; an inactive profile denies despite one', async () => {
  assert.equal(await hasEffectiveWaslaPermission(
    permissionClient({ profile: { is_active: true, is_super_admin: true } }), 'u1', SETTINGS_EDIT,
  ), true);
  for (const profile of [{ is_active: false, is_super_admin: true }, { is_active: false, is_super_admin: false }, null]) {
    assert.equal(await hasEffectiveWaslaPermission(
      permissionClient({ profile, rows: { settings: { can_view: true, can_edit: true } } }), 'u1', SETTINGS_EDIT,
    ), false);
  }
});

test('effective permission: no user, no key or an unsupported field denies without a lookup', async () => {
  const client = permissionClient({ profile: { is_active: true, is_super_admin: true } });
  assert.equal(await hasEffectiveWaslaPermission(client, null, SETTINGS_EDIT), false);
  assert.equal(await hasEffectiveWaslaPermission(client, 'u1', { field: 'can_edit' }), false);
  assert.equal(await hasEffectiveWaslaPermission(client, 'u1', { key: 'settings', field: 'can_delete' }), false);
  assert.deepEqual(client.tablesRead, []);
});

test('actor verification atomically claims the one-time link code before mapping', async () => {
  const calls = [];
  const now = new Date('2026-08-21T12:00:00.000Z');
  const adminClient = {
    async rpc(name, params) {
      calls.push({ name, params });
      return {
        data: [{
          id: 'challenge-1', user_id: 'user-1', requested_roles: ['operations'],
          executive_domains: [], created_by: 'admin-1',
        }],
        error: null,
      };
    },
    from(table) {
      if (table === 'telegram_actor_mappings') {
        const read = {
          select() { return read; },
          eq() { return read; },
          async maybeSingle() { return { data: null, error: null }; },
        };
        return {
          select() { return read; },
          insert(value) {
            calls.push({ table, value });
            return {
              select() {
                return {
                  async single() {
                    return { data: { id: 'mapping-1', user_id: 'user-1', operations_enabled: true }, error: null };
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'admin_action_log') {
        return { async insert(value) { calls.push({ table, value }); return { error: null }; } };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const result = await verifyTelegramLinkChallenge(adminClient, {
    code: 'ABCD-EFGH', telegramUserId: '700001', now, botRole: 'operations',
  });

  assert.equal(result.verified, true);
  assert.deepEqual(calls[0], {
    name: 'claim_telegram_link_challenge',
    params: {
      p_code_hash: hashTelegramLinkCode('ABCD-EFGH'),
      p_bot_role: 'operations',
      p_used_at: now.toISOString(),
    },
  });
  assert.equal(calls.filter((call) => call.table === 'telegram_actor_mappings').length, 1);
});

/**
 * A claimed challenge for user-1 plus a telegram_actor_mappings fake that records
 * every write with the filters it was guarded by. `existing` is what the pre-write
 * read of the user's mapping sees; `updateData` is what a guarded update matched.
 */
function verifyClient({ existing = null, updateData = undefined, insertError = null } = {}) {
  const writes = [];
  const audits = [];
  const columns = 'id, user_id, operations_enabled, executive_enabled, executive_domains, verified_at';
  const adminClient = {
    async rpc() {
      return {
        data: [{
          id: 'challenge-1', user_id: 'user-1', requested_roles: ['operations'],
          executive_domains: [], created_by: 'user-1',
        }],
        error: null,
      };
    },
    from(table) {
      if (table === 'admin_action_log') {
        return { async insert(value) { audits.push(value); return { error: null }; } };
      }
      if (table !== 'telegram_actor_mappings') throw new Error(`Unexpected table ${table}`);
      const read = {
        select() { return read; },
        eq() { return read; },
        async maybeSingle() { return { data: existing, error: null }; },
      };
      return {
        select() { return read; },
        upsert(value, options) {
          writes.push({ op: 'upsert', value, options });
          return { select() { return { async single() { return { data: { id: 'mapping-1', ...value }, error: null }; } }; } };
        },
        update(value) {
          const write = { op: 'update', value, filters: [] };
          writes.push(write);
          const chain = {
            eq(column, filterValue) { write.filters.push([column, filterValue]); return chain; },
            select(selected) { assert.equal(selected, columns); return chain; },
            async maybeSingle() {
              return { data: updateData === undefined ? { id: 'mapping-1', ...value } : updateData, error: null };
            },
          };
          return chain;
        },
        insert(value) {
          writes.push({ op: 'insert', value });
          return {
            select() {
              return {
                async single() {
                  return insertError ? { data: null, error: insertError } : { data: { id: 'mapping-2', ...value }, error: null };
                },
              };
            },
          };
        },
      };
    },
  };
  return { adminClient, writes, audits };
}

test('redeeming a code never re-points an active verified link to another Telegram account', async () => {
  const { adminClient, writes, audits } = verifyClient({
    existing: { id: 'mapping-1', telegram_user_id: '700002', is_active: true, verified_at: '2026-08-01T00:00:00.000Z' },
  });
  const result = await verifyTelegramLinkChallenge(adminClient, {
    code: 'ABCD-EFGH', telegramUserId: '700001', botRole: 'operations',
  });
  assert.deepEqual(result, { verified: false, reason: 'wasla_account_already_linked' });
  assert.deepEqual(writes, [], 'the active mapping is neither upserted nor updated');
  assert.deepEqual(audits, []);
});

test('a revoked link is re-pointed only through an update guarded on it still being inactive', async () => {
  const { adminClient, writes } = verifyClient({
    existing: { id: 'mapping-1', telegram_user_id: '700002', is_active: false, verified_at: '2026-08-01T00:00:00.000Z' },
  });
  const result = await verifyTelegramLinkChallenge(adminClient, {
    code: 'ABCD-EFGH', telegramUserId: '700001', botRole: 'operations',
  });
  assert.equal(result.verified, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].op, 'update');
  assert.deepEqual(writes[0].filters, [['user_id', 'user-1'], ['is_active', false]]);
  assert.equal(writes[0].value.telegram_user_id, '700001');
});

test('a link verified concurrently between the check and the write is not replaced', async () => {
  // The read saw a revoked mapping, but by the time the guarded update ran another
  // redemption had re-activated it for a different account: the guard matches no row.
  const { adminClient, writes, audits } = verifyClient({
    existing: { id: 'mapping-1', telegram_user_id: '700002', is_active: false, verified_at: '2026-08-01T00:00:00.000Z' },
    updateData: null,
  });
  const result = await verifyTelegramLinkChallenge(adminClient, {
    code: 'ABCD-EFGH', telegramUserId: '700001', botRole: 'operations',
  });
  assert.deepEqual(result, { verified: false, reason: 'wasla_account_already_linked' });
  assert.deepEqual(writes.map((write) => write.op), ['update'], 'no fallback upsert or insert');
  assert.deepEqual(audits, []);
});

test('a first link is inserted, and a mapping created concurrently for the user is reported, not overwritten', async () => {
  const { adminClient, writes } = verifyClient({
    insertError: { code: '23505', message: 'duplicate key value violates unique constraint "telegram_actor_mappings_user_id_key"' },
  });
  const result = await verifyTelegramLinkChallenge(adminClient, {
    code: 'ABCD-EFGH', telegramUserId: '700001', botRole: 'operations',
  });
  assert.deepEqual(result, { verified: false, reason: 'wasla_account_already_linked' });
  assert.deepEqual(writes.map((write) => write.op), ['insert']);
});

test('a Telegram account already linked to another Wasla user is refused on insert', async () => {
  const { adminClient } = verifyClient({
    insertError: { code: '23505', message: 'duplicate key value violates unique constraint "telegram_actor_mappings_telegram_user_id_key"' },
  });
  const result = await verifyTelegramLinkChallenge(adminClient, {
    code: 'ABCD-EFGH', telegramUserId: '700001', botRole: 'operations',
  });
  assert.deepEqual(result, { verified: false, reason: 'telegram_account_already_linked' });
});

test('an unclaimed actor link code performs no mapping write', async () => {
  let wrote = false;
  const adminClient = {
    async rpc() { return { data: [], error: null }; },
    from() { wrote = true; throw new Error('must not write'); },
  };
  const result = await verifyTelegramLinkChallenge(adminClient, {
    code: 'ABCD-EFGH', telegramUserId: '700001', botRole: 'operations',
  });
  assert.deepEqual(result, { verified: false, reason: 'invalid_expired_or_wrong_role' });
  assert.equal(wrote, false);
});

function linkChallengeClient({ existingMapping = null } = {}) {
  const calls = [];
  const adminClient = {
    from(table) {
      if (table === 'telegram_actor_mappings') {
        const query = {
          select() { return query; },
          eq(column, value) { calls.push({ table, op: 'eq', column, value }); return query; },
          async maybeSingle() { return { data: existingMapping, error: null }; },
        };
        return query;
      }
      if (table === 'telegram_link_challenges') {
        return {
          update(value) {
            calls.push({ table, op: 'update', value });
            const chain = { eq() { return chain; }, async is() { return { error: null }; } };
            return chain;
          },
          insert(value) {
            calls.push({ table, op: 'insert', value });
            return {
              select() {
                return { async single() { return { data: { id: 'challenge-9', expires_at: value.expires_at }, error: null }; } };
              },
            };
          },
        };
      }
      if (table === 'admin_action_log') {
        return { async insert(value) { calls.push({ table, op: 'insert', value }); return { error: null }; } };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };
  return { adminClient, calls };
}

test('a link code is never issued for another Wasla user', async () => {
  const { adminClient, calls } = linkChallengeClient();
  await assert.rejects(
    () => createTelegramLinkChallenge(adminClient, {
      userId: 'victim-user', roles: ['operations'], createdBy: 'admin-1',
    }),
    (error) => {
      assert.equal(error.status, 403);
      assert.doesNotMatch(error.message, /[A-F0-9]{10}/u);
      return true;
    },
  );
  assert.deepEqual(calls, [], 'no challenge is retired, written or audited');
});

test('an active verified mapping is not silently replaced by a new link code', async () => {
  const { adminClient, calls } = linkChallengeClient({
    existingMapping: { id: 'mapping-1', is_active: true, verified_at: '2026-08-01T00:00:00.000Z' },
  });
  await assert.rejects(
    () => createTelegramLinkChallenge(adminClient, {
      userId: 'admin-1', roles: ['operations'], createdBy: 'admin-1',
    }),
    (error) => error.status === 409,
  );
  assert.equal(calls.filter((call) => call.table === 'telegram_link_challenges').length, 0);
});

test('the account owner receives a ten-minute code that is stored only as a hash', async () => {
  const { adminClient, calls } = linkChallengeClient();
  const now = new Date('2026-08-21T12:00:00.000Z');
  const result = await createTelegramLinkChallenge(adminClient, {
    userId: 'admin-1', roles: ['operations'], createdBy: 'admin-1', now,
    randomBytesImpl: () => Buffer.from('a1b2c3d4e5', 'hex'),
  });
  assert.equal(result.code, 'A1B2C3D4E5');
  assert.equal(result.expires_at, '2026-08-21T12:10:00.000Z');
  const inserted = calls.find((call) => call.table === 'telegram_link_challenges' && call.op === 'insert').value;
  assert.equal(inserted.code_hash, hashTelegramLinkCode('A1B2C3D4E5'));
  assert.doesNotMatch(JSON.stringify(inserted), /A1B2C3D4E5/u);
});
