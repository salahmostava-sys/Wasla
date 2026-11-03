import assert from 'node:assert/strict';
import test from 'node:test';

import { TELEGRAM_DELIVERY_OUTCOME, TelegramWebhookError } from '../core/client.js';
import { sendProactiveRiderAlerts } from './alerts.js';

const TODAY = '2026-08-01';

/** One rider with a residency expiry inside the alert window: exactly one document alert. */
const RIDER = {
  id: 'employee-1',
  name: 'Rider',
  telegram_chat_id: 777,
  telegram_notifications_enabled: true,
  preferred_language: 'ar',
  residency_expiry: '2026-08-10',
  license_expiry: null,
  health_insurance_expiry: null,
};

function readQuery(data) {
  const query = {
    select: () => query, eq: () => query, in: () => query, is: () => query, not: () => query,
    gte: () => query, order: () => query, limit: () => query,
    then: (resolve, reject) => Promise.resolve({ data, error: null }).then(resolve, reject),
  };
  return query;
}

function createAlertClient(rider = RIDER) {
  const logs = [];
  const logTable = {
    insert(payload) {
      const conflict = logs.some((row) => row.employee_id === payload.employee_id
        && row.notification_date === payload.notification_date
        && row.message_type === payload.message_type
        && ['pending', 'sent'].includes(row.status));
      const row = conflict ? null : { id: `log-${logs.length + 1}`, ...payload };
      if (row) logs.push(row);
      const result = conflict
        ? { data: null, error: { code: '23505', message: 'duplicate' } }
        : { data: { id: row.id }, error: null };
      return { select: () => ({ single: async () => result, maybeSingle: async () => result }) };
    },
    update(payload) {
      const filters = [];
      const builder = {
        eq(column, value) { filters.push((row) => row[column] === value); return builder; },
        then(resolve) {
          logs.filter((row) => filters.every((filter) => filter(row))).forEach((row) => Object.assign(row, payload));
          return resolve({ error: null });
        },
      };
      return builder;
    },
  };
  return {
    logs,
    from(table) {
      if (table === 'telegram_notification_logs') return logTable;
      if (table === 'employees') return readQuery([rider]);
      return readQuery([]);
    },
  };
}

const ambiguousError = () => new TelegramWebhookError('Telegram request timed out', 504, {
  deliveryOutcome: TELEGRAM_DELIVERY_OUTCOME.AMBIGUOUS,
});

async function runAlerts(client, sendMessage) {
  return sendProactiveRiderAlerts({ adminClient: client, today: TODAY, sendMessage });
}

test('an ambiguous alert failure keeps the claim so a same-day re-run does not resend', async () => {
  const client = createAlertClient();
  let sends = 0;
  const first = await runAlerts(client, async () => { sends += 1; throw ambiguousError(); });
  assert.equal(sends, 1);
  assert.equal(first.sent, 0);
  assert.equal(client.logs.length, 1);
  assert.equal(client.logs[0].status, 'pending');
  assert.equal(client.logs[0].error_message, 'delivery_state_unknown');

  const second = await runAlerts(client, async () => { sends += 1; });
  assert.equal(sends, 1, 'an alert whose delivery state is unknown must never be sent again');
  assert.equal(second.skipped, 1);
});

test('a definite alert failure is marked failed and retried by the next run', async () => {
  const client = createAlertClient();
  let sends = 0;
  const first = await runAlerts(client, async () => {
    sends += 1;
    throw new TelegramWebhookError('Bad Request: chat not found', 400);
  });
  assert.equal(first.failed, 1);
  assert.equal(client.logs[0].status, 'failed');

  const second = await runAlerts(client, async () => { sends += 1; });
  assert.equal(sends, 2);
  assert.equal(second.sent, 1);
  assert.equal(client.logs.at(-1).status, 'sent');
});

test('terminated and absconded riders get no proactive alert; an active sponsored rider still does', async () => {
  for (const sponsorship of ['terminated', 'absconded']) {
    const client = createAlertClient({ ...RIDER, sponsorship_status: sponsorship });
    let sends = 0;
    await runAlerts(client, async () => { sends += 1; });
    assert.equal(sends, 0, `${sponsorship} rider must not be messaged`);
    assert.equal(client.logs.length, 0);
  }
  const client = createAlertClient({ ...RIDER, sponsorship_status: 'not_sponsored' });
  let sends = 0;
  await runAlerts(client, async () => { sends += 1; });
  assert.equal(sends, 1);
});
