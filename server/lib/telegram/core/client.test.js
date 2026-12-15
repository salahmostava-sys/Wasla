import assert from 'node:assert/strict';
import test from 'node:test';
import {
  callTelegramBot,
  callTelegramBotEnvelope,
  downloadTelegramFile,
  sendTelegramMessage,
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

const FILE_TOKEN = '123456:SECRET-file-token';

test('downloadTelegramFile aborts after the timeout', async () => {
  let signalAborted = false;
  const fetchImpl = (url, init) => {
    if (url.includes('/getFile')) {
      return Promise.resolve(new Response(JSON.stringify({ ok: true, result: { file_path: 'docs/a.xlsx' } })));
    }
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        signalAborted = true;
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      }, { once: true });
    });
  };
  await assert.rejects(
    downloadTelegramFile(FILE_TOKEN, 'file-1', { fetchImpl, timeoutMs: 10 }),
    (error) => error instanceof TelegramWebhookError
      && error.status === 504
      && !error.message.includes(FILE_TOKEN),
  );
  assert.equal(signalAborted, true);
});

test('downloadTelegramFile times out when the body stalls after headers arrive', async () => {
  let cancelled = false;
  const stalledBody = {
    getReader: () => ({
      read: () => new Promise(() => { /* Simulate a stream that never delivers a chunk. */ }),
      cancel: () => { cancelled = true; return Promise.resolve(); },
    }),
  };
  const fetchImpl = (url) => {
    if (url.includes('/getFile')) {
      return Promise.resolve(new Response(JSON.stringify({ ok: true, result: { file_path: 'docs/a.xlsx' } })));
    }
    return Promise.resolve({ ok: true, headers: new Headers(), body: stalledBody });
  };
  const startedAt = Date.now();
  await assert.rejects(
    downloadTelegramFile(FILE_TOKEN, 'file-1', { fetchImpl, timeoutMs: 50 }),
    (error) => error instanceof TelegramWebhookError
      && error.status === 504
      && !error.message.includes(FILE_TOKEN),
  );
  assert.ok(Date.now() - startedAt < 2000, 'must not wait for the stalled body');
  assert.equal(cancelled, true, 'the locked body reader must be cancelled on timeout');
});

test('downloadTelegramFile returns bytes and filePath on success', async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    if (url.includes('/getFile')) {
      return new Response(JSON.stringify({ ok: true, result: { file_path: 'docs/a.xlsx' } }));
    }
    return new Response(new Uint8Array([1, 2, 3]));
  };
  const result = await downloadTelegramFile(FILE_TOKEN, 'file-1', { fetchImpl });
  assert.equal(result.filePath, 'docs/a.xlsx');
  assert.deepEqual([...result.bytes], [1, 2, 3]);
  assert.equal(urls[1], `https://api.telegram.org/file/bot${FILE_TOKEN}/docs/a.xlsx`);
});

test('downloadTelegramFile maps a failed getFile to a TelegramWebhookError without leaking the token', async () => {
  const fetchImpl = async () => new Response(
    JSON.stringify({ ok: false, description: 'Bad Request: file is too big' }),
    { status: 400 },
  );
  await assert.rejects(
    downloadTelegramFile(FILE_TOKEN, 'file-1', { fetchImpl }),
    (error) => error instanceof TelegramWebhookError && !error.message.includes(FILE_TOKEN),
  );
});

test('downloadTelegramFile maps a failed file download to a token-free TelegramWebhookError', async () => {
  const fetchImpl = async (url) => (url.includes('/getFile')
    ? new Response(JSON.stringify({ ok: true, result: { file_path: 'docs/a.xlsx' } }))
    : new Response('nope', { status: 404 }));
  await assert.rejects(
    downloadTelegramFile(FILE_TOKEN, 'file-1', { fetchImpl }),
    (error) => error instanceof TelegramWebhookError
      && error.status === 502
      && !error.message.includes(FILE_TOKEN),
  );
});

test('sendTelegramMessage lives in core/client.js only; telegramWebhook.js no longer re-exports it', async () => {
  const webhook = await import('../../telegramWebhook.js');
  assert.equal(typeof sendTelegramMessage, 'function');
  assert.equal(webhook.sendTelegramMessage, undefined);
});

for (const [status, ambiguous] of [[400, false], [403, false], [429, false], [500, true], [502, true], [503, true]]) {
  test(`callTelegramBot classifies an HTTP ${status} ok:false reply as ${ambiguous ? 'ambiguous' : 'a confirmed failure'}`, async () => {
    const reply = async () => new Response(JSON.stringify({ ok: false, description: 'nope' }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
    await assert.rejects(callTelegramBot('test-token', 'sendMessage', { chat_id: 1 }, reply), (error) => {
      assert.equal(isAmbiguousTelegramError(error), ambiguous);
      assert.equal(error.message, 'nope');
      return true;
    });
  });
}
