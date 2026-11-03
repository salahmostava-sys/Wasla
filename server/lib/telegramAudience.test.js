import assert from 'node:assert/strict';
import test from 'node:test';

import { executeTelegramBroadcast } from './domains/telegram.js';
import { isTelegramAudienceEligible, readTelegramAudience } from './telegram/outbound/audience.js';

const rows = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'أحمد علي',
    status: 'active',
    telegram_chat_id: 101,
    telegram_username: 'ahmed_rider',
    telegram_notifications_enabled: true,
    telegram_first_used_at: '2026-07-01T08:00:00.000Z',
    telegram_last_used_at: '2026-07-31T08:00:00.000Z',
    telegram_usage_count: 12,
    telegram_last_action: 'orders',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'محمد حسن',
    status: 'active',
    telegram_chat_id: 202,
    telegram_username: null,
    telegram_notifications_enabled: false,
    telegram_first_used_at: null,
    telegram_last_used_at: null,
    telegram_usage_count: 0,
    telegram_last_action: null,
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'محمود سالم',
    status: 'inactive',
    telegram_chat_id: 303,
    telegram_username: null,
    telegram_notifications_enabled: true,
    telegram_first_used_at: null,
    telegram_last_used_at: null,
    telegram_usage_count: 0,
    telegram_last_action: null,
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    name: 'علي سعد',
    status: 'active',
    telegram_chat_id: null,
    telegram_username: null,
    telegram_notifications_enabled: true,
    telegram_first_used_at: null,
    telegram_last_used_at: null,
    telegram_usage_count: 0,
    telegram_last_action: null,
  },
];

function employeesQuery(sourceRows) {
  let filtered = [...sourceRows];
  let rangeStart = 0;
  let rangeEnd = Number.POSITIVE_INFINITY;
  const query = {
    select() { return this; },
    order() { return this; },
    range(from, to) { rangeStart = from; rangeEnd = to; return this; },
    in(field, values) { filtered = filtered.filter((row) => values.includes(row[field])); return this; },
    not(field, operator) {
      if (operator === 'is') filtered = filtered.filter((row) => row[field] !== null);
      return this;
    },
    then(resolve, reject) {
      const data = filtered.slice(rangeStart, rangeEnd + 1);
      return Promise.resolve({ data, error: null }).then(resolve, reject);
    },
  };
  return query;
}

function createAdminClient() {
  const deliveryLogs = [];
  return {
    deliveryLogs,
    from(table) {
      if (table === 'employees') return employeesQuery(rows);
      if (table === 'telegram_notification_logs') {
        return {
          async insert(row) {
            deliveryLogs.push(row);
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  };
}

test('Telegram audience separates linked, active and messageable employees', async () => {
  const audience = await readTelegramAudience(createAdminClient());

  assert.equal(audience.linked, 3);
  assert.equal(audience.eligible, 1);
  assert.equal(audience.used, 1);
  assert.equal(audience.rows[0].employee_name, 'أحمد علي');
  assert.equal(audience.rows[0].last_action, 'orders');
});

test('broadcast personalizes each eligible message and reports every skipped recipient', async () => {
  const adminClient = createAdminClient();
  const originalFetch = globalThis.fetch;
  const telegramPayloads = [];
  globalThis.fetch = async (_url, init) => {
    telegramPayloads.push(JSON.parse(init.body));
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 42 } }) };
  };

  try {
    const result = await executeTelegramBroadcast(
      adminClient,
      { bot_token: '123456789:valid-test-token', enabled: true },
      {
        action: 'broadcast',
        employee_ids: rows.map((row) => row.id),
        text: 'مرحبًا {EMPLOYEE_NAME}، راجع آخر تحديث.',
      },
    );

    assert.equal(result.requested, 4);
    assert.equal(result.sent, 1);
    assert.deepEqual(result.skipped, {
      unknown: 0,
      not_linked: 1,
      notifications_disabled: 1,
      inactive: 1,
    });
    assert.equal(telegramPayloads[0].chat_id, 101);
    assert.equal(telegramPayloads[0].text, 'مرحبًا أحمد علي، راجع آخر تحديث.');
    assert.equal(adminClient.deliveryLogs[0].message_type, 'admin_broadcast');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('a terminated or absconded rider is never in the outbound audience', () => {
  const base = { telegram_chat_id: 1, telegram_notifications_enabled: true, status: 'active' };
  assert.equal(isTelegramAudienceEligible({ ...base, sponsorship_status: 'not_sponsored' }), true);
  assert.equal(isTelegramAudienceEligible({ ...base, sponsorship_status: 'terminated' }), false);
  assert.equal(isTelegramAudienceEligible({ ...base, sponsorship_status: 'absconded' }), false);
});
