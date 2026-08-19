import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTelegramBotRegistry } from './core/botRegistry.js';
import {
  TELEGRAM_CONNECTION_NOT_CONFIGURED,
  TELEGRAM_CONNECTION_OK,
  TELEGRAM_CONNECTION_UNAUTHORIZED,
  TELEGRAM_CONNECTION_UNREACHABLE,
  TELEGRAM_ROLE_REQUIREMENTS,
  TELEGRAM_ROLE_STATUS_CONFIGURED,
  TELEGRAM_ROLE_STATUS_INCOMPLETE,
  TELEGRAM_ROLE_STATUS_NOT_CONFIGURED,
  buildTelegramManagementStatus,
  findManagementPayloadLeaks,
  testTelegramBotConnection,
} from './management.js';

const SERVICE_ROLE_KEY = 'service-role-key-for-tests';
const RIDER_TOKEN = '111111:rider-token-value';
const OPERATIONS_TOKEN = '222222:operations-token-value';
const EXECUTIVE_TOKEN = '333333:executive-token-value';

/** Registry from a settings row, with no environment tokens in play. */
function registryFor(settings) {
  return buildTelegramBotRegistry({ settings, serviceRoleKey: SERVICE_ROLE_KEY, env: {} });
}

function statusFor(settings, { multiBotColumnsAvailable = true } = {}) {
  return buildTelegramManagementStatus({
    settings,
    registry: registryFor(settings),
    multiBotColumnsAvailable,
  });
}

function roleOf(status, role) {
  return status.roles.find((entry) => entry.role === role);
}

// ── Shape ────────────────────────────────────────────────────────────────────

test('every role is described, in the declared order, even with nothing configured', () => {
  const status = statusFor(null);
  assert.deepEqual(status.roles.map((role) => role.role), ['rider', 'operations', 'executive']);
});

test('an unconfigured role reports not_configured and needs a token', () => {
  const rider = roleOf(statusFor(null), 'rider');
  assert.equal(rider.configured, false);
  assert.equal(rider.status, TELEGRAM_ROLE_STATUS_NOT_CONFIGURED);
  assert.deepEqual(rider.missing_requirements, [TELEGRAM_ROLE_REQUIREMENTS.BOT_TOKEN]);
  assert.equal(rider.token_source, null);
});

test('a configured rider bot reports configured with nothing outstanding', () => {
  const rider = roleOf(statusFor({ bot_token: RIDER_TOKEN }), 'rider');
  assert.equal(rider.configured, true);
  assert.equal(rider.status, TELEGRAM_ROLE_STATUS_CONFIGURED);
  assert.deepEqual(rider.missing_requirements, []);
  assert.equal(rider.token_source, 'settings');
});

test('token_source distinguishes an environment credential from a stored one', () => {
  const settings = { bot_token: RIDER_TOKEN };
  const status = buildTelegramManagementStatus({
    settings,
    registry: buildTelegramBotRegistry({
      settings,
      serviceRoleKey: SERVICE_ROLE_KEY,
      env: { TELEGRAM_RIDER_BOT_TOKEN: RIDER_TOKEN },
    }),
    multiBotColumnsAvailable: true,
  });
  assert.equal(roleOf(status, 'rider').token_source, 'env');
});

// ── Partial configuration ────────────────────────────────────────────────────

test('an operations bot without its own group is incomplete, not configured', () => {
  const operations = roleOf(
    statusFor({ bot_token: RIDER_TOKEN, operations_bot_token: OPERATIONS_TOKEN }),
    'operations',
  );
  assert.equal(operations.configured, true);
  assert.equal(operations.status, TELEGRAM_ROLE_STATUS_INCOMPLETE);
  assert.deepEqual(operations.missing_requirements, [TELEGRAM_ROLE_REQUIREMENTS.OPERATIONS_GROUP]);
});

test('an operations bot with its own group is configured', () => {
  const operations = roleOf(
    statusFor({ operations_bot_token: OPERATIONS_TOKEN, operations_group_id: -1001234567890 }),
    'operations',
  );
  assert.equal(operations.status, TELEGRAM_ROLE_STATUS_CONFIGURED);
  assert.deepEqual(operations.missing_requirements, []);
});

test('a legacy admin group does not count as a configured operations group', () => {
  // §19 — the authorization path falls back to admin_group_id so the current single
  // bot keeps working, but the screen must not present that as a decision anybody made.
  const status = statusFor({ operations_bot_token: OPERATIONS_TOKEN, admin_group_id: -100999 });
  assert.equal(status.operations_group.configured, false);
  assert.equal(status.operations_group.inherits_legacy_admin_group, true);
  assert.deepEqual(
    roleOf(status, 'operations').missing_requirements,
    [TELEGRAM_ROLE_REQUIREMENTS.OPERATIONS_GROUP],
  );
});

