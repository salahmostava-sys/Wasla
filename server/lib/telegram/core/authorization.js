/**
 * Who is allowed to do what, per bot role.
 *
 * The registry answers "which bot is this?" from an unforgeable secret. This module
 * answers the next question — "and what may that bot's caller reach?" — and it is
 * the only module that answers it. The three roles fail in three different ways, so
 * each gets its own entry point rather than one parameterised check that reads as if
 * the three were variations on a theme:
 *
 *   rider      → identity is a linked employee; the risk is reading ANOTHER rider
 *   operations → identity is a group plus a member; the risk is trusting the group
 *   executive  → identity is a Wasla user; the risk is trusting the bot's obscurity
 */

import {
  TELEGRAM_BOT_ROLE_EXECUTIVE,
  TELEGRAM_BOT_ROLE_OPERATIONS,
  TELEGRAM_BOT_ROLE_RIDER,
  assertTelegramBotRole,
} from './botRoles.js';
import { assertCapabilityAllowed } from './denyPolicy.js';

/** The one capability that may reveal or resolve an IBAN update request. */
export const OPERATIONS_IBAN_REVIEW_CAPABILITY = 'operations.requests.iban.review';

/** A refusal. Never carries why, beyond a machine-readable reason code. */
export class TelegramAuthorizationError extends Error {
  constructor(reason, message = 'Not authorized') {
    super(message);
    this.name = 'TelegramAuthorizationError';
    this.reason = reason;
  }
}

/**
 * Capabilities each role may reach at all, as dotted prefixes.
 *
 * The allow list. Payroll appears in NO role's list, so denyPolicy is not the only
 * thing standing between the operations group and a salary figure — it is the
 * backstop for the case where this list is later widened by someone who did not
 * realise what they were widening it to include.
 */
const ROLE_CAPABILITY_PREFIXES = Object.freeze({
  [TELEGRAM_BOT_ROLE_RIDER]: Object.freeze([
    'rider.self',
  ]),
  [TELEGRAM_BOT_ROLE_OPERATIONS]: Object.freeze([
    'operations.riders',
    'operations.attendance',
    'operations.orders',
    'operations.vehicles',
    'operations.maintenance',
    'operations.violations',
    'operations.documents',
    'operations.expiries',
    'operations.requests',
    'operations.summary',
    'operations.alerts',
  ]),
  [TELEGRAM_BOT_ROLE_EXECUTIVE]: Object.freeze([
    'executive.workforce',
    'executive.operations',
    'executive.fleet',
    'executive.compliance',
    'executive.requests',
    'executive.summary',
    // Finance is reachable only when the executive's own configured domains say
    // so — see assertExecutiveDomain. Listing it here grants the bot the ability
    // to ask, never the answer.
    'executive.finance',
  ]),
});

/**
 * Throws unless `capability` is both allowed for the role and not payroll-denied.
 *
 * Order matters: the allow list is checked first so an unknown capability is
 * refused as unknown, then the deny list runs so a capability that IS on the allow
 * list but touches payroll is still refused. A capability that passes both is the
 * only kind a handler ever sees.
 */
