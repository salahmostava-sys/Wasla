import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EXECUTIVE_DOMAINS,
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
        return {
          upsert(value) {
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
