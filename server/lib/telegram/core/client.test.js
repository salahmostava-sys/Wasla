import assert from 'node:assert/strict';
import test from 'node:test';
import {
  callTelegramBotEnvelope,
  fetchTelegram,
  isAmbiguousTelegramError,
  TelegramWebhookError,
} from './client.js';

test('Telegram JSON requests use the 15-second default deadline', async () => {
  const originalSetTimeout = global.setTimeout;
  let deadline;
  global.setTimeout = (callback, timeout, ...args) => {
    deadline = timeout;
    return originalSetTimeout(callback, timeout, ...args);
  };
  try {
    await fetchTelegram('https://api.telegram.org/test', {}, async () => new Response('{}'));
    assert.equal(deadline, 15_000);
  } finally {
    global.setTimeout = originalSetTimeout;
  }
});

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

test('Telegram client clears its deadline after an early successful response', async () => {
  let requestSignal;
  const result = await fetchTelegram('https://api.telegram.org/test', {}, async (_url, init) => {
    requestSignal = init.signal;
    return new Response('{}', { status: 200 });
  }, 5);

  assert.equal(result.ok, true);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(requestSignal.aborted, false, 'a cleared timer must not abort a completed request');
});

test('connection loss is classified as an ambiguous Telegram outcome', async () => {
  await assert.rejects(
    fetchTelegram('https://api.telegram.org/test', {}, async () => {
      throw new TypeError('connection lost');
    }),
    (error) => error.status === 502 && isAmbiguousTelegramError(error),
  );
});

test('caller cancellation is composed with the internal Telegram deadline', async () => {
  const caller = new AbortController();
  let transportSignal;
  const pending = fetchTelegram('https://api.telegram.org/test', { signal: caller.signal }, (_url, init) => {
    transportSignal = init.signal;
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
    });
  });
  caller.abort();

  await assert.rejects(pending, isAmbiguousTelegramError);
  assert.equal(transportSignal.aborted, true);
});

test('non-2xx Telegram envelopes remain confirmed responses', async () => {
  const result = await callTelegramBotEnvelope('test-token', 'sendMessage', { chat_id: 1 }, async () => (
    new Response(JSON.stringify({ ok: false, description: 'chat not found' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  ));

  assert.deepEqual(result, { ok: false, description: 'chat not found' });
});

test('an unreadable Telegram response is ambiguous for a side-effecting caller', async () => {
  await assert.rejects(
    callTelegramBotEnvelope('test-token', 'sendMessage', { chat_id: 1 }, async () => (
      new Response('not-json', { status: 200 })
    )),
    isAmbiguousTelegramError,
  );
});
