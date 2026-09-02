import assert from 'node:assert/strict';
import test from 'node:test';
import {
  callTelegramBotEnvelope,
  fetchTelegram,
  TelegramWebhookError,
} from './client.js';

test('Telegram client aborts a request that exceeds its deadline', async () => {
  let requestSignal;
  const hangingFetch = (_url, init) => {
    requestSignal = init.signal;
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      }, { once: true });
    });
  };

  await assert.rejects(
    fetchTelegram('https://api.telegram.org/test', {}, hangingFetch, 5),
    (error) => error instanceof TelegramWebhookError
      && error.status === 504
      && error.message === 'Telegram request timed out',
  );
  assert.equal(requestSignal instanceof AbortSignal, true);
  assert.equal(requestSignal.aborted, true);
});

test('Telegram client preserves successful response handling with a deadline', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ ok: true, result: { message_id: 7 } }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

  const result = await callTelegramBotEnvelope(
    'test-token',
    'sendMessage',
    { chat_id: 1 },
    fetchImpl,
  );

  assert.deepEqual(result, { ok: true, result: { message_id: 7 } });
});
