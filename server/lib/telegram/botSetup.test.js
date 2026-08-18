import assert from 'node:assert/strict';
import test from 'node:test';

import { buildTelegramBotRegistry } from './core/botRegistry.js';
import {
  TELEGRAM_CONNECTION_OK,
  TELEGRAM_CONNECTION_UNAUTHORIZED,
  TELEGRAM_CONNECTION_UNREACHABLE,
  TELEGRAM_TOKEN_MALFORMED,
  TELEGRAM_WEBHOOK_CONFIGURED,
  TELEGRAM_WEBHOOK_NOT_CONFIGURED,
  TELEGRAM_WEBHOOK_UNKNOWN,
  buildTelegramManagementStatus,
  canPersistRoleToken,
  findManagementPayloadLeaks,
  looksLikeTelegramToken,
  readTelegramWebhookStatus,
  tokenColumnForRole,
  validateUnsavedTelegramToken,
} from './management.js';

/**
 * The bot setup surface.
 *
 * The security property under test is narrow and absolute: a credential may travel INTO
 * the server and must never travel back out. Every assertion below is some form of that.
 */

const SERVICE_ROLE_KEY = 'service-role-key-for-tests';
const VALID_TOKEN = '123456789:AAF-real-looking-bot-token-value';
const OTHER_TOKEN = '987654321:BBG-another-real-looking-token';

function registryFor(settings, env = {}) {
  return buildTelegramBotRegistry({ settings, serviceRoleKey: SERVICE_ROLE_KEY, env });
}

function statusFor(settings, { multiBotColumnsAvailable = true, env = {} } = {}) {
  return buildTelegramManagementStatus({
    settings,
    registry: registryFor(settings, env),
    multiBotColumnsAvailable,
    env,
  });
}

function roleOf(status, role) {
  return status.roles.find((entry) => entry.role === role);
}

// ── Token shape ──────────────────────────────────────────────────────────────

test('a plausible token shape is accepted', () => {
  assert.equal(looksLikeTelegramToken(VALID_TOKEN), true);
  assert.equal(looksLikeTelegramToken(`  ${VALID_TOKEN}  `), true, 'a pasted token often carries whitespace');
});

test('an obvious paste error is rejected without contacting Telegram', () => {
  for (const candidate of [
    '',
    '   ',
    '@wasla_rider_bot',
    'wasla_rider_bot',
    '123456789',
    '123456789:',
    '123:short',
    'https://api.telegram.org/bot123456789:AAF-token/getMe',
    null,
    undefined,
    12345,
    { token: VALID_TOKEN },
  ]) {
    assert.equal(
      looksLikeTelegramToken(candidate),
      false,
      `${JSON.stringify(candidate)} must not look like a token`,
    );
  }
});

// ── Validating an unsaved token ──────────────────────────────────────────────

test('a malformed token never reaches Telegram', async () => {
  let calls = 0;
  const result = await validateUnsavedTelegramToken({
    token: 'not-a-token',
    callBot: async () => {
      calls += 1;
      return { ok: true, result: {} };
    },
  });
  assert.equal(result.status, TELEGRAM_TOKEN_MALFORMED);
  assert.equal(calls, 0, 'a local shape check must come first');
});

test('a valid token is checked with getMe and nothing else', async () => {
  const calls = [];
  const result = await validateUnsavedTelegramToken({
    token: VALID_TOKEN,
    callBot: async (token, method, payload) => {
      calls.push({ token, method, payload });
      return { ok: true, result: { id: 42, username: 'wasla_rider_bot', first_name: 'Wasla Rider' } };
    },
  });

  assert.equal(result.status, TELEGRAM_CONNECTION_OK);
  assert.equal(result.username, 'wasla_rider_bot');
  assert.equal(result.display_name, 'Wasla Rider');
  assert.deepEqual(calls.map((call) => call.method), ['getMe']);
  // The failure this rules out: a validation form that could repoint a live bot.
  assert.equal(calls.some((call) => call.method === 'setWebhook'), false);
  assert.equal(calls.some((call) => call.method === 'sendMessage'), false);
});

test('a token Telegram refuses is reported as unauthorized, without its error text', async () => {
  const result = await validateUnsavedTelegramToken({
    token: VALID_TOKEN,
    callBot: async () => ({
      ok: false,
      // Telegram's own 401 body quotes the request, and the request URL carries the token.
      description: `Unauthorized: https://api.telegram.org/bot${VALID_TOKEN}/getMe`,
    }),
  });
  assert.equal(result.status, TELEGRAM_CONNECTION_UNAUTHORIZED);
  assert.deepEqual(findManagementPayloadLeaks(result, [VALID_TOKEN]), []);
});

