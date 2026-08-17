/**
 * Dispatches an inbound update to the router for its bot's role.
 *
 * The single place where "which bot" becomes "which code runs". Everything upstream
 * of here is identity; everything downstream is a role that has already been decided
 * and cannot be renegotiated. In particular the update body is not consulted for
 * routing — only for content — which is what makes `bot_role` in a request body, a
 * crafted `callback_data`, or a chat id matched against settings incapable of
 * changing where an update goes.
 *
 * T1 delivers the routing and the authorization boundaries. The operations and
 * executive routers authorize fully and then refuse politely, because their feature
 * surfaces are T5 and T6. That ordering is on purpose: the boundary ships and gets
 * reviewed before there is anything behind it worth attacking, rather than being
 * retrofitted around features already in production.
 */

import {
  TELEGRAM_BOT_ROLE_EXECUTIVE,
  TELEGRAM_BOT_ROLE_OPERATIONS,
  TELEGRAM_BOT_ROLE_RIDER,
} from './core/botRoles.js';
import { botAllowsChatType } from './core/botRegistry.js';
import { TelegramDeniedError, assertOperationsRequestAllowed } from './core/denyPolicy.js';
import { TelegramAuthorizationError } from './core/authorization.js';
import { telegramT } from './core/i18n.js';
import { normalizeGroupLanguageMode, resolveTelegramLocale } from './core/locale.js';

/**
 * The message an update is about, whichever shape it arrived in.
 *
 * A callback query carries the message its button was attached to, so the chat is
 * read from there. Kept separate from the sender: for a callback the sender is
 * `callback_query.from`, NOT `message.from` — `message.from` is the bot that posted
 * the keyboard. Conflating them would attribute every button press in the operations
 * group to the bot itself, and an authorization check on "the bot" passes trivially.
 */
export function updateMessage(update) {
  return update?.callback_query?.message ?? update?.message ?? null;
}

/** The human who caused this update. */
export function updateSender(update) {
  return update?.callback_query?.from ?? update?.message?.from ?? null;
}

/** Chat id as a string, or null. Telegram ids exceed nothing here but strings compare safely. */
export function updateChatId(update) {
  const chatId = updateMessage(update)?.chat?.id;
  return chatId === null || chatId === undefined ? null : String(chatId);
}

/** First whitespace-delimited token of the message text, `@botname` stripped. */
export function updateCommandText(update) {
  const message = updateMessage(update);
  const text = update?.message?.text ?? message?.text ?? message?.caption ?? '';
  return typeof text === 'string' ? text.trim() : '';
}

/** Raw callback data, or null. Attacker-shaped by definition — screened, never trusted. */
export function updateCallbackData(update) {
  const data = update?.callback_query?.data;
  return typeof data === 'string' ? data : null;
}

/**
 * Routes one update.
 *
 * `handlers.rider` is required and is the existing rider pipeline. The operations and
 * executive handlers are optional so T1 can ship the boundary with nothing behind it;
 * when absent the router still authorizes, then answers `common.not_available`.
 */
export async function routeTelegramUpdate(options) {
  const { bot, update } = options;
  if (!bot) throw new TypeError('routeTelegramUpdate requires a resolved bot');

  const message = updateMessage(update);
  if (!message) return { ignored: true, reason: 'no_message' };

  // Structural gate. Honours the rider bot's compatibility flag, so the live
  // operations group running on the rider token keeps working until an operations
  // bot is configured.
  if (!botAllowsChatType(bot, message.chat?.type)) {
    return { ignored: true, reason: 'chat_type_not_allowed', role: bot.role };
  }

  if (bot.role === TELEGRAM_BOT_ROLE_RIDER) return routeRiderUpdate(options);
  if (bot.role === TELEGRAM_BOT_ROLE_OPERATIONS) return routeOperationsUpdate(options);
  if (bot.role === TELEGRAM_BOT_ROLE_EXECUTIVE) return routeExecutiveUpdate(options);

  // Unreachable while the registry only produces declared roles. Present so that a
  // fourth role added to botRoles.js without a router fails closed instead of
  // falling through to whichever branch happens to be last.
  return { ignored: true, reason: 'no_router_for_role', role: bot.role };
}

/**
 * Rider updates go to the existing pipeline, unchanged.
 *
 * The whole compatibility story is this function. `processTelegramUpdate` keeps its
 * current behaviour — including its own admin-chat branches, its own rate limiting
 * and its own status checks — so deploying T1 changes nothing a rider or the
 * operations group can observe. T2 migrates it onto the core modules; T1 only
 * guarantees it is reached the same way as before.
 */
async function routeRiderUpdate({ bot, handlers, ...rest }) {
  if (typeof handlers?.rider !== 'function') {
    throw new TypeError('routeTelegramUpdate requires handlers.rider');
  }
  return handlers.rider({ ...rest, bot });
}

/**
 * Operations updates: screen for payroll, authorize, then hand to the T5 handler.
 *
 * The deny screen runs FIRST — before the group is checked, before the sender is
 * resolved, before anything is queried. `/salary` in the operations group must be
 * refused identically whether it came from the group's owner or a stranger, because
 * the refusal is about the CHAT, not the person. Authorizing first would also mean a
 * payroll probe from an authorized dispatcher gets further into the system than one
 * from anybody else, which is the wrong way round.
 */
async function routeOperationsUpdate({ bot, update, settings, handlers, ...rest }) {
  const groupMode = normalizeGroupLanguageMode(settings?.group_language_mode);

  try {
    assertOperationsRequestAllowed(bot.role, {
      commandText: updateCommandText(update),
      callbackData: updateCallbackData(update),
    });
  } catch (error) {
    if (error instanceof TelegramDeniedError) {
      return { handled: true, denied: true, reason: error.reason, role: bot.role, groupMode };
    }
    throw error;
  }

  if (typeof handlers?.operations !== 'function') {
    return {
      handled: true,
      unimplemented: true,
      role: bot.role,
      groupMode,
      // Rendered in the group's configured language(s) by the caller. T1 has no
      // operations feature to run, and saying so is better than silence — a group
      // bot that ignores its own commands looks broken, and broken invites poking.
      messageKey: 'common.not_available',
    };
  }

  return handlers.operations({ ...rest, bot, update, settings, groupMode });
}

/**
 * Executive updates: authorize the person, then hand to the T6 handler.
 *
 * No deny screen: an executive bot exists partly to answer finance questions, gated
 * by that executive's configured domains rather than by a blanket prohibition. The
 * gate is `assertExecutiveDomain`, applied per capability inside the handler.
 */
async function routeExecutiveUpdate({ bot, update, settings, handlers, ...rest }) {
  const sender = updateSender(update);
  const locale = resolveTelegramLocale({ telegramLanguageCode: sender?.language_code });

  if (typeof handlers?.executive !== 'function') {
    return {
      handled: true,
      unimplemented: true,
      role: bot.role,
      locale,
      messageKey: 'common.not_available',
    };
  }

  return handlers.executive({ ...rest, bot, update, settings, locale });
}

/**
 * Turns a refusal into the text to send back.
 *
 * One function so every role refuses in the same words. A denial that reads
 * differently from an authorization failure tells a prober which of the two they hit,
 * and that difference is exactly the information a probe is looking for — so both map
 * to a generic string and only the log distinguishes them.
 */
export function refusalText(error, locale) {
  if (error instanceof TelegramDeniedError) return telegramT(locale, 'deny.not_available_here');
  if (error instanceof TelegramAuthorizationError) return telegramT(locale, 'auth.not_authorized');
  return telegramT(locale, 'common.error');
}