export function assertRoleCapability(role, capability) {
  const prefixes = ROLE_CAPABILITY_PREFIXES[assertTelegramBotRole(role)];
  const normalized = typeof capability === 'string' ? capability.trim().toLowerCase() : '';
  const permitted = normalized !== '' && prefixes.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}.`),
  );
  if (!permitted) {
    throw new TelegramAuthorizationError('capability_not_in_role', 'Not available for this bot');
  }
  assertCapabilityAllowed(role, capability);
}

/**
 * True when the bot may cross into another role's capability namespace. It may not.
 *
 * Exists as its own predicate because it is the property the isolation tests assert
 * and the property a reviewer wants to check directly, rather than inferring it from
 * three allow lists.
 */
export function roleMayReachCapability(role, capability) {
  try {
    assertRoleCapability(role, capability);
    return true;
  } catch {
    return false;
  }
}

// ── Rider ────────────────────────────────────────────────────────────────────

/**
 * Establishes the rider's scope: exactly the employee linked to this chat.
 *
 * The returned scope carries the employee id the SERVER resolved from the chat id,
 * and `assertRiderOwnsEmployee` is the only sanctioned way to act on an employee id
 * thereafter. That indirection is the whole point: a rider request never carries an
 * employee id to begin with, so there is no parameter to tamper with — and if a
 * future handler is written to accept one (from a callback payload, a deep link, a
 * command argument), the comparison against this scope is what stops it from being
 * honoured.
 *
 * Account state is checked here: this is the rider-facing eligibility rule. An
 * inactive or ended employee, one whose sponsorship is absconded or terminated, or
 * one with Telegram switched off, has no scope at all. The rider conversation and
 * the fuel-import roster both ask this function, so those two cannot drift apart.
 * Known gap (tracked follow-up): the outbound audience
 * (outbound/audience.js isTelegramAudienceEligible) and the salary-slip recipients
 * (domains/telegramSalarySlips.js isSalarySlipRiderEligible) still admit terminated
 * riders.
 *
 * `requireTelegramEnabled: false` leaves the Telegram opt-out out of the check, for
 * office-side rosters (the fuel import) where a rider who muted the bot is still a
 * rider. Every other rule still applies.
 */
export function authorizeRiderScope(bot, { employee }, { requireTelegramEnabled = true } = {}) {
  if (!bot || bot.role !== TELEGRAM_BOT_ROLE_RIDER) {
    throw new TelegramAuthorizationError('wrong_bot_role');
  }
  if (!employee?.id) {
    throw new TelegramAuthorizationError('rider_not_linked');
  }
  if (employee.status === 'inactive' || employee.status === 'ended') {
    throw new TelegramAuthorizationError('employee_not_active');
  }
  if (employee.sponsorship_status === 'absconded') {
    throw new TelegramAuthorizationError('employee_absconded');
  }
  if (employee.sponsorship_status === 'terminated') {
    throw new TelegramAuthorizationError('employee_terminated');
  }
  if (requireTelegramEnabled && employee.telegram_notifications_enabled === false) {
    throw new TelegramAuthorizationError('telegram_disabled_for_employee');
  }
  return Object.freeze({
    role: TELEGRAM_BOT_ROLE_RIDER,
    employeeId: employee.id,
    employeeName: employee.name ?? null,
  });
}

/**
 * Throws unless `employeeId` is the rider's own.
 *
 * String-compared after coercion because ids arrive as UUID strings from Postgres
 * but could arrive as something else from a hand-written callback payload, and
 * `undefined === undefined` must not read as a match — hence the explicit
 * emptiness check first.
 */
export function assertRiderOwnsEmployee(scope, employeeId) {
  const requested = employeeId === null || employeeId === undefined ? '' : String(employeeId);
  if (requested === '' || requested !== String(scope.employeeId)) {
    throw new TelegramAuthorizationError('rider_scope_violation', 'Not available');
  }
  return scope.employeeId;
}

// ── Operations ───────────────────────────────────────────────────────────────

/**
 * Authorizes one interactive operations action: right bot, right group, right person.
 *
 * All three, every time, because each alone is insufficient in a way that is easy
 * to talk yourself out of:
 *
 *   - Right bot: without it, the rider bot's token could drive operations handlers.
 *   - Right group: the configured operations chat, compared as a string. A bot can
 *     be added to any group by anyone who can add bots; an unconfigured group is a
 *     group Wasla has never heard of.
 *   - Right person: and this is the one that matters. Group membership is a Telegram
 *     fact, managed by whoever holds admin rights in a chat app. It is not a Wasla
 *     authorization decision and must never be read as one. The sender's Telegram
 *     user id has to map to an active Wasla user who holds the relevant permission
 *     — so a contractor added to the group for one shift can read what the group is
 *     sent, but cannot make the bot do anything on Wasla's behalf.
 *
 * `resolveOperationsActor` is injected rather than queried here so this module stays
 * free of database access and the routers decide how the lookup is done.
 */
export async function authorizeOperationsAction(bot, {
  chatId,
  senderTelegramUserId,
  settings,
  capability,
  resolveOperationsActor,
}) {
  if (!bot || bot.role !== TELEGRAM_BOT_ROLE_OPERATIONS) {
    throw new TelegramAuthorizationError('wrong_bot_role');
  }

  const configuredGroupId = settings?.operations_group_id ?? settings?.admin_group_id ?? null;
  if (!configuredGroupId || String(chatId) !== String(configuredGroupId)) {
    throw new TelegramAuthorizationError('chat_not_operations_group');
  }

  if (senderTelegramUserId === null || senderTelegramUserId === undefined) {
    throw new TelegramAuthorizationError('sender_unknown');
  }

  // Capability is checked before the actor lookup so a denied capability never
  // becomes a reason to run a query, and so the refusal for `/salary` is identical
  // whether or not the sender happens to be a Wasla user.
  assertRoleCapability(TELEGRAM_BOT_ROLE_OPERATIONS, capability);

  const actor = await resolveOperationsActor(String(senderTelegramUserId));
  if (!actor?.userId) {
    throw new TelegramAuthorizationError('sender_not_wasla_user');
  }
  if (actor.isActive === false) {
    throw new TelegramAuthorizationError('wasla_user_inactive');
  }
  if (!actor.capabilities?.includes?.(capability)) {
    throw new TelegramAuthorizationError('missing_operations_permission');
  }

  return Object.freeze({
    role: TELEGRAM_BOT_ROLE_OPERATIONS,
    userId: actor.userId,
    chatId: String(chatId),
    capability,
  });
}

/**
 * Authorizes IBAN review without letting callers choose a broader capability.
 *
 * This deliberately delegates actor resolution to the T5/T6 integration. Until
 * that mapping exists, there is no production shortcut and group membership alone
 * remains insufficient.
 */
export function authorizeOperationsIbanReview(bot, options) {
  return authorizeOperationsAction(bot, {
    ...options,
    capability: OPERATIONS_IBAN_REVIEW_CAPABILITY,
  });
}

// ── Executive ────────────────────────────────────────────────────────────────

/**
 * Authorizes an executive action.
 *
 * Knowing the bot's @username is not authorization. Nor is having pressed Start:
 * anyone can do both, and a private bot that answers whoever opens it is a public
 * bot with a longer name. Authorization is the chain in §25 — Telegram user id →
 * Wasla user → active account → executive Telegram access explicitly granted →
 * domain permissions — and every link is checked, because each one is a different
 * revocation path that has to actually revoke.
 *
 * `executiveAccessEnabled` is separate from having permissions on purpose. A
 * finance director has finance permissions in the web app; that must not silently
 * become a Telegram channel for the same data on a personal phone. Somebody has to
 * turn this on for them.
 */
export async function authorizeExecutiveAction(bot, {
  senderTelegramUserId,
  capability,
  resolveExecutiveActor,
}) {
  if (!bot || bot.role !== TELEGRAM_BOT_ROLE_EXECUTIVE) {
    throw new TelegramAuthorizationError('wrong_bot_role');
  }
  if (senderTelegramUserId === null || senderTelegramUserId === undefined) {
    throw new TelegramAuthorizationError('sender_unknown');
  }

  assertRoleCapability(TELEGRAM_BOT_ROLE_EXECUTIVE, capability);

  const actor = await resolveExecutiveActor(String(senderTelegramUserId));
  if (!actor?.userId) {
    throw new TelegramAuthorizationError('sender_not_wasla_user');
  }
  if (actor.isActive === false) {
    throw new TelegramAuthorizationError('wasla_user_inactive');
  }
  if (actor.executiveAccessEnabled !== true) {
    throw new TelegramAuthorizationError('executive_access_not_granted');
  }

  assertExecutiveDomain(actor, capability);

  return Object.freeze({
    role: TELEGRAM_BOT_ROLE_EXECUTIVE,
    userId: actor.userId,
    capability,
  });
}

/**
 * Throws unless the executive's configured domains cover this capability.
 *
 * `allowedDomains` is an explicit list. There is no wildcard and no "admin sees
 * everything" shortcut, which §26 requires: an absent or empty list authorizes
 * nothing rather than everything, so a half-configured executive is a locked-out
 * executive and not an unrestricted one.
 */
export function assertExecutiveDomain(actor, capability) {
  const domains = Array.isArray(actor?.allowedDomains) ? actor.allowedDomains : [];
  const normalized = typeof capability === 'string' ? capability.trim().toLowerCase() : '';
  // Payroll is deliberately not inherited from the broader finance domain. It is
  // a second, exact opt-in so granting ordinary finance summaries cannot silently
  // expose salary information on a personal device.
  if (normalized === 'executive.finance.payroll'
      && !domains.some((domain) => String(domain).trim().toLowerCase() === normalized)) {
    throw new TelegramAuthorizationError('executive_domain_not_configured', 'Not available');
  }
  const permitted = domains.some((domain) => {
    const prefix = typeof domain === 'string' ? domain.trim().toLowerCase() : '';
    return prefix !== '' && (normalized === prefix || normalized.startsWith(`${prefix}.`));
  });
  if (!permitted) {
    throw new TelegramAuthorizationError('executive_domain_not_configured', 'Not available');
  }
}