test('an unreachable Telegram is distinguished from a rejected token', async () => {
  const result = await validateUnsavedTelegramToken({
    token: VALID_TOKEN,
    callBot: async () => { throw new Error(`fetch failed for /bot${VALID_TOKEN}/getMe`); },
  });
  // "Fix the token" and "check the network" are different actions for an operator.
  assert.equal(result.status, TELEGRAM_CONNECTION_UNREACHABLE);
  assert.deepEqual(findManagementPayloadLeaks(result, [VALID_TOKEN]), []);
});

test('no validation outcome echoes the submitted token, in any form', async () => {
  const outcomes = [
    async () => ({ ok: true, result: { username: 'bot', first_name: 'Bot' } }),
    async () => ({ ok: false, description: VALID_TOKEN }),
    async () => { throw new Error(VALID_TOKEN); },
  ];

  for (const callBot of outcomes) {
    const result = await validateUnsavedTelegramToken({ token: VALID_TOKEN, callBot });
    const serialized = JSON.stringify(result);
    assert.equal(serialized.includes(VALID_TOKEN), false, `leaked the token: ${serialized}`);
    // Not even a fragment. A prefix identifies the bot; a suffix is the secret half.
    assert.equal(serialized.includes(VALID_TOKEN.slice(0, 9)), false, 'leaked the bot id prefix');
    assert.equal(serialized.includes(VALID_TOKEN.slice(-8)), false, 'leaked a token suffix');
    assert.deepEqual(findManagementPayloadLeaks(result, [VALID_TOKEN]), []);
  }
});

test('a malformed-token verdict carries no echo of what was typed', async () => {
  const typed = 'my-secret-guess-at-a-token';
  const result = await validateUnsavedTelegramToken({ token: typed, callBot: async () => ({}) });
  assert.equal(JSON.stringify(result).includes(typed), false);
});

// ── Where a token may be persisted ───────────────────────────────────────────

test('the rider token is saveable on the pre-migration schema', () => {
  // `bot_token` predates T1, so rider setup works on production as it stands today.
  assert.equal(canPersistRoleToken('rider', false), true);
  assert.equal(canPersistRoleToken('rider', true), true);
  assert.equal(tokenColumnForRole('rider'), 'bot_token');
});

test('operations and executive tokens need the multi-bot migration', () => {
  for (const role of ['operations', 'executive']) {
    assert.equal(canPersistRoleToken(role, false), false, `${role} must not pretend to save`);
    assert.equal(canPersistRoleToken(role, true), true);
  }
  assert.equal(tokenColumnForRole('operations'), 'operations_bot_token');
  assert.equal(tokenColumnForRole('executive'), 'executive_bot_token');
});

test('an unknown role has nowhere to store a token', () => {
  assert.equal(canPersistRoleToken('admin', true), false);
  assert.equal(tokenColumnForRole('admin'), null);
});

// ── What the setup form is told ──────────────────────────────────────────────

test('the status reports per-role save capability, so the form can explain itself', () => {
  const pending = statusFor({ bot_token: VALID_TOKEN }, { multiBotColumnsAvailable: false });
  assert.equal(roleOf(pending, 'rider').can_save_token, true);
  assert.equal(roleOf(pending, 'operations').can_save_token, false);
  assert.equal(roleOf(pending, 'executive').can_save_token, false);

  const ready = statusFor({ bot_token: VALID_TOKEN }, { multiBotColumnsAvailable: true });
  for (const role of ['rider', 'operations', 'executive']) {
    assert.equal(roleOf(ready, role).can_save_token, true);
  }
});

test('an environment-managed token is disclosed as such', () => {
  // §9 — the registry resolves environment-first, so a value saved into the database
  // while the variable is set would be stored and then ignored. The form has to say so.
  const status = statusFor({}, { env: { TELEGRAM_RIDER_BOT_TOKEN: VALID_TOKEN } });
  const rider = roleOf(status, 'rider');
  assert.equal(rider.token_managed_by_env, true);
  assert.equal(rider.token_source, 'env');
  assert.equal(rider.configured, true);
  // The other two are unaffected by the rider's variable.
  assert.equal(roleOf(status, 'operations').token_managed_by_env, false);
});

