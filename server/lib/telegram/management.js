/**
 * What the Telegram management screen is allowed to know.
 *
 * ── Why this is a module and not a few lines in the action handler ───────────
 *
 * The management surface answers one question per bot role — "is this thing
 * configured, and how far?" — and every honest answer to it is derived from values
 * that must never leave the server: the three bot tokens and the webhook secrets
 * derived from them. A screen built by reaching into `settings` at the call site
 * would be one careless spread away from shipping a token to a browser, and the
 * leak would look like an ordinary field addition in review.
 *
 * So the projection happens here, once, from an allow list. The functions below
 * take the settings row and the registry and return objects assembled field by
 * field; nothing is spread from `settings`, so a column added to that table later
 * cannot appear in an API response by default. `descriptorLeaksNothing()` is the
 * companion assertion the tests use, and it is exported so it can be run over any
 * future shape rather than re-implemented per test.
 *
 * ── Configured is not connected ─────────────────────────────────────────────
 *
 * Reading a token out of configuration proves somebody typed a token. It does not
 * prove the token is valid, that the bot exists, that Telegram accepts it, or that
 * a webhook is registered. Those need a round trip to Telegram, which this module
 * does on demand only (`testTelegramBotConnection`) and never as a side effect of
 * rendering. Everything else reports configuration state and says so in its name.
 */

import {
  TELEGRAM_BOT_ROLES,
  TELEGRAM_BOT_ROLE_EXECUTIVE,
  TELEGRAM_BOT_ROLE_OPERATIONS,
  TELEGRAM_BOT_ROLE_RIDER,
} from './core/botRoles.js';
import { findBotByRole } from './core/botRegistry.js';
import {
  TELEGRAM_GROUP_LANGUAGE_MODES,
  TELEGRAM_DEFAULT_GROUP_LANGUAGE_MODE,
  normalizeGroupLanguageMode,
} from './core/locale.js';

/**
 * Configuration states one role can be in. Ordered least to most complete.
 *
 * `configuration_incomplete` exists because "has a token" and "is ready to serve"
 * are different for two of the three roles: the operations bot also needs its group
 * resolved (§19), and the executive bot also needs actor mapping that does not exist
 * yet (§35). Collapsing those into `configured` would be the UI claiming readiness
 * the runtime does not have — and the runtime fails closed, so the screen would be
 * the only thing saying otherwise.
 */
export const TELEGRAM_ROLE_STATUS_NOT_CONFIGURED = 'not_configured';
export const TELEGRAM_ROLE_STATUS_INCOMPLETE = 'configuration_incomplete';
export const TELEGRAM_ROLE_STATUS_CONFIGURED = 'configured';

/**
 * Machine-readable reasons a role is incomplete or unconfigured.
 *
 * Codes rather than sentences: the UI owns the wording in both languages, and a
 * server-authored Arabic string here would be a second translation catalog that
 * only the API knows about. They are also stable enough to assert on in a test.
 */
export const TELEGRAM_ROLE_REQUIREMENTS = Object.freeze({
  BOT_TOKEN: 'bot_token',
  OPERATIONS_GROUP: 'operations_group',
  EXECUTIVE_ACTOR_MAPPING: 'executive_actor_mapping',
});

/**
 * The settings column each role's credential is stored in, and whether that column
 * exists before the T1 migration.
 *
 * This table is what makes "you cannot save that yet" a fact rather than a guess. The
 * rider bot has always had `bot_token`, so it is saveable on today's production schema;
 * the other two columns arrive with 20260817120000, which is still unapplied. Attempting
 * the write and translating the Postgres error would work but would also mean the UI only
 * learns the truth AFTER an operator has typed a credential into a form — and a failed
 * write is exactly the moment you do not want to be handling a secret.
 */
const TOKEN_COLUMNS = Object.freeze({
  rider: { column: 'bot_token', requiresMultiBotMigration: false },
  operations: { column: 'operations_bot_token', requiresMultiBotMigration: true },
  executive: { column: 'executive_bot_token', requiresMultiBotMigration: true },
});

/** The column a role's token is written to. Never sent to a browser. */
export function tokenColumnForRole(role) {
  return TOKEN_COLUMNS[role]?.column ?? null;
}

/**
 * Whether this deployment can persist a token for this role right now.
 *
 * `false` means the schema is not ready — a different thing from "not permitted", and the
 * UI says so in different words.
 */
