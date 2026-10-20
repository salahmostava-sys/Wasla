/**
 * Resolves WHICH bot an inbound Telegram update belongs to, and therefore which
 * authorization boundary applies to it.
 *
 * ── Why the webhook secret is the identity ──────────────────────────────────
 *
 * Telegram gives a webhook almost nothing to identify the receiving bot with. The
 * update body describes the SENDER, not the bot; `message.from.id` is the human,
 * and even the bot's own id only appears in some update shapes. Everything that
 * looks convenient is attacker-shaped:
 *
 *   - `body.bot_role`            — chosen by whoever posts to the endpoint
 *   - `callback_query.data`      — chosen by whoever crafts an inline button
 *   - `?role=` query parameter   — chosen by the caller
 *   - `chat.id` matched to settings — proves which CHAT, not which BOT, and two
 *                                  bots in the same group produce identical ids
 *
 * What the platform does give us is `secret_token`: a value we choose per bot when
 * calling setWebhook, which Telegram then echoes in the
 * `X-Telegram-Bot-Api-Secret-Token` header of every update for THAT bot.
 *
 * This repo already derives that secret as HMAC-SHA256(service_role_key, bot_token)
 * — see telegramWebhookSecret() in server/lib/telegramWebhook.js. That derivation
 * turns out to be exactly what a multi-bot registry needs, for free:
 *
 *   - it is deterministic, so the server can recompute each configured bot's
 *     expected secret and does not need to store a second credential;
 *   - distinct tokens produce independently derived secrets, while duplicate
 *     configured tokens are rejected before routing so one secret cannot name two
 *     roles;
 *   - it is unforgeable, because producing the operations bot's secret requires
 *     the operations bot token or the service role key.
 *
 * So role resolution is: match the presented secret against the registry, in
 * constant time, and take the role of the entry it matched. An attacker who wants
 * to be treated as `executive` must first hold the executive bot's credentials, at
 * which point the registry is not what failed. Role is NEVER read from the body.
 *
 * ── Why one webhook path, not three ─────────────────────────────────────────
 *
 * Separate routes per bot would also be trustworthy, but this repo mounts the
 * webhook twice — api/telegram-webhook.js for Vercel and server/index.js for
 * Express — and both are on the deployment's security-sensitive bypass list. Three
 * paths means six mount points and three chances to forget the secret check on
 * one of them. Secret-based resolution keeps a single audited entry point, and the
 * existing rider bot's setWebhook registration does not have to change at all.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  TELEGRAM_BOT_ROLE_EXECUTIVE,
  TELEGRAM_BOT_ROLE_OPERATIONS,
  TELEGRAM_BOT_ROLE_RIDER,
  TELEGRAM_ROLE_CHAT_SCOPES,
  assertTelegramBotRole,
} from './botRoles.js';

/**
 * Where each role's token comes from, in precedence order.
 *
 * Environment first, deliberately. The rider token lives in `telegram_settings`
 * for historical reasons and must keep working, but a credential that never
 * enters the database cannot be reached by a future SELECT bug, a backup, or a
 * replica — so a deployment that sets the env var gets the stronger arrangement
 * without a migration, and the column stays available for the Telegram Control
 * Center to manage in T7.
 */
const TOKEN_SOURCES = Object.freeze({
  [TELEGRAM_BOT_ROLE_RIDER]: Object.freeze({
    env: 'TELEGRAM_RIDER_BOT_TOKEN',
    // The historical column. Still the production rider credential today.
    settingsColumn: 'bot_token',
  }),
  [TELEGRAM_BOT_ROLE_OPERATIONS]: Object.freeze({
    env: 'TELEGRAM_OPERATIONS_BOT_TOKEN',
    settingsColumn: 'operations_bot_token',
  }),
  [TELEGRAM_BOT_ROLE_EXECUTIVE]: Object.freeze({
    env: 'TELEGRAM_EXECUTIVE_BOT_TOKEN',
    settingsColumn: 'executive_bot_token',
  }),
});