test('a database-managed token is not reported as environment-managed', () => {
  const status = statusFor({ bot_token: VALID_TOKEN });
  assert.equal(roleOf(status, 'rider').token_managed_by_env, false);
  assert.equal(roleOf(status, 'rider').token_source, 'settings');
});

test('the setup status still leaks nothing, with every role configured', () => {
  const settings = {
    bot_token: VALID_TOKEN,
    operations_bot_token: OTHER_TOKEN,
    executive_bot_token: '555555555:CCH-third-token-value-here',
    admin_group_id: -100999,
    operations_group_id: -1001234567890,
    group_language_mode: 'bilingual',
    enabled: true,
  };
  const env = { TELEGRAM_EXECUTIVE_BOT_TOKEN: '777777777:DDI-env-token-value-here' };
  const registry = registryFor(settings, env);
  const status = buildTelegramManagementStatus({
    settings, registry, multiBotColumnsAvailable: true, env,
  });

  // Named explicitly rather than swept out of `settings`: harvesting every string would
  // have included `group_language_mode: 'bilingual'`, and a payload is SUPPOSED to
  // contain that.
  const secrets = [
    settings.bot_token,
    settings.operations_bot_token,
    settings.executive_bot_token,
    ...Object.values(env),
    ...registry.map((bot) => bot.webhookSecret),
    SERVICE_ROLE_KEY,
  ];
  assert.deepEqual(findManagementPayloadLeaks(status, secrets), []);

  const serialized = JSON.stringify(status);
  for (const secret of secrets) {
    assert.equal(serialized.includes(secret), false, `serialized status leaked ${secret}`);
  }
  // Nor the column names, which are database detail an operator has no use for.
  for (const column of ['bot_token', 'operations_bot_token', 'executive_bot_token']) {
    assert.equal(serialized.includes(column), false, `status leaked the column name ${column}`);
  }
});

// ── Webhook status ───────────────────────────────────────────────────────────

test('a registered webhook is reported as configured, without its URL', async () => {
  const result = await readTelegramWebhookStatus({
    role: 'rider',
    registry: registryFor({ bot_token: VALID_TOKEN }),
    callBot: async (token, method) => {
      assert.equal(method, 'getWebhookInfo', 'only the read-only call is permitted');
      return {
        ok: true,
        result: { url: 'https://wasla.example/api/telegram-webhook', pending_update_count: 3 },
      };
    },
  });
  assert.equal(result.status, TELEGRAM_WEBHOOK_CONFIGURED);
  assert.equal(result.pending_updates, 3);
  // Deployment topology is not the operator's business, and not needed to act.
  assert.equal(JSON.stringify(result).includes('wasla.example'), false);
});

test('an empty webhook URL means no webhook, not unknown', async () => {
  const result = await readTelegramWebhookStatus({
    role: 'rider',
    registry: registryFor({ bot_token: VALID_TOKEN }),
    callBot: async () => ({ ok: true, result: { url: '', pending_update_count: 0 } }),
  });
  assert.equal(result.status, TELEGRAM_WEBHOOK_NOT_CONFIGURED);
});

test('a failed webhook read is unknown, never "no webhook"', async () => {
  // Reporting "not configured" for a network blip would send somebody to re-register a
  // webhook that was working.
  for (const callBot of [
    async () => { throw new Error('fetch failed'); },
    async () => ({ ok: false, description: 'Unauthorized' }),
    async () => ({ ok: true }),
  ]) {
    const result = await readTelegramWebhookStatus({
      role: 'rider',
      registry: registryFor({ bot_token: VALID_TOKEN }),
      callBot,
    });
    assert.equal(result.status, TELEGRAM_WEBHOOK_UNKNOWN);
    assert.equal(result.pending_updates, null);
  }
});

test('an unconfigured role has no webhook and is not asked about one', async () => {
  let calls = 0;
  const result = await readTelegramWebhookStatus({
    role: 'executive',
    registry: registryFor({ bot_token: VALID_TOKEN }),
    callBot: async () => {
      calls += 1;
      return { ok: true, result: {} };
    },
  });
  assert.equal(result.status, TELEGRAM_WEBHOOK_NOT_CONFIGURED);
  assert.equal(calls, 0);
});

test('no webhook result carries the token', async () => {
  const result = await readTelegramWebhookStatus({
    role: 'rider',
    registry: registryFor({ bot_token: VALID_TOKEN }),
    callBot: async () => { throw new Error(VALID_TOKEN); },
  });
  assert.deepEqual(findManagementPayloadLeaks(result, [VALID_TOKEN]), []);
});