export function canPersistRoleToken(role, multiBotColumnsAvailable) {
  const spec = TOKEN_COLUMNS[role];
  if (!spec) return false;
  return spec.requiresMultiBotMigration ? multiBotColumnsAvailable === true : true;
}

/**
 * Whether this role's token comes from the environment.
 *
 * Worth surfacing because of what it implies for the setup form: the registry resolves
 * environment first, so a token saved into the database while an environment variable is
 * set would be stored and then ignored. An operator who is not told that will conclude
 * the save silently failed.
 */
function tokenManagedByEnvironment(role, env) {
  const source = { rider: 'TELEGRAM_RIDER_BOT_TOKEN', operations: 'TELEGRAM_OPERATIONS_BOT_TOKEN', executive: 'TELEGRAM_EXECUTIVE_BOT_TOKEN' }[role];
  return typeof env?.[source] === 'string' && env[source].trim() !== '';
}

/**
 * Whether the executive actor mapping exists.
 *
 * A constant, and false, because it genuinely is not implemented: `authorizeExecutiveAction`
 * requires a `resolveExecutiveActor` that no caller supplies yet, so every executive
 * request fails closed. This is a literal rather than a derived value so that the day
 * the mapping lands, the compiler-visible thing to change is one line here and the
 * card starts telling the truth on its own.
 */
