/**
 * The rider's side of the conversation: everything that happens once the dispatcher
 * has decided a private chat belongs to the rider bot.
 *
 * Order, and why:
 *   1. rate limit (before any database read about the rider);
 *   2. an inline-button callback is a violation acknowledgement;
 *   3. otherwise find the employee linked to the chat (unlinked and ambiguous are
 *      answered here, with the link prompt and the office pointer);
 *   4. record the activity, then reply — eligibility is decided once, by
 *      `authorizeRiderScope`, for both the message and the callback path.
 *
 * Telegram is reached only through `transport` ({ sendMessage, callBot }), so the
 * conversation neither knows a bot token nor performs a network call of its own.
 */

import { createRequire } from 'node:module';
import { checkRateLimit } from '../../rateLimit.js';
import { authorizeRiderScope, TelegramAuthorizationError } from '../core/authorization.js';
import { TELEGRAM_BOT_ROLE_RIDER } from '../core/botRoles.js';
import { telegramT } from '../core/i18n.js';
import { resolveTelegramLocale } from '../core/locale.js';
import { riyadhToday } from '../core/time.js';
import { updateSender } from '../router.js';
import { formatOrderReply, menuText, parseRiderAction, readRiderFigures } from './orders.js';
import { parseRiderSelfServiceAction } from './parse.js';
import { replyForRiderSelfServiceAction } from './replies.js';
import { acknowledgeRiderViolation } from './violations.js';

const require = createRequire(import.meta.url);
const { getErrorMessage, logError } = require('../../../../api/_lib.js');

const RIDER_BOT = Object.freeze({ role: TELEGRAM_BOT_ROLE_RIDER });

const UNLINKED_KEYBOARD = {
  keyboard: [
    [{ text: '🆔 استخراج معرف حسابي (Chat ID)' }],
    [{ text: '❓ كيفية تفعيل الحساب' }],
  ],
  resize_keyboard: true,
  is_persistent: true,
  one_time_keyboard: false,
};

/**
 * Which language to answer this update in.
 *
 * Delegates to the T1 resolver rather than deciding anything itself, so the rider
 * bot, the group formatter and every later role agree on the priority. Called twice
 * per update on purpose: once before the rider is known — where `language_code` from
 * the sender's Telegram app is genuinely all there is — and again once the employee
 * row has been read, so their recorded preference can take part.
 */
function riderLocale(update, employee) {
  return resolveTelegramLocale({
    telegramLanguageCode: updateSender(update)?.language_code,
    employeePreferredLanguage: employee?.preferred_language,
  });
}

async function findLinkedRider(adminClient, chatId) {
  const { data: employees, error } = await adminClient
    .from('employees')
    .select('id, name, status, sponsorship_status, telegram_notifications_enabled, preferred_language')
    .eq('telegram_chat_id', String(chatId))
    .limit(2);
  if (error) throw new Error(error.message);
  if (!employees?.length) return { kind: 'unlinked' };
  if (employees.length > 1) return { kind: 'ambiguous' };
  return { kind: 'linked', employee: employees[0] };
}

/**
 * Records the update and says whether it is new. Telegram redelivers an update it
 * did not see acknowledged; `false` means this update_id was already handled, so
 * the caller must not repeat its side effects. A failure to record is treated as new:
 * serving the rider twice is better than not serving them.
 */
async function recordTelegramBotActivity(context, employee, action) {
  const { adminClient, chatId, updateId, telegramUsername } = context;
  const { data: isNew, error } = await adminClient.rpc('record_telegram_bot_activity', {
    p_employee_id: employee.id,
    p_update_id: updateId,
    p_telegram_chat_id: chatId,
    p_action: action,
    p_telegram_username: telegramUsername ?? null,
  });

  if (error) {
    logError('Telegram bot activity could not be recorded', {
      employee_id: employee.id,
      update_id: updateId,
      error: error.message,
    });
    return true;
  }
  return isNew !== false;
}

/**
 * The single eligibility check: null when the rider may be served, otherwise the
 * `authorizeRiderScope` refusal reason. Nothing else in the conversation looks at an
 * employee's status.
 */
function eligibilityRefusal(bot, employee) {
  try {
    authorizeRiderScope(bot, { employee });
    return null;
  } catch (error) {
    if (error instanceof TelegramAuthorizationError) return error.reason;
    throw error;
  }
}

function refusalMessageKey(reason) {
  return reason === 'telegram_disabled_for_employee'
    ? 'rider.gate.notifications_disabled'
    : 'auth.employee_inactive';
}

async function answerCallback(transport, callbackQuery, text) {
  await transport.callBot('answerCallbackQuery', {
    callback_query_id: callbackQuery.id,
    text,
    show_alert: true,
  });
}

async function replyToLinkedRider(context, bot, employee, action, message) {
  const { adminClient, chatId, locale, transport } = context;
  const refusal = eligibilityRefusal(bot, employee);
  if (refusal) {
    return transport.sendMessage(chatId, telegramT(locale, refusalMessageKey(refusal)));
  }
  if (action.kind === 'menu') {
    return transport.sendMessage(chatId, menuText(employee.name, locale), { keyboard: true, locale });
  }
  if (action.kind === 'date_help' || action.kind === 'invalid_date') {
    return transport.sendMessage(chatId, telegramT(locale, 'rider.orders.date_help'), { keyboard: true, locale });
  }

  const selfServiceReply = await replyForRiderSelfServiceAction({
    ...context,
    sendMessage: transport.sendMessage,
    callBot: transport.callBot,
    onAdminNotificationError: (error, requestId) => logError('Telegram rider request admin notification failed', {
      request_id: requestId,
      error: getErrorMessage(error),
    }),
  }, employee, action, message);
  if (selfServiceReply) {
    return transport.sendMessage(chatId, selfServiceReply.text, {
      replyMarkup: selfServiceReply.replyMarkup,
      keyboard: !selfServiceReply.replyMarkup,
      locale,
    });
  }

  const { reportDate, row } = await readRiderFigures(adminClient, employee.id, action.date);
  const text = reportDate && row
    ? formatOrderReply(action, row, reportDate, locale)
    : telegramT(locale, 'rider.orders.none');
  return transport.sendMessage(chatId, text, { keyboard: true, locale });
}

