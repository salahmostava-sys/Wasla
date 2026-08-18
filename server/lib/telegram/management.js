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
 * Whether the executive actor mapping exists.
 *
 * A constant, and false, because it genuinely is not implemented: `authorizeExecutiveAction`
 * requires a `resolveExecutiveActor` that no caller supplies yet, so every executive
 * request fails closed. This is a literal rather than a derived value so that the day
 * the mapping lands, the compiler-visible thing to change is one line here and the
 * card starts telling the truth on its own.
 */
const EXECUTIVE_ACTOR_MAPPING_IMPLEMENTED = false;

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
function roleRequirements(role, { configured, operationsGroupConfigured }) {
  const missing = [];
  if (!configured) missing.push(TELEGRAM_ROLE_REQUIREMENTS.BOT_TOKEN);
  if (role === TELEGRAM_BOT_ROLE_OPERATIONS && !operationsGroupConfigured) {
    missing.push(TELEGRAM_ROLE_REQUIREMENTS.OPERATIONS_GROUP);
  }
  if (role === TELEGRAM_BOT_ROLE_EXECUTIVE && !EXECUTIVE_ACTOR_MAPPING_IMPLEMENTED) {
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
function botRoleDescriptor(role, { registry, operationsGroupConfigured }) {
  const bot = findBotByRole(registry, role);
  const configured = Boolean(bot);
  const missingRequirements = roleRequirements(role, { configured, operationsGroupConfigured });

  return {
    role,
    configured,
    status: roleStatus(configured, missingRequirements),
    missing_requirements: missingRequirements,
    token_source: bot?.tokenSource ?? null,
    // True only for a rider bot that is still covering the operations group because
    // no operations bot is configured. Computed by the registry, not re-derived.
    legacy_combined_surfaces: bot?.legacyCombinedSurfaces === true,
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
    roles: TELEGRAM_BOT_ROLES.map(
      (role) => botRoleDescriptor(role, { registry, operationsGroupConfigured }),
    ),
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
      actor_mapping_configured: EXECUTIVE_ACTOR_MAPPING_IMPLEMENTED,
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

// ── Leak assertion ───────────────────────────────────────────────────────────

/** Keys that must never appear anywhere in a management payload, at any depth. */
const FORBIDDEN_KEY_PATTERN = /token|secret|credential/iu;

/** `token_source` names WHERE a token lives, not what it is. The one exemption. */
const ALLOWED_KEYS = new Set(['token_source']);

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
      if (!ALLOWED_KEYS.has(key) && FORBIDDEN_KEY_PATTERN.test(key)) {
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
