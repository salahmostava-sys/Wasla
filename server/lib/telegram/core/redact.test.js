/**
 * Token secrecy (§34): no response, error or log line may carry a bot token.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { REDACTED, redactDeep, redactTokens, redactingLogger } from './redact.js';

const TOKEN = '123456789:AAHfake_token_value_for_tests_abcd';

test('a bare token is redacted', () => {
  assert.equal(redactTokens(TOKEN), REDACTED);
  assert.ok(!redactTokens(TOKEN).includes(TOKEN));
});

test('a token embedded in a Telegram API URL is redacted', () => {
  // The realistic leak: fetch or Telegram quotes the request URL in an error.
  const cases = [
    `https://api.telegram.org/bot${TOKEN}/sendMessage`,
    `https://api.telegram.org/file/bot${TOKEN}/photos/file_1.jpg`,
    `request to https://api.telegram.org/bot${TOKEN}/getFile failed`,
    `ENOTFOUND api.telegram.org/bot${TOKEN}/setWebhook`,
  ];
  for (const input of cases) {
    const output = redactTokens(input);
    assert.ok(!output.includes(TOKEN), input);
    assert.ok(output.includes(REDACTED), input);
  }
});

test('several tokens in one string are all redacted', () => {
  const other = '987654321:BBGanother_token_value_for_tests1';
  const output = redactTokens(`${TOKEN} then ${other}`);
  assert.ok(!output.includes(TOKEN));
  assert.ok(!output.includes(other));
});

test('ordinary text is untouched', () => {
  for (const input of ['no token here', 'employee 8d3f7444-7e9c-4f11-87aa-d92726b2dede', '/find أحمد', '']) {
    assert.equal(redactTokens(input), input);
  }
});

test('a nested error message is redacted', () => {
  const error = new Error(`fetch failed for https://api.telegram.org/bot${TOKEN}/sendMessage`);
  const serialized = JSON.stringify(redactDeep({ status: 502, error }));
  assert.ok(!serialized.includes(TOKEN));
  assert.ok(serialized.includes('fetch failed'), 'the useful part of the message survives');
});

test('an Error redacts to something still worth logging', () => {
  // redactDeep(error) must not collapse to {} — a log line with no message is worse
  // than a redacted one.
  const output = redactDeep(new Error('boom'));
  assert.equal(output.name, 'Error');
  assert.equal(output.message, 'boom');
});

test('a credential-named property is blanked even when its value is malformed', () => {
  // A truncated or test token does not match the pattern, and a malformed token is
  // exactly what someone is most likely to be logging while debugging.
  const output = redactDeep({
    bot_token: 'trunc',
    botToken: '123:short',
    webhookSecret: 'deadbeef',
    secret_token: 'x',
    authorization: 'Bearer abc',
    apiKey: 'k',
    SUPABASE_SERVICE_ROLE_KEY: 'srk',
    chat_id: '123456789',
  });
  for (const key of ['bot_token', 'botToken', 'webhookSecret', 'secret_token', 'authorization', 'apiKey', 'SUPABASE_SERVICE_ROLE_KEY']) {
    assert.equal(output[key], REDACTED, `${key} must be blanked by name`);
  }
  assert.equal(output.chat_id, '123456789', 'non-secret fields survive');
});

test('nested structures and arrays are redacted throughout', () => {
  const output = redactDeep({
    bots: [{ role: 'rider', token: TOKEN }, { role: 'operations', url: `https://api.telegram.org/bot${TOKEN}/x` }],
  });
  const serialized = JSON.stringify(output);
  assert.ok(!serialized.includes(TOKEN));
  assert.ok(serialized.includes('rider'));
});

test('a cyclic structure does not crash the logger', () => {
  const node = { name: 'req', token: TOKEN };
  node.self = node;
  const serialized = JSON.stringify(redactDeep(node));
  assert.ok(!serialized.includes(TOKEN));
  assert.ok(serialized.includes('REDACTED_CYCLE'));
});

test('deep nesting is bounded rather than recursing without limit', () => {
  let deep = { token: TOKEN };
  for (let i = 0; i < 40; i += 1) deep = { nested: deep };
  const serialized = JSON.stringify(redactDeep(deep));
  assert.ok(!serialized.includes(TOKEN));
  assert.ok(serialized.includes('REDACTED_DEPTH'));
});

test('the wrapped logger redacts both the message and the metadata', () => {
  const lines = [];
  const log = redactingLogger((message, meta) => lines.push({ message, meta }));
  log(`failed calling https://api.telegram.org/bot${TOKEN}/sendMessage`, {
    bot_token: TOKEN,
    error: `token ${TOKEN} rejected`,
    chat_id: '999',
  });
  const serialized = JSON.stringify(lines);
  assert.ok(!serialized.includes(TOKEN), 'no token anywhere in the emitted line');
  assert.equal(lines[0].meta.bot_token, REDACTED);
  assert.ok(lines[0].meta.error.includes(REDACTED));
  assert.equal(lines[0].meta.chat_id, '999');
});

test('the wrapped logger tolerates being called with no metadata', () => {
  const lines = [];
  const log = redactingLogger((message, meta) => lines.push({ message, meta }));
  log('plain message');
  assert.equal(lines[0].message, 'plain message');
  assert.deepEqual(lines[0].meta, {});
});

test('non-strings pass through redactTokens unchanged', () => {
  assert.equal(redactTokens(42), 42);
  assert.equal(redactTokens(null), null);
  assert.equal(redactTokens(undefined), undefined);
});