test('the legacy inheritance disclosure clears once a real operations group exists', () => {
  const status = statusFor({
    operations_bot_token: OPERATIONS_TOKEN,
    admin_group_id: -100999,
    operations_group_id: -1001234567890,
  });
  assert.equal(status.operations_group.configured, true);
  assert.equal(status.operations_group.inherits_legacy_admin_group, false);
});

test('an executive bot with a token is still incomplete without actor mapping', () => {
  // §35 — the guards exist, the mapping does not, and the runtime fails closed. The
  // card must not claim readiness the runtime will refuse.
  const status = statusFor({ executive_bot_token: EXECUTIVE_TOKEN });
  assert.equal(status.executive.actor_mapping_configured, false);
  const executive = roleOf(status, 'executive');
  assert.equal(executive.configured, true);
  assert.equal(executive.status, TELEGRAM_ROLE_STATUS_INCOMPLETE);
  assert.deepEqual(
    executive.missing_requirements,
    [TELEGRAM_ROLE_REQUIREMENTS.EXECUTIVE_ACTOR_MAPPING],
  );
});

test('the rider bot discloses that it still covers the operations group', () => {
  const combined = statusFor({ bot_token: RIDER_TOKEN });
  assert.equal(roleOf(combined, 'rider').legacy_combined_surfaces, true);

  const split = statusFor({ bot_token: RIDER_TOKEN, operations_bot_token: OPERATIONS_TOKEN });
  assert.equal(roleOf(split, 'rider').legacy_combined_surfaces, false);
});

// ── Migration availability ───────────────────────────────────────────────────

test('an unapplied migration is reported as its own state, not as unconfigured', () => {
  const status = statusFor({ bot_token: RIDER_TOKEN }, { multiBotColumnsAvailable: false });
  assert.equal(status.multi_bot_columns_available, false);
  // The rider bot is genuinely configured either way — its credential predates T1 —
  // so the pending migration must not degrade what is already known.
  assert.equal(roleOf(status, 'rider').status, TELEGRAM_ROLE_STATUS_CONFIGURED);
});

test('an applied migration is reported as available', () => {
  assert.equal(statusFor({ bot_token: RIDER_TOKEN }).multi_bot_columns_available, true);
});

// ── Group language mode ──────────────────────────────────────────────────────

test('group language options come from the T1 catalogue and nothing else', () => {
  // Invented enum values would be offered by the UI and refused by the CHECK
  // constraint, so the list is asserted exactly.
  assert.deepEqual(statusFor(null).group_language.available_modes, ['ar', 'en', 'bilingual']);
});

test('an unset group language mode reads as unset, with bilingual in effect', () => {
  const groupLanguage = statusFor({ group_language_mode: null }).group_language;
  assert.equal(groupLanguage.configured_mode, null);
  assert.equal(groupLanguage.effective_mode, 'bilingual');
  assert.equal(groupLanguage.default_mode, 'bilingual');
});

test('a stored group language mode is reported as both configured and effective', () => {
  const groupLanguage = statusFor({ group_language_mode: 'en' }).group_language;
  assert.equal(groupLanguage.configured_mode, 'en');
  assert.equal(groupLanguage.effective_mode, 'en');
});

test('an unsupported stored mode is not echoed back as a configured choice', () => {
  const groupLanguage = statusFor({ group_language_mode: 'fr' }).group_language;
  assert.equal(groupLanguage.configured_mode, null);
  assert.equal(groupLanguage.effective_mode, 'bilingual');
});

// ── Secret exposure ──────────────────────────────────────────────────────────

test('a fully configured payload carries no token, secret or credential', () => {
  const settings = {
    bot_token: RIDER_TOKEN,
    operations_bot_token: OPERATIONS_TOKEN,
    executive_bot_token: EXECUTIVE_TOKEN,
    admin_group_id: -100999,
    operations_group_id: -1001234567890,
    group_language_mode: 'bilingual',
    enabled: true,
  };
  const registry = registryFor(settings);
  const status = buildTelegramManagementStatus({
    settings,
    registry,
    multiBotColumnsAvailable: true,
  });

  const secrets = [
    RIDER_TOKEN,
    OPERATIONS_TOKEN,
    EXECUTIVE_TOKEN,
    ...registry.map((bot) => bot.webhookSecret),
    SERVICE_ROLE_KEY,
  ];
  assert.deepEqual(findManagementPayloadLeaks(status, secrets), []);

  // Belt and braces: the serialized form is what actually crosses the wire.
  const serialized = JSON.stringify(status);
  for (const secret of secrets) {
    assert.equal(serialized.includes(secret), false, `serialized payload leaked ${secret}`);
  }
});

test('the leak detector catches a forbidden key and a smuggled value', () => {
  // Guards the guard: a detector that returns [] for everything would make the
  // assertion above pass vacuously.
  assert.deepEqual(
    findManagementPayloadLeaks({ bot_token: 'x' }, []),
    ['bot_token is a forbidden key'],
  );
  assert.deepEqual(
    findManagementPayloadLeaks({ webhook_secret: 'x' }, []),
    ['webhook_secret is a forbidden key'],
  );
  assert.deepEqual(
    findManagementPayloadLeaks({ roles: [{ username: `bot-${RIDER_TOKEN}` }] }, [RIDER_TOKEN]),
    ['roles[0].username contains a secret value'],
  );
});

