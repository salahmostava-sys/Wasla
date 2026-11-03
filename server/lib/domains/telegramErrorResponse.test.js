import assert from 'node:assert/strict';
import test from 'node:test';

import { telegramErrorResponse } from './telegram.js';
import { TelegramRequestError } from '../telegram/outbound/requestError.js';
import { TelegramWebhookError } from '../telegram/core/client.js';

test('an unexpected PostgREST failure is answered with a fixed 500 message', () => {
  const response = telegramErrorResponse(new Error('relation "public.telegram_settings" does not exist'));
  assert.deepEqual(response, { status: 500, body: { error: 'Internal server error' } });
});

test('a Telegram API rejection does not echo Telegram\'s description to the browser', () => {
  const response = telegramErrorResponse(new TelegramWebhookError('Bad Request: chat not found (bot123:secret)', 502));
  assert.equal(response.status, 502);
  assert.doesNotMatch(response.body.error, /chat not found|bot123|secret/u);
});

test('a plain Error with a 5xx status is not echoed either', () => {
  const response = telegramErrorResponse(Object.assign(new Error('operations Telegram bot is not configured'), { status: 503 }));
  assert.deepEqual(response, { status: 503, body: { error: 'Internal server error' } });
});

test('intended TelegramRequestError messages are kept, including 5xx ones', () => {
  assert.deepEqual(
    telegramErrorResponse(new TelegramRequestError('Telegram bot token is not configured', 503)),
    { status: 503, body: { error: 'Telegram bot token is not configured' } },
  );
  assert.deepEqual(
    telegramErrorResponse(new TelegramRequestError('You do not have permission to use this Telegram action', 403)),
    { status: 403, body: { error: 'You do not have permission to use this Telegram action' } },
  );
});

test('a TelegramRequestError carrying Telegram\'s own description (502) gets a fixed message', () => {
  // postTelegramMessage builds this error from the description Telegram returned.
  const response = telegramErrorResponse(
    new TelegramRequestError('Forbidden: bot was blocked by the user 123456789:AAH-secret-token-value', 502),
  );
  assert.deepEqual(response, { status: 502, body: { error: 'Telegram request failed' } });
});

test('a gateway timeout from Telegram is not echoed either', () => {
  const response = telegramErrorResponse(new TelegramRequestError('Gateway Timeout: upstream detail', 504));
  assert.deepEqual(response, { status: 504, body: { error: 'Telegram request failed' } });
});

test('semantic 4xx errors keep their message', () => {
  assert.deepEqual(
    telegramErrorResponse(Object.assign(new Error('Delivery not found'), { status: 404 })),
    { status: 404, body: { error: 'Delivery not found' } },
  );
});
