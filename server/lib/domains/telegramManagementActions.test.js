import test from 'node:test';
import assert from 'node:assert/strict';

import { validateTelegramRequest } from '../requestValidation.js';

/**
 * The request contract for the three management actions T2a adds.
 *
 * This is where "the browser cannot supply a credential" is actually enforced. The
 * connection test's whole safety property is that it takes a ROLE and looks the token
 * up server-side; a schema that tolerated an extra `bot_token` field would let a future
 * handler read one, and the endpoint would quietly become a token-validation oracle for
 * anybody who could reach it. `.strict()` is what prevents that, so it is asserted
 * rather than assumed.
 */

const BOT_TOKEN = '1234567890:AAHtesttokenvaluethatmustneverleak';

// ── get_bot_roles ────────────────────────────────────────────────────────────

test('get_bot_roles takes no parameters', () => {
  assert.equal(validateTelegramRequest({ action: 'get_bot_roles' }).ok, true);
});

test('get_bot_roles cannot be narrowed or steered by the caller', () => {
  // No role parameter, and no chat id: the caller cannot ask the server to describe a
  // bot or a chat of their choosing.
  for (const extra of [{ role: 'executive' }, { chat_id: '-100123' }, { bot_token: BOT_TOKEN }]) {
    assert.equal(
      validateTelegramRequest({ action: 'get_bot_roles', ...extra }).ok,
      false,
      `get_bot_roles must reject ${Object.keys(extra)[0]}`,
    );
  }
});

// ── test_bot_connection ──────────────────────────────────────────────────────

test('test_bot_connection accepts each of the three roles', () => {
  for (const role of ['rider', 'operations', 'executive']) {
    const result = validateTelegramRequest({ action: 'test_bot_connection', role });
    assert.equal(result.ok, true, `role ${role} must be accepted`);
    assert.equal(result.value.role, role);
  }
});

test('test_bot_connection rejects an unknown role rather than defaulting to one', () => {
  for (const role of ['admin', 'super', '', 'rider ', 'RIDER', null, 123, ['rider']]) {
    assert.equal(
      validateTelegramRequest({ action: 'test_bot_connection', role }).ok,
      false,
      `role ${JSON.stringify(role)} must be rejected`,
    );
  }
});

test('test_bot_connection accepts no credential from the caller, under any field name', () => {
  // The property this protects: the server tests the token IT holds. A caller-supplied
  // token would make this an oracle for validating stolen credentials.
  for (const extra of [
    { bot_token: BOT_TOKEN },
    { token: BOT_TOKEN },
    { webhook_secret: 'deadbeef' },
    { bot_username: 'wasla_rider_bot' },
    { chat_id: '-100123' },
  ]) {
    assert.equal(
      validateTelegramRequest({ action: 'test_bot_connection', role: 'rider', ...extra }).ok,
      false,
      `test_bot_connection must reject ${Object.keys(extra)[0]}`,
    );
  }
});

test('test_bot_connection requires a role', () => {
  assert.equal(validateTelegramRequest({ action: 'test_bot_connection' }).ok, false);
});

// ── update_group_language_mode ───────────────────────────────────────────────

test('update_group_language_mode accepts exactly the three modes the database allows', () => {
  for (const mode of ['ar', 'en', 'bilingual']) {
    const result = validateTelegramRequest({
      action: 'update_group_language_mode',
      group_language_mode: mode,
    });
    assert.equal(result.ok, true, `mode ${mode} must be accepted`);
    assert.equal(result.value.group_language_mode, mode);
  }
});

test('update_group_language_mode rejects a mode the CHECK constraint would refuse', () => {
  // Rejecting here rather than at the database keeps an unsupported mode a 400 instead
  // of a constraint violation surfaced as a 500 — and keeps the two lists honest, since
  // 'ur' was a real option in this schema once.
  for (const mode of ['ur', 'fr', 'AR', 'both', '', null, undefined, 0, ['ar']]) {
    assert.equal(
      validateTelegramRequest({ action: 'update_group_language_mode', group_language_mode: mode }).ok,
      false,
      `mode ${JSON.stringify(mode)} must be rejected`,
    );
  }
});

test('update_group_language_mode cannot smuggle a token or another column through', () => {
  for (const extra of [
    { bot_token: BOT_TOKEN },
    { operations_bot_token: BOT_TOKEN },
    { operations_group_id: -100123 },
    { enabled: false },
  ]) {
    assert.equal(
      validateTelegramRequest({
        action: 'update_group_language_mode',
        group_language_mode: 'ar',
        ...extra,
      }).ok,
      false,
      `update_group_language_mode must reject ${Object.keys(extra)[0]}`,
    );
  }
});

// ── The union itself ─────────────────────────────────────────────────────────

test('an unknown action is refused, so a new action needs a schema to exist', () => {
  for (const action of ['get_bot_role', 'set_webhook', 'setWebhook', 'test_connection']) {
    assert.equal(validateTelegramRequest({ action }).ok, false, `${action} must be rejected`);
  }
});

test('the pre-existing actions still validate unchanged', () => {
  // Adding three members to a discriminated union must not disturb the others.
  assert.equal(validateTelegramRequest({ action: 'get_settings' }).ok, true);
  assert.equal(validateTelegramRequest({ action: 'get_audience' }).ok, true);
  assert.equal(validateTelegramRequest({ action: 'configure_rider_menu' }).ok, true);
  assert.equal(validateTelegramRequest({
    action: 'update_settings',
    admin_group_id: '-100123',
    rider_message_template: 'x',
    enabled: true,
  }).ok, true);
});
