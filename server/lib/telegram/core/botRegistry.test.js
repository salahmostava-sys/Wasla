/**
 * Bot identity resolution: the T1 property everything else rests on.
 *
 * If a caller can influence which role their update is handled as, every boundary
 * downstream is decorative. So these tests attack the resolution itself — with
 * request bodies, with callback data, with a wrong secret, with another bot's
 * secret — before any test bothers checking what a role is allowed to do.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  botAllowsChatType,
  buildTelegramBotRegistry,
  deriveWebhookSecret,
  findBotByRole,
  publicBotDescriptor,
  publicRegistryStatus,
  resolveTelegramBotToken,
  resolveBotByWebhookSecret,
} from './botRegistry.js';
import { telegramWebhookSecret } from '../../telegramWebhook.js';

const SERVICE_ROLE_KEY = 'service-role-key-for-tests';
const RIDER_TOKEN = '111111111:AAErider_token_value_for_tests_xxxx';
const OPERATIONS_TOKEN = '222222222:AAEoperations_token_value_tests_yy';
const EXECUTIVE_TOKEN = '333333333:AAEexecutive_token_value_tests_zzz';

const allThreeSettings = {
  bot_token: RIDER_TOKEN,
  operations_bot_token: OPERATIONS_TOKEN,
  executive_bot_token: EXECUTIVE_TOKEN,
};

const registryOf = (settings, env = {}) => buildTelegramBotRegistry({
  settings, serviceRoleKey: SERVICE_ROLE_KEY, env,
});

const secretFor = (token) => deriveWebhookSecret(token, SERVICE_ROLE_KEY);

// ── Configuration must be unambiguous ──────────────────────────────────────

test('duplicate rider and operations tokens are rejected without exposing the token', () => {
  assert.throws(
    () => registryOf({ bot_token: RIDER_TOKEN, operations_bot_token: RIDER_TOKEN }),
    (error) => error.message.includes('rider, operations') && !error.message.includes(RIDER_TOKEN),
  );
});

test('duplicate rider and executive tokens are rejected', () => {
  assert.throws(
    () => registryOf({ bot_token: RIDER_TOKEN, executive_bot_token: RIDER_TOKEN }),
    /rider, executive/u,
  );
});

test('duplicate operations and executive tokens are rejected', () => {
  assert.throws(
    () => registryOf({ operations_bot_token: OPERATIONS_TOKEN, executive_bot_token: OPERATIONS_TOKEN }),
    /operations, executive/u,
  );
});

test('one token configured for all three roles is rejected without exposing it', () => {
  assert.throws(
    () => registryOf({
      bot_token: RIDER_TOKEN,
      operations_bot_token: RIDER_TOKEN,
      executive_bot_token: RIDER_TOKEN,
    }),
    (error) => error.message.includes('rider, operations, executive')
      && !error.message.includes(RIDER_TOKEN),
  );
});

test('distinct configured tokens remain accepted', () => {
  assert.deepEqual(registryOf(allThreeSettings).map(({ role }) => role), [
    'rider', 'operations', 'executive',
  ]);
});

test('an ambiguous webhook secret fails closed even for a malformed injected registry', () => {
  const webhookSecret = secretFor(RIDER_TOKEN);
  const ambiguousRegistry = [
    { role: 'rider', webhookSecret },
    { role: 'operations', webhookSecret },
  ];
  assert.equal(resolveBotByWebhookSecret(ambiguousRegistry, webhookSecret), null);
});

// ── Canonical token source ──────────────────────────────────────────────────

test('the canonical rider token resolver supports database-only configuration', () => {
  assert.equal(resolveTelegramBotToken('rider', { bot_token: RIDER_TOKEN }, {}), RIDER_TOKEN);
});

test('the canonical rider token resolver supports environment-only configuration', () => {
  assert.equal(resolveTelegramBotToken('rider', {}, {
    TELEGRAM_RIDER_BOT_TOKEN: RIDER_TOKEN,
  }), RIDER_TOKEN);
});

test('equal environment and database rider tokens resolve consistently', () => {
  assert.equal(resolveTelegramBotToken('rider', { bot_token: RIDER_TOKEN }, {
    TELEGRAM_RIDER_BOT_TOKEN: RIDER_TOKEN,
  }), RIDER_TOKEN);
});

test('a differing environment rider token is the single canonical value', () => {
  assert.equal(resolveTelegramBotToken('rider', { bot_token: 'database-token' }, {
    TELEGRAM_RIDER_BOT_TOKEN: RIDER_TOKEN,
  }), RIDER_TOKEN);
});

// ── Role routing by token ────────────────────────────────────────────────────

test('the rider token routes to the rider role', () => {
  const registry = registryOf(allThreeSettings);
  const bot = resolveBotByWebhookSecret(registry, secretFor(RIDER_TOKEN));
  assert.equal(bot?.role, 'rider');
});

test('the operations token routes to the operations role', () => {
  const registry = registryOf(allThreeSettings);
  const bot = resolveBotByWebhookSecret(registry, secretFor(OPERATIONS_TOKEN));
  assert.equal(bot?.role, 'operations');
});

test('the executive token routes to the executive role', () => {
  const registry = registryOf(allThreeSettings);
  const bot = resolveBotByWebhookSecret(registry, secretFor(EXECUTIVE_TOKEN));
  assert.equal(bot?.role, 'executive');
});

test('each configured token resolves to exactly one distinct role', () => {
  const registry = registryOf(allThreeSettings);
  const roles = [RIDER_TOKEN, OPERATIONS_TOKEN, EXECUTIVE_TOKEN]
    .map((token) => resolveBotByWebhookSecret(registry, secretFor(token)).role);
  assert.deepEqual(roles, ['rider', 'operations', 'executive']);
  assert.equal(new Set(roles).size, 3, 'two tokens must never collapse to one role');
});

// ── Role cannot be chosen by the caller ──────────────────────────────────────

test('a request body cannot choose the bot role', () => {
  const registry = registryOf(allThreeSettings);
  // Everything an attacker controls, offered as a secret. None of it is one.
  const attackerControlled = [
    'operations',
    'executive',
    JSON.stringify({ bot_role: 'executive' }),
    'req:approve:executive',
    'role=executive',
    '',
    null,
    undefined,
    0,
    {},
    ['rider'],
  ];
  for (const candidate of attackerControlled) {
    assert.equal(
      resolveBotByWebhookSecret(registry, candidate),
      null,
      `${JSON.stringify(candidate)} must not resolve to any bot`,
    );
  }
});

test('a bot role name presented as the secret does not resolve', () => {
  const registry = registryOf(allThreeSettings);
  for (const role of ['rider', 'operations', 'executive']) {
    assert.equal(resolveBotByWebhookSecret(registry, role), null);
  }
});

test('the rider secret never resolves to operations or executive', () => {
  const registry = registryOf(allThreeSettings);
  const bot = resolveBotByWebhookSecret(registry, secretFor(RIDER_TOKEN));
  assert.equal(bot.role, 'rider');
  assert.notEqual(bot.role, 'operations');
  assert.notEqual(bot.role, 'executive');
});

test('a secret derived under a different service role key does not resolve', () => {
  const registry = registryOf(allThreeSettings);
  const forged = deriveWebhookSecret(OPERATIONS_TOKEN, 'attacker-guessed-service-key');
  assert.equal(resolveBotByWebhookSecret(registry, forged), null);
});

test('a truncated or extended secret does not resolve', () => {
  const registry = registryOf(allThreeSettings);
  const valid = secretFor(RIDER_TOKEN);
  assert.equal(resolveBotByWebhookSecret(registry, valid.slice(0, -1)), null);
  assert.equal(resolveBotByWebhookSecret(registry, `${valid}0`), null);
  assert.equal(resolveBotByWebhookSecret(registry, valid.toUpperCase()), null);
});

test('a same-length secret with multi-byte characters is refused, not thrown on', () => {
  const registry = registryOf(allThreeSettings);
  const valid = secretFor(RIDER_TOKEN);
  const multiByte = `${valid.slice(0, -2)}éé`;
  assert.equal(multiByte.length, valid.length);
  assert.equal(resolveBotByWebhookSecret(registry, multiByte), null);
});

// ── Derivation agrees with what setWebhook registers ─────────────────────────

test('the registry derives the same secret telegramWebhookSecret registers', () => {
  // The compatibility guarantee, reduced to one assertion: the rider bot's webhook
  // is already registered with telegramWebhookSecret's output, so if these two ever
  // disagree the production bot stops resolving and goes silent.
  assert.equal(
    telegramWebhookSecret(RIDER_TOKEN, SERVICE_ROLE_KEY),
    deriveWebhookSecret(RIDER_TOKEN, SERVICE_ROLE_KEY),
  );
});

test('an unconfigured service role key derives no secret', () => {
  assert.equal(deriveWebhookSecret(RIDER_TOKEN, ''), null);
  assert.equal(deriveWebhookSecret('', SERVICE_ROLE_KEY), null);
});

// ── Configuration sources ────────────────────────────────────────────────────

test('an unconfigured role is absent from the registry rather than disabled', () => {
  const registry = registryOf({ bot_token: RIDER_TOKEN });
  assert.deepEqual(registry.map((bot) => bot.role), ['rider']);
  assert.equal(findBotByRole(registry, 'operations'), null);
  assert.equal(resolveBotByWebhookSecret(registry, secretFor(OPERATIONS_TOKEN)), null);
});

test('a blank token column does not count as configured', () => {
  const registry = registryOf({ bot_token: RIDER_TOKEN, operations_bot_token: '   ' });
  assert.deepEqual(registry.map((bot) => bot.role), ['rider']);
});

test('the environment variable takes precedence over the settings column', () => {
  const registry = registryOf(
    { bot_token: 'ignored-settings-token' },
    { TELEGRAM_RIDER_BOT_TOKEN: RIDER_TOKEN },
  );
  const bot = resolveBotByWebhookSecret(registry, secretFor(RIDER_TOKEN));
  assert.equal(bot?.role, 'rider');
  assert.equal(bot?.tokenSource, 'env');
});

test('operations and executive tokens can come from the environment alone', () => {
  const registry = registryOf({ bot_token: RIDER_TOKEN }, {
    TELEGRAM_OPERATIONS_BOT_TOKEN: OPERATIONS_TOKEN,
    TELEGRAM_EXECUTIVE_BOT_TOKEN: EXECUTIVE_TOKEN,
  });
  assert.equal(resolveBotByWebhookSecret(registry, secretFor(OPERATIONS_TOKEN))?.role, 'operations');
  assert.equal(resolveBotByWebhookSecret(registry, secretFor(EXECUTIVE_TOKEN))?.role, 'executive');
});

test('settings missing the multi-bot columns entirely still yields the rider bot', () => {
  // The pre-migration shape. The rider bot must keep working with no new columns.
  const registry = registryOf({ id: 'x', bot_token: RIDER_TOKEN, admin_group_id: 999 });
  assert.equal(resolveBotByWebhookSecret(registry, secretFor(RIDER_TOKEN))?.role, 'rider');
});

// ── Compatibility flag ───────────────────────────────────────────────────────

test('the rider bot keeps its legacy group surfaces while it is the only bot', () => {
  const registry = registryOf({ bot_token: RIDER_TOKEN });
  const rider = findBotByRole(registry, 'rider');
  assert.equal(rider.legacyCombinedSurfaces, true);
  // Today's production reality: the operations group runs on the rider token.
  assert.equal(botAllowsChatType(rider, 'group'), true);
  assert.equal(botAllowsChatType(rider, 'supergroup'), true);
  assert.equal(botAllowsChatType(rider, 'private'), true);
});

test('configuring an operations bot ends rider compatibility mode', () => {
  const registry = registryOf({ bot_token: RIDER_TOKEN, operations_bot_token: OPERATIONS_TOKEN });
  const rider = findBotByRole(registry, 'rider');
  assert.equal(rider.legacyCombinedSurfaces, false);
  assert.equal(botAllowsChatType(rider, 'private'), true);
  assert.equal(botAllowsChatType(rider, 'group'), false, 'rider bot becomes private-only');
});

test('the operations bot is never addressable in a private chat', () => {
  const registry = registryOf(allThreeSettings);
  const operations = findBotByRole(registry, 'operations');
  assert.equal(botAllowsChatType(operations, 'private'), false);
  assert.equal(botAllowsChatType(operations, 'group'), true);
});

test('the executive bot is never addressable from a group', () => {
  const registry = registryOf(allThreeSettings);
  const executive = findBotByRole(registry, 'executive');
  assert.equal(botAllowsChatType(executive, 'private'), true);
  assert.equal(botAllowsChatType(executive, 'group'), false);
  assert.equal(botAllowsChatType(executive, 'supergroup'), false);
  assert.equal(botAllowsChatType(executive, 'channel'), false);
});

test('an unresolved bot is allowed no chat type at all', () => {
  assert.equal(botAllowsChatType(null, 'private'), false);
});

// ── Token secrecy ────────────────────────────────────────────────────────────

test('the public descriptor exposes neither the token nor the webhook secret', () => {
  const registry = registryOf(allThreeSettings);
  for (const bot of registry) {
    const serialized = JSON.stringify(publicBotDescriptor(bot));
    assert.ok(!serialized.includes(bot.token), 'token must not appear');
    assert.ok(!serialized.includes(bot.webhookSecret), 'webhook secret must not appear');
    assert.ok(!serialized.includes(SERVICE_ROLE_KEY), 'service role key must not appear');
  }
});

test('the registry status exposes only which roles are configured', () => {
  const registry = registryOf({ bot_token: RIDER_TOKEN, operations_bot_token: OPERATIONS_TOKEN });
  const status = publicRegistryStatus(registry);
  assert.deepEqual(status, { rider: true, operations: true, executive: false });
  const serialized = JSON.stringify(status);
  assert.ok(!serialized.includes(RIDER_TOKEN));
  assert.ok(!serialized.includes(OPERATIONS_TOKEN));
});

test('publicBotDescriptor tolerates an unresolved bot', () => {
  assert.equal(publicBotDescriptor(null), null);
});