/** Trims a possibly-null identifier to a non-empty string, or null. */
function normalizeIdentifier(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

/**
 * The unmet requirements for one role.
 *
 * The token requirement is listed first because it is the one that makes the others
 * moot, and the UI renders the list in order.
 */
function roleRequirements(role, { configured, operationsGroupConfigured, executiveActorMappingConfigured }) {
  const missing = [];
  if (!configured) missing.push(TELEGRAM_ROLE_REQUIREMENTS.BOT_TOKEN);
  if (role === TELEGRAM_BOT_ROLE_OPERATIONS && !operationsGroupConfigured) {
    missing.push(TELEGRAM_ROLE_REQUIREMENTS.OPERATIONS_GROUP);
  }
  if (role === TELEGRAM_BOT_ROLE_EXECUTIVE && !executiveActorMappingConfigured) {
    missing.push(TELEGRAM_ROLE_REQUIREMENTS.EXECUTIVE_ACTOR_MAPPING);
  }
  return missing;
}

function roleStatus(configured, missingRequirements) {
  if (!configured) return TELEGRAM_ROLE_STATUS_NOT_CONFIGURED;
  return missingRequirements.length === 0
    ? TELEGRAM_ROLE_STATUS_CONFIGURED
    : TELEGRAM_ROLE_STATUS_INCOMPLETE;
}

/**
 * The safe descriptor for one role.
 *
 * Every field is named explicitly. `token_source` says whether the credential lives
 * in the environment or in the settings column — an operational question an operator
 * genuinely needs answered, and answerable without the value. `legacy_combined_surfaces`
 * is surfaced because it is the single most surprising thing about the current
 * deployment: one bot is serving both riders and the operations group, and an operator
 * looking at three cards would otherwise have no way to see that.
 */
function botRoleDescriptor(role, { registry, operationsGroupConfigured, executiveActorMappingConfigured, multiBotColumnsAvailable, env }) {
  const bot = findBotByRole(registry, role);
  const configured = Boolean(bot);
  const missingRequirements = roleRequirements(role, { configured, operationsGroupConfigured, executiveActorMappingConfigured });

  return {
    role,
    configured,
    status: roleStatus(configured, missingRequirements),
    missing_requirements: missingRequirements,
    token_source: bot?.tokenSource ?? null,
    // True only for a rider bot that is still covering the operations group because
    // no operations bot is configured. Computed by the registry, not re-derived.
    legacy_combined_surfaces: bot?.legacyCombinedSurfaces === true,
    // ── Setup capability ────────────────────────────────────────────────────
    //
    // Three separate facts, because an operator faced with a disabled Save button needs
    // to know WHICH of them stopped it:
    //   can_save_token       — the schema has somewhere to put it
    //   token_managed_by_env — a saved value would be overridden by the environment
    can_save_token: canPersistRoleToken(role, multiBotColumnsAvailable),
    token_managed_by_env: tokenManagedByEnvironment(role, env),
  };
}

/**
 * The whole management payload.
 *
 * @param {object} options
 * @param {object|null} options.settings Row from telegram_settings.
 * @param {readonly object[]} options.registry Result of buildTelegramBotRegistry.
 * @param {boolean} options.multiBotColumnsAvailable Whether the T1 migration is applied.
 */
export function buildTelegramManagementStatus({
  settings,
  registry,
  multiBotColumnsAvailable,
  executiveActorMappingConfigured = false,
  env = process.env,
}) {
  // §19: `operations_group_id` only. `authorizeOperationsAction` falls back to
  // `admin_group_id` so today's single bot keeps working, but that fallback is a
  // compatibility artefact, not a configured operations group — reporting it as one
  // would be the screen signing off on a group nobody chose for this purpose. The
  // inheritance is disclosed separately instead.
  const operationsGroupId = normalizeIdentifier(settings?.operations_group_id);
  const legacyAdminGroupId = normalizeIdentifier(settings?.admin_group_id);
  const operationsGroupConfigured = operationsGroupId !== null;

  return {
    // False means the T1 migration has not been applied to this database. The UI
    // renders a distinct state for it: the new columns read as their defaults, so
    // "not configured" would be indistinguishable from a genuinely empty column.
    multi_bot_columns_available: multiBotColumnsAvailable === true,
    service_enabled: settings?.enabled !== false,
    roles: TELEGRAM_BOT_ROLES.map((role) => botRoleDescriptor(role, {
      registry, operationsGroupConfigured, executiveActorMappingConfigured, multiBotColumnsAvailable, env,
    })),
    operations_group: {
      configured: operationsGroupConfigured,
      // Whether the operations authorization path would currently fall back to the
      // legacy admin group. Disclosed, never presented as configuration.
      inherits_legacy_admin_group: !operationsGroupConfigured && legacyAdminGroupId !== null,
    },
    group_language: {
      // The stored value, or null when nothing was chosen. The UI shows the
      // effective value separately so "not chosen" stays visible as such.
      configured_mode: TELEGRAM_GROUP_LANGUAGE_MODES.includes(settings?.group_language_mode)
        ? settings.group_language_mode
        : null,
      effective_mode: normalizeGroupLanguageMode(settings?.group_language_mode),
      default_mode: TELEGRAM_DEFAULT_GROUP_LANGUAGE_MODE,
      // Straight from the T1 locale module, which is the same list the CHECK
      // constraint enforces. Never re-typed here: an invented option would be
      // offered by the UI and rejected by the database.
      available_modes: [...TELEGRAM_GROUP_LANGUAGE_MODES],
    },
    executive: {
      // Honest, and the reason the Executive card cannot claim readiness.
      actor_mapping_configured: executiveActorMappingConfigured === true,
    },
  };
}

// ── Connection test ──────────────────────────────────────────────────────────

/** Outcomes of a connection test. Sanitized; no Telegram error text reaches these. */
export const TELEGRAM_CONNECTION_OK = 'ok';
export const TELEGRAM_CONNECTION_NOT_CONFIGURED = 'not_configured';
export const TELEGRAM_CONNECTION_UNAUTHORIZED = 'unauthorized';
export const TELEGRAM_CONNECTION_UNREACHABLE = 'unreachable';

/**
 * Tests one role's stored credential against Telegram, read-only.
 *
 * `getMe` and nothing else. It is the only Telegram call that proves a token works
 * without changing anything: it registers no webhook, sends no message and touches
 * no chat. `setWebhook` would also prove the token valid and is deliberately absent
 * — §18 — because a management screen must not be able to repoint a production bot.
 *
 * The token comes from the registry, which built it from server configuration. There
 * is no parameter for one, so a browser cannot ask this endpoint to validate a token
 * it supplies — which would turn an admin screen into a token oracle for anybody who
 * reached it.
 *
 * The returned `username` is the bot's own public @name as Telegram reports it. That
 * is safe to show and is genuinely useful: it is how an operator confirms the token
 * in the box belongs to the bot they think it does. Nothing else from the response is
 * forwarded, and no branch returns Telegram's error text — a 401 body can quote the
 * request, and the request URL contains the token.
 *
 * @param {object} options
 * @param {string} options.role
 * @param {readonly object[]} options.registry
 * @param {(botToken: string, method: string, payload: object) => Promise<object>} options.callBot
 */
export async function testTelegramBotConnection({ role, registry, callBot }) {
  const bot = findBotByRole(registry, role);
  if (!bot) return { role, status: TELEGRAM_CONNECTION_NOT_CONFIGURED, username: null };

  let response;
  try {
    response = await callBot(bot.token, 'getMe', {});
  } catch {
    // Every failure mode of the call itself — DNS, TLS, timeout, a non-2xx from
    // Telegram — collapses to "unreachable". Distinguishing them for an operator
    // would mean surfacing the underlying message, and that message can carry the
    // token. The server log already has the redacted detail.
    return { role, status: TELEGRAM_CONNECTION_UNREACHABLE, username: null };
  }

  if (response?.ok !== true || !response?.result) {
    // Telegram answered and refused. For getMe the only realistic reason is that
    // the token is not a valid bot credential, which is the one distinction worth
    // making: "fix the token" and "check the network" are different actions.
    return { role, status: TELEGRAM_CONNECTION_UNAUTHORIZED, username: null };
  }

  return {
    role,
    status: TELEGRAM_CONNECTION_OK,
    username: normalizeIdentifier(response.result.username),
  };
}

// ── Validating a token the operator just typed ───────────────────────────────

/** A token that is not even shaped like a Telegram credential. Refused before any call. */
export const TELEGRAM_TOKEN_MALFORMED = 'malformed';

/**
 * Telegram's own token shape: a numeric bot id, a colon, then the secret part.
 *
 * Checked locally first so an obvious typo — a pasted username, a truncated copy — costs
 * nothing and never leaves the server. Deliberately loose about the secret part's length
 * and alphabet: Telegram has changed both, and a strict pattern here would reject valid
 * credentials while telling the operator their token is invalid.
 */
const TELEGRAM_TOKEN_SHAPE = /^\d{5,}:[A-Za-z0-9_-]{20,}$/u;

/** True when `value` could plausibly be a bot token. Says nothing about whether it works. */
export function looksLikeTelegramToken(value) {
  return typeof value === 'string' && TELEGRAM_TOKEN_SHAPE.test(value.trim());
}

/**
 * Checks a token the operator has typed but not yet saved.
 *
 * The one place in this codebase that touches a caller-supplied credential, so the rules
 * are tight:
 *
 *  - it is never stored, never logged, and never echoed back — not even a prefix;
 *  - the ONLY Telegram method it may call is `getMe`, which mutates nothing. In
 *    particular it must not call `setWebhook`, or a validation form would become a way to
 *    repoint somebody else's bot at this deployment;
 *  - the result is a verdict plus the bot's own public @name, and nothing else. Telegram's
 *    error text is discarded rather than forwarded: a 401 body can quote the request, and
 *    the request URL contains the token.
 *
 * Permission is the caller's job and is enforced in the action layer. This function
 * assumes it has already happened.
 *
 * @param {object} options
 * @param {string} options.token The unsaved candidate.
 * @param {(botToken: string, method: string, payload: object) => Promise<object>} options.callBot
 */
export async function validateUnsavedTelegramToken({ token, callBot }) {
  if (!looksLikeTelegramToken(token)) {
    return { status: TELEGRAM_TOKEN_MALFORMED, username: null, display_name: null };
  }

  let response;
  try {
    response = await callBot(token.trim(), 'getMe', {});
  } catch {
    return { status: TELEGRAM_CONNECTION_UNREACHABLE, username: null, display_name: null };
  }

  if (response?.ok !== true || !response?.result) {
    return { status: TELEGRAM_CONNECTION_UNAUTHORIZED, username: null, display_name: null };
  }

  return {
    status: TELEGRAM_CONNECTION_OK,
    username: normalizeIdentifier(response.result.username),
    // The bot's own display name, which the operator uses to confirm they pasted the
    // credential for the bot they meant. Public information.
    display_name: normalizeIdentifier(response.result.first_name),
  };
}

// ── Webhook status ───────────────────────────────────────────────────────────

export const TELEGRAM_WEBHOOK_CONFIGURED = 'configured';
export const TELEGRAM_WEBHOOK_NOT_CONFIGURED = 'not_configured';
export const TELEGRAM_WEBHOOK_UNKNOWN = 'unknown';

/**
 * Reads whether a webhook is registered, without changing it.
 *
 * `getWebhookInfo` is read-only, which is the whole reason this is safe to offer: the
 * mutating counterpart, `setWebhook`, is not reachable from here. The registered URL is
 * NOT returned — an operator does not need it, and it is deployment topology.
 *
 * `unknown` rather than `not_configured` when the call fails: the two are different, and
 * reporting "no webhook" for a network blip would send somebody to re-register a webhook
 * that was fine.
 */
export async function readTelegramWebhookStatus({ role, registry, callBot }) {
  const bot = findBotByRole(registry, role);
  if (!bot) return { status: TELEGRAM_WEBHOOK_NOT_CONFIGURED, pending_updates: null };

  let response;
  try {
    response = await callBot(bot.token, 'getWebhookInfo', {});
  } catch {
    return { status: TELEGRAM_WEBHOOK_UNKNOWN, pending_updates: null };
  }
  if (response?.ok !== true || !response?.result) {
    return { status: TELEGRAM_WEBHOOK_UNKNOWN, pending_updates: null };
  }

  const url = normalizeIdentifier(response.result.url);
  return {
    status: url === null ? TELEGRAM_WEBHOOK_NOT_CONFIGURED : TELEGRAM_WEBHOOK_CONFIGURED,
    // A backlog is the one genuinely actionable number here: it means Telegram has
    // updates it cannot deliver.
    pending_updates: Number.isFinite(response.result.pending_update_count)
      ? response.result.pending_update_count
      : null,
  };
}

// ── Leak assertion ───────────────────────────────────────────────────────────

/** Keys that must never appear anywhere in a management payload, at any depth. */
const FORBIDDEN_KEY_PATTERN = /token|secret|credential/iu;

/**
 * String-valued keys whose name matches the forbidden pattern but whose value is safe.
 *
 * `token_source` says WHERE a credential lives ('env' or 'settings'), not what it is.
 */
const ALLOWED_KEYS = new Set(['token_source']);

/**
 * Whether a value could possibly BE or CONTAIN a secret.
 *
 * Only a boolean or a bare absence (`null`/`undefined`) is exempt. A boolean cannot
 * carry a secret — so `can_save_token: true` and `token_managed_by_env: false` are
 * facts ABOUT a credential rather than the credential, and flagging them by name
 * alone would mean maintaining an ever-growing exemption list and, worse, training
 * whoever reads it to add entries without thinking.
 *
 * A NUMBER is not exempt, on purpose (T3 hardening — this used to read
 * `typeof value === 'string' || typeof value === 'object'`, which silently let a
 * forbidden-named key through whenever its value happened to be numeric).
 * `bot_token_length: 42` or `webhook_secret_byte_count: 32` are metadata ABOUT a
 * secret, not the secret itself, but they still describe it closely enough that a
 * field with that name has no business existing in a response the browser reads —
 * the fix for that is to not add the field, not to teach the detector to wave a
 * number through by type. Objects, arrays and strings are still suspect: they may
 * hold or be a string further down.
 */
function couldCarrySecret(value) {
  if (value === null || value === undefined) return false;
  return typeof value !== 'boolean';
}

/**
 * Walks a payload and returns every path that leaks, or an empty array.
 *
 * Two checks, because the two leaks look nothing alike. A key called `bot_token` is
 * the obvious one and is caught by name. The subtler one is a legitimate field
 * carrying a secret VALUE — a username field populated from the wrong variable — so
 * every string is also compared against the known secrets.
 *
 * Exported because it is the invariant, not a test helper: any new field on the
 * payload should be run through it, and a future shape gets the check for free.
 */
export function findManagementPayloadLeaks(payload, secrets = []) {
  const forbiddenValues = secrets.map(normalizeIdentifier).filter((value) => value !== null);
  const leaks = [];

  const walk = (node, path) => {
    if (typeof node === 'string') {
      if (forbiddenValues.some((secret) => node.includes(secret))) {
        leaks.push(`${path} contains a secret value`);
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${path}[${index}]`));
      return;
    }
    if (node === null || typeof node !== 'object') return;

    for (const [key, value] of Object.entries(node)) {
      const childPath = path === '' ? key : `${path}.${key}`;
      if (!ALLOWED_KEYS.has(key)
        && FORBIDDEN_KEY_PATTERN.test(key)
        && couldCarrySecret(value)) {
        leaks.push(`${childPath} is a forbidden key`);
      }
      walk(value, childPath);
    }
  };

  walk(payload, '');
  return leaks;
}

/** The roles a management payload may describe. Re-exported so callers need one import. */
export const TELEGRAM_MANAGEMENT_ROLES = Object.freeze([
  TELEGRAM_BOT_ROLE_RIDER,
  TELEGRAM_BOT_ROLE_OPERATIONS,
  TELEGRAM_BOT_ROLE_EXECUTIVE,
]);
