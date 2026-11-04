import assert from 'node:assert/strict';
import test from 'node:test';

import { sendTelegramDelivery } from '../telegram/outbound/notificationLog.js';

const DAILY_DELIVERY_REQUEST = {
  action: 'rider_daily',
  employee_id: 'employee-1',
  notification_date: '2026-09-02',
  daily_orders: 4,
  month_total: 40,
  target: 100,
};

function createDailySendClient() {
  const logs = [];

  return {
    logs,
    from(table) {
      if (table === 'employees') {
        return {
          select() { return this; },
          eq() { return this; },
          async maybeSingle() {
            return {
              data: {
                id: 'employee-1',
                name: 'Rider',
                telegram_chat_id: '12345',
                telegram_notifications_enabled: true,
              },
              error: null,
            };
          },
        };
      }
      if (table !== 'telegram_notification_logs') throw new Error(`Unexpected table: ${table}`);

      const builder = {
        insert(payload) {
          const conflict = logs.some((row) => row.employee_id === payload.employee_id
            && row.notification_date === payload.notification_date
            && row.message_type === payload.message_type
            && ['pending', 'sent'].includes(row.status));
          if (conflict) {
            return { select: () => ({ single: async () => ({ data: null, error: { code: '23505', message: 'duplicate' } }) }) };
          }
          const row = { id: `log-${logs.length + 1}`, created_at: new Date().toISOString(), ...payload };
          logs.push(row);
          return { select: () => ({ single: async () => ({ data: { id: row.id }, error: null }) }) };
        },
        update(payload) {
          const updateFilters = [];
          const updateBuilder = {
            eq(column, value) { updateFilters.push((row) => row[column] === value); return updateBuilder; },
            then(resolve) {
              logs.filter((row) => updateFilters.every((filter) => filter(row)))
                .forEach((row) => Object.assign(row, payload));
              return resolve({ error: null });
            },
          };
          return updateBuilder;
        },
      };
      return builder;
    },
  };
}

test('daily Telegram success settles the unique claim as sent', async () => {
  const client = createDailySendClient();
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ ok: true, result: { message_id: 17 } }),
  });
  try {
    const result = await sendTelegramDelivery(client, { bot_token: 'TEST', enabled: true }, DAILY_DELIVERY_REQUEST);
    assert.equal(result.success, true);
    assert.equal(client.logs[0].status, 'sent');
  } finally {
    global.fetch = originalFetch;
  }
});

test('confirmed Telegram rejection settles the daily claim as failed', async () => {
  const client = createDailySendClient();
  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: false, json: async () => ({ ok: false, description: 'chat not found' }) });
  try {
    await assert.rejects(
      sendTelegramDelivery(client, { bot_token: 'TEST', enabled: true }, DAILY_DELIVERY_REQUEST),
      /chat not found/u,
    );
    assert.equal(client.logs[0].status, 'failed');
  } finally {
    global.fetch = originalFetch;
  }
});

test('ambiguous daily transport failure stays duplicate-blocking and cannot be stale-reclaimed', async () => {
  const client = createDailySendClient();
  const originalFetch = global.fetch;
  let telegramCalls = 0;
  global.fetch = async () => {
    telegramCalls += 1;
    throw new TypeError('connection lost after dispatch');
  };
  try {
    await assert.rejects(sendTelegramDelivery(client, { bot_token: 'TEST', enabled: true }, DAILY_DELIVERY_REQUEST));
    assert.equal(client.logs[0].status, 'pending');
    assert.equal(client.logs[0].error_message, 'delivery_state_unknown');

    client.logs[0].created_at = '2026-01-01T00:00:00.000Z';
    // Even if recording the marker were unavailable, age alone must never make
    // a side-effecting claim safe to replay.
    delete client.logs[0].error_message;
    const duplicate = await sendTelegramDelivery(client, { bot_token: 'TEST', enabled: true }, DAILY_DELIVERY_REQUEST);
    assert.deepEqual(duplicate, { success: true, alreadySent: true });
    assert.equal(telegramCalls, 1, 'an ambiguous operation must never be sent again automatically');
  } finally {
    global.fetch = originalFetch;
  }
});

const SEND_SETTINGS = { bot_token: 'TEST', enabled: true };

test('a 5xx ok:false daily reply keeps the claim pending, is not retried as plain text and is not resent', async () => {
  const client = createDailySendClient();
  const originalFetch = global.fetch;
  let telegramCalls = 0;
  global.fetch = async () => {
    telegramCalls += 1;
    return { ok: false, status: 502, json: async () => ({ ok: false, description: 'Bad Gateway' }) };
  };
  try {
    await assert.rejects(sendTelegramDelivery(client, SEND_SETTINGS, DAILY_DELIVERY_REQUEST));
    assert.equal(telegramCalls, 1, 'the unformatted fallback must not fire after an ambiguous reply');
    assert.equal(client.logs[0].status, 'pending');
    assert.equal(client.logs[0].error_message, 'delivery_state_unknown');

    const duplicate = await sendTelegramDelivery(client, SEND_SETTINGS, DAILY_DELIVERY_REQUEST);
    assert.deepEqual(duplicate, { success: true, alreadySent: true });
    assert.equal(telegramCalls, 1);
  } finally {
    global.fetch = originalFetch;
  }
});

for (const status of [400, 403, 429]) {
  test(`a ${status} ok:false daily reply is a confirmed failure that releases the claim`, async () => {
    const client = createDailySendClient();
    const originalFetch = global.fetch;
    global.fetch = async () => ({ ok: false, status, json: async () => ({ ok: false, description: 'rejected by telegram' }) });
    try {
      await assert.rejects(sendTelegramDelivery(client, SEND_SETTINGS, DAILY_DELIVERY_REQUEST), /rejected by telegram/u);
      assert.equal(client.logs[0].status, 'failed');
    } finally {
      global.fetch = originalFetch;
    }
  });
}

test('a 5xx on the plain-text fallback is also ambiguous', async () => {
  const client = createDailySendClient();
  const originalFetch = global.fetch;
  let telegramCalls = 0;
  global.fetch = async () => {
    telegramCalls += 1;
    return telegramCalls === 1
      ? { ok: false, status: 400, json: async () => ({ ok: false, description: "Bad Request: can't parse entities" }) }
      : { ok: false, status: 503, json: async () => ({ ok: false, description: 'Service Unavailable' }) };
  };
  try {
    await assert.rejects(sendTelegramDelivery(client, SEND_SETTINGS, DAILY_DELIVERY_REQUEST));
    assert.equal(telegramCalls, 2);
    assert.equal(client.logs[0].status, 'pending');
    assert.equal(client.logs[0].error_message, 'delivery_state_unknown');
  } finally {
    global.fetch = originalFetch;
  }
});