async function acknowledgeViolationCallback(context, bot, callbackQuery) {
  const { adminClient, chatId, transport, update } = context;
  const rider = await findLinkedRider(adminClient, chatId);
  if (rider.kind !== 'linked') {
    await answerCallback(
      transport, callbackQuery, telegramT(context.locale, 'rider.violations.account_unresolved'),
    );
    return { handled: true };
  }
  const locale = riderLocale(update, rider.employee);
  if (!(await recordTelegramBotActivity(context, rider.employee, 'violation_acknowledgement'))) {
    await answerCallback(transport, callbackQuery, '');
    return { handled: true };
  }
  if (eligibilityRefusal(bot, rider.employee)) {
    await answerCallback(transport, callbackQuery, telegramT(locale, 'rider.violations.account_inactive'));
    return { handled: true };
  }
  return acknowledgeRiderViolation({
    ...context, locale, callBot: transport.callBot,
  }, rider.employee, callbackQuery);
}

async function runViolationCallback(context, bot, callbackQuery) {
  try {
    return await acknowledgeViolationCallback(context, bot, callbackQuery);
  } catch (error) {
    logError('Telegram violation acknowledgement failed', { chat_id: String(context.chatId), error: getErrorMessage(error) });
    await answerCallback(context.transport, callbackQuery, telegramT(context.locale, 'common.error'));
    return { handled: true };
  }
}

function unlinkedText(locale, chatId) {
  return [
    telegramT(locale, 'rider.welcome_title'),
    '',
    telegramT(locale, 'rider.welcome_chat_id_label'),
    `${chatId}`,
    '',
    telegramT(locale, 'rider.welcome_steps_title'),
    telegramT(locale, 'rider.welcome_step_send_id'),
    telegramT(locale, 'rider.welcome_step_after_link'),
  ].join('\n');
}

/** Answers an unlinked or ambiguous chat. Returns null when the chat is linked. */
async function answerUnlinked(context, rider) {
  const { chatId, locale, transport } = context;
  if (rider.kind === 'unlinked') {
    await transport.sendMessage(chatId, unlinkedText(locale, chatId), { replyMarkup: UNLINKED_KEYBOARD });
    return { handled: true };
  }
  if (rider.kind === 'ambiguous') {
    logError('Telegram chat id is linked to multiple employees', { chat_id: String(chatId) });
    await transport.sendMessage(chatId, telegramT(locale, 'auth.link_ambiguous'));
    return { handled: true };
  }
  return null;
}

async function answerRateLimited(context, callbackQuery) {
  const { chatId, locale, transport } = context;
  const throttledText = telegramT(locale, 'common.too_many_requests');
  if (callbackQuery) await answerCallback(transport, callbackQuery, throttledText);
  else await transport.sendMessage(chatId, throttledText);
  return { handled: true };
}

async function converse(context, bot, message, employee) {
  const { chatId, locale, transport } = context;
  const action = parseRiderSelfServiceAction(message) ?? parseRiderAction(message.text ?? message.caption ?? '');
  if (!(await recordTelegramBotActivity(context, employee, action.kind))) return { handled: true };
  try {
    await replyToLinkedRider(context, bot, employee, action, message);
  } catch (error) {
    logError('Telegram rider self-service reply failed', { chat_id: String(chatId), action: action.kind, error: getErrorMessage(error) });
    await transport.sendMessage(chatId, telegramT(locale, 'common.error'));
  }
  return { handled: true };
}

/**
 * Handles one update from a rider's private chat.
 *
 * `transport` is `{ sendMessage(chatId, text, options), callBot(method, payload) }`.
 * `bot` is the resolved rider bot for `authorizeRiderScope`; it defaults to a bare
 * rider-role descriptor because the check only reads the role.
 */
export async function handleRiderUpdate({
  adminClient, settings, update, transport, clock = () => new Date(), bot = RIDER_BOT,
}) {
  const callbackQuery = update.callback_query;
  const message = callbackQuery?.message ?? update.message;
  const chatId = message.chat.id;
  const baseContext = {
    adminClient,
    settings,
    transport,
    chatId,
    update,
    updateId: update.update_id,
    telegramUsername: callbackQuery?.from?.username ?? update.message?.from?.username ?? null,
    locale: riderLocale(update, null),
    today: riyadhToday(clock()),
  };

  const rateLimit = await checkRateLimit(adminClient, {
    subject: String(chatId), action: 'telegram_rider_menu', limit: 20, windowSeconds: 60,
  });
  if (!rateLimit.allowed) return answerRateLimited(baseContext, callbackQuery);
  if (callbackQuery) return runViolationCallback(baseContext, bot, callbackQuery);

  const rider = await findLinkedRider(adminClient, chatId);
  const unlinked = await answerUnlinked(baseContext, rider);
  if (unlinked) return unlinked;

  // The rider is known now, so their recorded preference joins the resolution.
  const context = { ...baseContext, locale: riderLocale(update, rider.employee) };
  return converse(context, bot, message, rider.employee);
}