/** Trims and rejects blank/placeholder tokens so `''` never counts as configured. */
function normalizeToken(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * The one token-precedence policy used by inbound and outbound Telegram paths.
 * Environment wins; the role's legacy/settings column remains the compatibility
 * fallback. Returning null means the role is not configured.
 */
export function resolveTelegramBotToken(role, settings, env = process.env) {
  const source = TOKEN_SOURCES[assertTelegramBotRole(role)];
  return normalizeToken(env?.[source.env]) ?? normalizeToken(settings?.[source.settingsColumn]);
}

/**
 * The webhook secret for one token.
 *
 * The setWebhook path delegates to this function too, so registration and inbound
 * resolution cannot drift to different HMAC rules.
 */
export function deriveWebhookSecret(botToken, serviceRoleKey) {
  if (!botToken || !serviceRoleKey) return null;
  return createHmac('sha256', serviceRoleKey).update(botToken).digest('hex');
}

/**
 * Constant-time equality for two hex secrets.
 *
 * Length is compared first because timingSafeEqual throws on a length mismatch,
 * and the length of a hex digest is public anyway — it is fixed by the algorithm,
 * so leaking it leaks nothing about the value.
 */
function secretsMatch(received, expected) {
  if (typeof received !== 'string' || typeof expected !== 'string') return false;
  // Byte length, not string length: a same-length string with multi-byte
  // characters would otherwise reach timingSafeEqual and throw RangeError.
  const receivedBytes = Buffer.from(received, 'utf8');
  const expectedBytes = Buffer.from(expected, 'utf8');
  if (receivedBytes.length !== expectedBytes.length) return false;
  return timingSafeEqual(receivedBytes, expectedBytes);
}

/**
 * Builds the registry of configured bots.
 *
 * Returns one entry per role that actually has a token. A role with no token is
 * absent rather than present-and-disabled: absent means an update claiming to be
 * from it can never match a secret, which is the fail-closed behaviour. Nothing
 * here throws when a role is unconfigured, because during the T2–T6 rollout the
 * normal state is exactly one configured bot.
 *
 * @param {object} options
 * @param {object|null} options.settings  Row from telegram_settings, or null.
 * @param {string} options.serviceRoleKey Key the webhook secret is derived from.
 * @param {object} [options.env]          Injected for tests; defaults to process.env.
 */
export function buildTelegramBotRegistry({ settings, serviceRoleKey, env = process.env }) {
  const bots = [];

  for (const [role, source] of Object.entries(TOKEN_SOURCES)) {
    const envToken = normalizeToken(env?.[source.env]);
    const token = resolveTelegramBotToken(role, settings, env);
    if (!token) continue;
    const webhookSecret = deriveWebhookSecret(token, serviceRoleKey);
    if (!webhookSecret) continue;
    bots.push({ role, token, webhookSecret, tokenSource: envToken ? 'env' : 'settings' });
  }

  const rolesByToken = new Map();
  for (const bot of bots) {
    const roles = rolesByToken.get(bot.token) ?? [];
    roles.push(bot.role);
    rolesByToken.set(bot.token, roles);
  }
  const duplicateRoleGroups = [...rolesByToken.values()].filter((roles) => roles.length > 1);
  if (duplicateRoleGroups.length > 0) {
    const roleList = duplicateRoleGroups.map((roles) => roles.join(', ')).join('; ');
    throw new Error(`Duplicate Telegram bot configuration detected for roles: ${roleList}`);
  }

  // Compatibility, and the reason this is computed here rather than guessed by
  // callers: the production bot serves riders privately AND runs the operations
  // group off one token. Until a dedicated operations bot exists there is nowhere
  // else for those group surfaces to live, so the rider bot keeps them. The moment
  // an operations token is configured, the flag drops and the rider bot becomes
  // private-only — which is the T2/T5 cutover, expressed as configuration rather
  // than as a code change.
  const hasOperationsBot = bots.some((bot) => bot.role === TELEGRAM_BOT_ROLE_OPERATIONS);
  return Object.freeze(bots.map((bot) => Object.freeze({
    ...bot,
    legacyCombinedSurfaces: bot.role === TELEGRAM_BOT_ROLE_RIDER && !hasOperationsBot,
  })));
}

/**
 * Finds the bot whose webhook secret the caller presented.
 *
 * Every configured entry is compared even after a match is found. Returning early
 * would make the number of comparisons depend on which bot matched, and with three
 * bots that is a genuinely observable difference — small, but free to avoid.
 *
 * Returns null for an unknown secret. The caller answers 401 and does not say why:
 * distinguishing "no such bot" from "wrong secret" tells a prober whether a role
 * is configured at all.
 */
export function resolveBotByWebhookSecret(registry, receivedSecret) {
  const matches = [];
  for (const bot of registry) {
    if (secretsMatch(receivedSecret, bot.webhookSecret)) matches.push(bot);
  }
  return matches.length === 1 ? matches[0] : null;
}

/** The configured bot for a role, or null. For outbound sends, never for routing. */
export function findBotByRole(registry, role) {
  return registry.find((bot) => bot.role === assertTelegramBotRole(role)) ?? null;
}

/**
 * Whether this bot may be addressed from this chat type.
 *
 * The gate that honours `legacyCombinedSurfaces`, and the only one feature code
 * should call. A compatibility-mode rider bot accepts group chats because the
 * live operations group still runs on it; a rider bot that has been superseded by
 * a real operations bot does not.
 */
export function botAllowsChatType(bot, chatType) {
  if (!bot) return false;
  if (bot.legacyCombinedSurfaces) return typeof chatType === 'string' && chatType !== '';
  return TELEGRAM_ROLE_CHAT_SCOPES[assertTelegramBotRole(bot.role)].includes(chatType);
}

/**
 * The safe projection of a bot for logs, API responses and diagnostics.
 *
 * The token and the webhook secret are both omitted, and the secret matters as
 * much as the token: it is derived from the token under the service role key, so
 * publishing it both authenticates a forged webhook post and hands out an oracle
 * for the derivation. `tokenSource` is included because "is it in env or in the
 * database?" is a real operational question that can be answered without the value.
 */
export function publicBotDescriptor(bot) {
  if (!bot) return null;
  return { role: bot.role, configured: true, token_source: bot.tokenSource };
}

/** Roles that are configured. The shape the settings UI and health check may see. */
export function publicRegistryStatus(registry) {
  const configured = new Set(registry.map((bot) => bot.role));
  return Object.fromEntries(
    Object.keys(TOKEN_SOURCES).map((role) => [role, configured.has(role)]),
  );
}
