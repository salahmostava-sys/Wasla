/**
 * The one place that says what a Telegram bot role IS.
 *
 * Wasla runs three Telegram experiences from one codebase. They share domain
 * services but they do NOT share an authorization boundary: a rider may only
 * ever see their own row, the operations group must never see payroll, and an
 * executive's reach is whatever their Wasla permissions say and nothing more.
 *
 * Those boundaries are only real if "which bot is this?" has exactly one answer
 * computed in exactly one place. Scattering `if (chatId === settings.x)` or
 * `if (token === ...)` through feature files is how such boundaries rot: each
 * new handler re-derives the role slightly differently, and the weakest
 * derivation becomes the system's actual security model.
 *
 * So: roles are declared here, resolved in botRegistry.js from a credential the
 * caller must already possess, and enforced in authorization.js. Nothing else
 * decides a role.
 */

/**
 * @typedef {'rider' | 'operations' | 'executive'} TelegramBotRole
 */

/** Private self-service bot. Scope is always the one linked employee. */
export const TELEGRAM_BOT_ROLE_RIDER = 'rider';

/** Bot inside the company operations group. Operational data, never payroll. */
export const TELEGRAM_BOT_ROLE_OPERATIONS = 'operations';

/** Private bot for authorized executives. Scope is their Wasla permissions. */
export const TELEGRAM_BOT_ROLE_EXECUTIVE = 'executive';

/** Every role, in escalating-trust order. Frozen: this list is a contract. */
export const TELEGRAM_BOT_ROLES = Object.freeze([
  TELEGRAM_BOT_ROLE_RIDER,
  TELEGRAM_BOT_ROLE_OPERATIONS,
  TELEGRAM_BOT_ROLE_EXECUTIVE,
]);

const ROLE_SET = new Set(TELEGRAM_BOT_ROLES);

/**
 * True only for one of the three declared roles.
 *
 * Deliberately strict about type as well as value: `isTelegramBotRole(['rider'])`
 * and `isTelegramBotRole(new String('rider'))` are both false, because a value
 * that merely stringifies to a role name is not a role.
 */
export function isTelegramBotRole(value) {
  return typeof value === 'string' && ROLE_SET.has(value);
}

/**
 * Narrows an untrusted value to a role, or throws.
 *
 * Used at boundaries where a role is being handed to policy code. It exists so a
 * bug that lets `undefined` reach an authorization check fails loudly instead of
 * silently matching no deny rule and being treated as permitted.
 */
export function assertTelegramBotRole(value) {
  if (!isTelegramBotRole(value)) {
    throw new TypeError(`Unknown Telegram bot role: ${typeof value === 'string' ? value : typeof value}`);
  }
  return value;
}

/**
 * Which chat scopes each role is allowed to be addressed in.
 *
 * This is a structural rule, not a permission: the rider and executive bots are
 * private bots, so an update from a group is malformed for them regardless of who
 * sent it, and the operations bot has no business holding private conversations.
 * Checking it early means the role-specific routers never have to wonder whether
 * `chat.type` is trustworthy for their purposes.
 *
 * Telegram's own chat types are used verbatim; `supergroup` is what an upgraded
 * group reports and must be accepted wherever `group` is.
 *
 * IMPORTANT — this is the TARGET rule, and today's production bot violates it.
 * The single existing bot serves riders in private chats AND the operations group
 * (fuel import, /find, /stats, approve buttons) on one token. Enforcing this table
 * against it would take those surfaces offline the moment T1 deploys, which §5 of
 * the plan forbids. So callers must go through `botAllowsChatType()` in
 * botRegistry.js, which honours the compatibility flag, rather than reading this
 * table directly.
 */
export const TELEGRAM_ROLE_CHAT_SCOPES = Object.freeze({
  [TELEGRAM_BOT_ROLE_RIDER]: Object.freeze(['private']),
  [TELEGRAM_BOT_ROLE_OPERATIONS]: Object.freeze(['group', 'supergroup']),
  [TELEGRAM_BOT_ROLE_EXECUTIVE]: Object.freeze(['private']),
});

/** True when `chatType` is a scope this role may legitimately be addressed in. */
export function roleAllowsChatType(role, chatType) {
  const scopes = TELEGRAM_ROLE_CHAT_SCOPES[assertTelegramBotRole(role)];
  return typeof chatType === 'string' && scopes.includes(chatType);
}