test('token_source is the only permitted mention of a token', () => {
  assert.deepEqual(findManagementPayloadLeaks({ token_source: 'env' }, []), []);
});

// T2 hardening follow-up (T3 section 57.A): only a harmless BOOLEAN should ever
// bypass the forbidden-key scan. A number describing a secret — a length, a byte
// count — is metadata about the credential and must still fail.
test('a harmless boolean bypasses the forbidden-key scan, but numeric secret metadata does not', () => {
  assert.deepEqual(findManagementPayloadLeaks({ can_save_token: true }, []), []);
  assert.deepEqual(findManagementPayloadLeaks({ token_managed_by_env: false }, []), []);
  assert.deepEqual(findManagementPayloadLeaks({ bot_token_length: 42 }, []), ['bot_token_length is a forbidden key']);
  assert.deepEqual(
    findManagementPayloadLeaks({ webhook_secret_byte_count: 32 }, []),
    ['webhook_secret_byte_count is a forbidden key'],
  );
  assert.deepEqual(
    findManagementPayloadLeaks({ nested: { credential_id: 7 } }, []),
    ['nested.credential_id is a forbidden key'],
  );
});

test('null or undefined under a forbidden-looking key is still not flagged — there is nothing there to leak', () => {
  assert.deepEqual(findManagementPayloadLeaks({ bot_token: null }, []), []);
  assert.deepEqual(findManagementPayloadLeaks({ bot_token: undefined }, []), []);
});

// ── Connection test ──────────────────────────────────────────────────────────

test('an unconfigured role reports not_configured without calling Telegram', async () => {
  let calls = 0;
  const result = await testTelegramBotConnection({
    role: 'operations',
    registry: registryFor({ bot_token: RIDER_TOKEN }),
    callBot: async () => {
      calls += 1;
      return { ok: true, result: {} };
    },
  });
  assert.equal(result.status, TELEGRAM_CONNECTION_NOT_CONFIGURED);
  assert.equal(result.username, null);
  assert.equal(calls, 0);
});

test('a successful test uses getMe only and returns the public username', async () => {
  const calls = [];
  const result = await testTelegramBotConnection({
    role: 'rider',
    registry: registryFor({ bot_token: RIDER_TOKEN }),
    callBot: async (token, method, payload) => {
      calls.push({ token, method, payload });
      return { ok: true, result: { id: 42, username: 'wasla_rider_bot', is_bot: true } };
    },
  });

  assert.equal(result.status, TELEGRAM_CONNECTION_OK);
  assert.equal(result.username, 'wasla_rider_bot');
  assert.deepEqual(calls.map((call) => call.method), ['getMe']);
  // §18 — a management screen must never be able to repoint a live bot.
  assert.equal(calls.some((call) => call.method === 'setWebhook'), false);
  // The credential came from the registry, never from a caller.
  assert.equal(calls[0].token, RIDER_TOKEN);
});

test('a refusal from Telegram reports unauthorized', async () => {
  const result = await testTelegramBotConnection({
    role: 'rider',
    registry: registryFor({ bot_token: RIDER_TOKEN }),
    callBot: async () => ({ ok: false, description: 'Unauthorized' }),
  });
  assert.equal(result.status, TELEGRAM_CONNECTION_UNAUTHORIZED);
  assert.equal(result.username, null);
});

test('a thrown call reports unreachable and forwards no error text', async () => {
  const result = await testTelegramBotConnection({
    role: 'rider',
    registry: registryFor({ bot_token: RIDER_TOKEN }),
    callBot: async () => {
      // The realistic leak: a fetch failure quoting the request URL, which contains
      // the token.
      throw new Error(`request to https://api.telegram.org/bot${RIDER_TOKEN}/getMe failed`);
    },
  });
  assert.equal(result.status, TELEGRAM_CONNECTION_UNREACHABLE);
  assert.deepEqual(findManagementPayloadLeaks(result, [RIDER_TOKEN]), []);
});

test('no connection result carries the token, whatever the outcome', async () => {
  const outcomes = [
    async () => ({ ok: true, result: { username: 'wasla_rider_bot' } }),
    async () => ({ ok: false, description: `bad token ${RIDER_TOKEN}` }),
    async () => { throw new Error(RIDER_TOKEN); },
  ];

  for (const callBot of outcomes) {
    const result = await testTelegramBotConnection({
      role: 'rider',
      registry: registryFor({ bot_token: RIDER_TOKEN }),
      callBot,
    });
    assert.deepEqual(findManagementPayloadLeaks(result, [RIDER_TOKEN]), []);
  }
});
