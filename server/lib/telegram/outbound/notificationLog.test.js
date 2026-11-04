import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isAmbiguousTelegramError,
  TELEGRAM_DELIVERY_OUTCOME,
  sendTelegramMessage,
  TelegramWebhookError,
} from '../core/client.js';
import { deliverOnce } from './notificationLog.js';

const CLAIM_KEY = {
  employeeId: 'employee-1',
  chatId: '12345',
  messageType: 'document_expiry',
  text: 'alert',
  notificationDate: '2026-08-01',
};

function createLedgerClient() {
  const logs = [];
  return {
    logs,
    from(table) {
      assert.equal(table, 'telegram_notification_logs');
      return {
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
          return { select: () => ({ single: async () => result }) };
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
    },
  };
}

const ambiguousError = () => new TelegramWebhookError('Telegram request timed out', 504, {
  deliveryOutcome: TELEGRAM_DELIVERY_OUTCOME.AMBIGUOUS,
});

test('an ambiguous send keeps the claim and is not resent', async () => {
  const client = createLedgerClient();
  let sends = 0;
  const send = async () => { sends += 1; throw ambiguousError(); };
  assert.equal(isAmbiguousTelegramError(ambiguousError()), true);

  const first = await deliverOnce(client, { claimKey: CLAIM_KEY, send });
  const second = await deliverOnce(client, { claimKey: CLAIM_KEY, send });

  assert.equal(first.outcome, 'ambiguous');
  assert.equal(sends, 1, 'the second call must not reach Telegram');
  assert.equal(second.outcome, 'skipped');
  assert.equal(client.logs.length, 1);
  assert.equal(client.logs[0].status, 'pending');
  assert.equal(client.logs[0].error_message, 'delivery_state_unknown');
});

test('a definite failure releases the claim and a retry sends', async () => {
  const client = createLedgerClient();
  let sends = 0;
  const first = await deliverOnce(client, {
    claimKey: CLAIM_KEY,
    send: async () => { sends += 1; throw new TelegramWebhookError('Bad Request: chat not found', 400); },
  });
  assert.equal(first.outcome, 'failed');
  assert.equal(client.logs[0].status, 'failed');
  assert.match(client.logs[0].error_message, /chat not found/u);

  const second = await deliverOnce(client, {
    claimKey: CLAIM_KEY,
    send: async () => { sends += 1; return { messageId: 9 }; },
  });
  assert.equal(second.outcome, 'sent');
  assert.equal(sends, 2);
});

test('success settles as sent, returns the response and is not resent', async () => {
  const client = createLedgerClient();
  let sends = 0;
  const send = async () => { sends += 1; return { messageId: 42 }; };

  const first = await deliverOnce(client, { claimKey: CLAIM_KEY, send });
  const second = await deliverOnce(client, { claimKey: CLAIM_KEY, send });

  assert.deepEqual(first, { outcome: 'sent', response: { messageId: 42 } });
  assert.equal(client.logs[0].status, 'sent');
  assert.equal(client.logs[0].chat_id, 12345, 'chat_id is a BIGINT column and is written as a number');
  assert.equal(second.outcome, 'skipped');
  assert.equal(sends, 1);
});

test('a Telegram 5xx ok:false reply keeps the claim unresolved and is not resent', async () => {
  const client = createLedgerClient();
  let sends = 0;
  const send = async () => {
    sends += 1;
    return sendTelegramMessage('token', 12345, 'hello', {
      fetchImpl: async () => new Response(JSON.stringify({ ok: false, description: 'Internal Server Error' }), { status: 500 }),
    });
  };

  const first = await deliverOnce(client, { claimKey: CLAIM_KEY, send });
  await deliverOnce(client, { claimKey: CLAIM_KEY, send });

  assert.equal(first.outcome, 'ambiguous');
  assert.equal(sends, 1);
  assert.equal(client.logs[0].status, 'pending');
  assert.equal(client.logs[0].error_message, 'delivery_state_unknown');
});

test('a Telegram 4xx ok:false reply is a confirmed failure that releases the claim', async () => {
  const client = createLedgerClient();
  const send = () => sendTelegramMessage('token', 12345, 'hello', {
    fetchImpl: async () => new Response(JSON.stringify({ ok: false, description: 'chat not found' }), { status: 400 }),
  });

  const result = await deliverOnce(client, { claimKey: CLAIM_KEY, send });

  assert.equal(result.outcome, 'failed');
  assert.equal(client.logs[0].status, 'failed');
});
