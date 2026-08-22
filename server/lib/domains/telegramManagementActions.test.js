import test from 'node:test';
import assert from 'node:assert/strict';

import { validateTelegramRequest } from '../requestValidation.js';
import {
  updateTelegramGroupLanguageMode,
  updateTelegramOperationsGroup,
} from './telegram.js';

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

// ── test_bot_token ───────────────────────────────────────────────────────────

test('test_bot_token accepts a role and a candidate token', () => {
  const result = validateTelegramRequest({
    action: 'test_bot_token', role: 'operations', bot_token: BOT_TOKEN,
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.role, 'operations');
  assert.equal(result.value.bot_token, BOT_TOKEN);
});

test('test_bot_token rejects a token too short to be one', () => {
  // Caught here rather than at Telegram: an obvious paste error should cost nothing and
  // should never leave the server.
  for (const token of ['', 'short', '123456789:abc', undefined, null, 12345]) {
    assert.equal(
      validateTelegramRequest({ action: 'test_bot_token', role: 'rider', bot_token: token }).ok,
      false,
      `token ${JSON.stringify(token)} must be rejected`,
    );
  }
});

test('test_bot_token rejects an unknown role', () => {
  assert.equal(
    validateTelegramRequest({ action: 'test_bot_token', role: 'admin', bot_token: BOT_TOKEN }).ok,
    false,
  );
});

test('test_bot_token accepts nothing else — no column, no chat, no webhook URL', () => {
  for (const extra of [
    { column: 'bot_token' },
    { chat_id: '-100123' },
    { webhook_url: 'https://evil.example/hook' },
    { role_override: 'executive' },
  ]) {
    assert.equal(
      validateTelegramRequest({
        action: 'test_bot_token', role: 'rider', bot_token: BOT_TOKEN, ...extra,
      }).ok,
      false,
      `test_bot_token must reject ${Object.keys(extra)[0]}`,
    );
  }
});

// ── save_bot_token ───────────────────────────────────────────────────────────

test('save_bot_token accepts a role and a token, and nothing that names a column', () => {
  assert.equal(
    validateTelegramRequest({ action: 'save_bot_token', role: 'rider', bot_token: BOT_TOKEN }).ok,
    true,
  );
  // The column is derived server-side from the role. Letting a caller name it would let
  // them steer a credential into a different field.
  for (const extra of [
    { column: 'operations_bot_token' },
    { settings_id: '00000000-0000-4000-8000-000000000000' },
    { enabled: true },
  ]) {
    assert.equal(
      validateTelegramRequest({
        action: 'save_bot_token', role: 'rider', bot_token: BOT_TOKEN, ...extra,
      }).ok,
      false,
      `save_bot_token must reject ${Object.keys(extra)[0]}`,
    );
  }
});

test('save_bot_token requires both a role and a token', () => {
  assert.equal(validateTelegramRequest({ action: 'save_bot_token', role: 'rider' }).ok, false);
  assert.equal(validateTelegramRequest({ action: 'save_bot_token', bot_token: BOT_TOKEN }).ok, false);
});

test('there is no action that reads a stored token back', () => {
  // The write-only property, asserted at the contract rather than trusted to the handler:
  // a read action would have to exist in this union to be reachable at all.
  for (const action of [
    'get_bot_token', 'read_bot_token', 'reveal_bot_token', 'get_webhook_secret',
  ]) {
    assert.equal(validateTelegramRequest({ action }).ok, false, `${action} must not exist`);
    assert.equal(
      validateTelegramRequest({ action, role: 'rider' }).ok,
      false,
      `${action} must not exist`,
    );
  }
});

// ── read_webhook_status ──────────────────────────────────────────────────────

test('read_webhook_status takes a role only', () => {
  assert.equal(validateTelegramRequest({ action: 'read_webhook_status', role: 'rider' }).ok, true);
  // No URL parameter, so it can never be turned into a registration call.
  assert.equal(
    validateTelegramRequest({ action: 'read_webhook_status', role: 'rider', url: 'https://x.example' }).ok,
    false,
  );
  assert.equal(validateTelegramRequest({ action: 'read_webhook_status' }).ok, false);
});

// ── update_operations_group ──────────────────────────────────────────────────

test('update_operations_group accepts a chat id or null to clear it', () => {
  assert.equal(
    validateTelegramRequest({ action: 'update_operations_group', operations_group_id: '-1001234567890' }).ok,
    true,
  );
  assert.equal(
    validateTelegramRequest({ action: 'update_operations_group', operations_group_id: null }).ok,
    true,
    'clearing must be possible, or a mistyped id can never be undone',
  );
});

test('update_operations_group cannot carry a token through', () => {
  for (const extra of [
    { bot_token: BOT_TOKEN },
    { operations_bot_token: BOT_TOKEN },
    { admin_group_id: '-100999' },
  ]) {
    assert.equal(
      validateTelegramRequest({
        action: 'update_operations_group', operations_group_id: '-100123', ...extra,
      }).ok,
      false,
      `update_operations_group must reject ${Object.keys(extra)[0]}`,
    );
  }
});

function createManagementAuditClient(settingsRow) {
  const audits = [];
  return {
    audits,
    client: {
      from(table) {
        if (table === 'admin_action_log') {
          return { async insert(payload) { audits.push(payload); return { error: null }; } };
        }
        if (table === 'telegram_actor_mappings') {
          const builder = {
            select() { return builder; },
            eq() { return builder; },
            then(resolve) { resolve({ count: 0, error: null }); },
          };
          return builder;
        }
        if (table !== 'telegram_settings') throw new Error(`Unexpected table: ${table}`);
        return {
          update(payload) {
            Object.assign(settingsRow, payload);
            const builder = {
              eq() { return builder; },
              select() { return builder; },
              async single() { return { data: settingsRow, error: null }; },
              then(resolve) { resolve({ error: null }); },
            };
            return builder;
          },
          select() {
            const builder = {
              order() { return builder; },
              limit() { return builder; },
              async maybeSingle() { return { data: settingsRow, error: null }; },
            };
            return builder;
          },
        };
      },
    },
  };
}

test('operations group and language updates write actor-attributed audits without chat ids or tokens', async () => {
  const settings = {
    id: 'settings-1', bot_token: null, operations_bot_token: null, executive_bot_token: null,
    admin_group_id: null, operations_group_id: null, admin_personal_chat_id: null,
    group_language_mode: 'ar', rider_message_template: null, enabled: true,
  };
  const { client, audits } = createManagementAuditClient(settings);
  const context = { actorUserId: 'admin-1', multiBotColumnsAvailable: true };

  await updateTelegramOperationsGroup(
    client, settings, { operations_group_id: '-1001234567890' }, context,
  );
  await updateTelegramGroupLanguageMode(
    client, settings, { group_language_mode: 'bilingual' }, context,
  );

  assert.deepEqual(audits, [
    {
      user_id: 'admin-1', action: 'telegram_operations_group_updated',
      table_name: 'telegram_settings', record_id: 'settings-1', meta: { configured: true },
    },
    {
      user_id: 'admin-1', action: 'telegram_operations_group_language_updated',
      table_name: 'telegram_settings', record_id: 'settings-1', meta: { group_language_mode: 'bilingual' },
    },
  ]);
  assert.doesNotMatch(JSON.stringify(audits), /-1001234567890|bot_token|webhook_secret/iu);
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
