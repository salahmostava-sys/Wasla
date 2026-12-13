/**
 * Telegram outbound delivery ledger: every message that must reach a rider at
 * most once is claimed in telegram_notification_logs before it is sent, then
 * settled. See deliverOnce for the claim -> send -> settle contract.
 */

import { createRequire } from 'node:module';
import {
  ambiguousTelegramServerError,
  fetchTelegram,
  isAmbiguousTelegramError,
  readTelegramResponse,
} from '../core/client.js';
import { TelegramRequestError } from './requestError.js';

const require = createRequire(import.meta.url);
const { logError } = require('../../../../api/_lib.js');

const AMBIGUOUS_DELIVERY_ERROR = 'delivery_state_unknown';


// States the day explicitly instead of saying "today". Sending is on demand and
// order entry is manual, so the message may go out the same evening or a day
// later — "اليوم" would only sometimes be true, a dated line always is.
export const DEFAULT_RIDER_TEMPLATE = `📦 *تحديث الطلبات — يوم {DATE}*
تم تسجيل *{DAILY_ORDERS} طلب* في حسابك.
📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*
🎯 التارجت: *{TARGET} طلب*
⏳ المتبقي للوصول للتارجت: *{REMAINING} طلب*`;

async function readEmployeeTelegramTarget(adminClient, employeeId) {
  const { data: employee, error } = await adminClient
    .from('employees')
    .select('id, name, telegram_chat_id, telegram_notifications_enabled')
    .eq('id', employeeId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!employee?.telegram_chat_id) {
    throw new TelegramRequestError('Employee is not linked to a Telegram chat', 400);
  }
  return employee;
}

// Legacy Markdown treats these as formatting, so a rider whose name contains one
// would break the whole message — Telegram rejects it outright rather than
// dropping the formatting.
//
// Removed, not backslash-escaped: `\` escaping is documented for MarkdownV2, not
// for the legacy Markdown mode this code sends. If legacy mode ignores it, the
// rider reads "عبد\_الله". Dropping the character is correct under both modes, and
// these characters do not belong in a name anyway.
export const stripTelegramMarkdown = (value) => String(value).replace(/[_*`[\]]/gu, '');

function formatRiderTelegramMessage(template, employee, request) {
  const remaining = Math.max(request.target - request.month_total, 0);
  return template
    .replaceAll('{EMPLOYEE_NAME}', stripTelegramMarkdown(employee.name))
    .replaceAll('{DATE}', request.notification_date)
    .replaceAll('{DAILY_ORDERS}', request.daily_orders.toLocaleString('en-US'))
    .replaceAll('{MONTH_TOTAL}', request.month_total.toLocaleString('en-US'))
    .replaceAll('{TARGET}', request.target.toLocaleString('en-US'))
    .replaceAll('{REMAINING}', remaining.toLocaleString('en-US'));
}

async function buildTelegramDelivery(adminClient, settings, request) {
  if (request.action === 'settings_test') {
    return {
      chatId: request.chat_id, text: request.text, employeeId: null,
      messageType: 'settings_test', notificationDate: null,
    };
  }

  const employee = await readEmployeeTelegramTarget(adminClient, request.employee_id);
  if (request.action === 'employee_test') {
    const text = `🔔 *اختبار الربط مع منصة وصلة*\nمرحباً *${stripTelegramMarkdown(employee.name)}*، تم ربط حسابك في التليجرام بنجاح وسوف تصلك الإشعارات والتقارير اليومية عبر هذا الحساب.`;
    return {
      chatId: employee.telegram_chat_id, text, employeeId: employee.id,
      messageType: 'employee_test', notificationDate: null,
    };
  }
  if (employee.telegram_notifications_enabled === false) {
    throw new TelegramRequestError('Telegram notifications are disabled for this employee', 409);
  }
  const template = settings.rider_message_template ?? DEFAULT_RIDER_TEMPLATE;
  const text = formatRiderTelegramMessage(template, employee, request);
  return {
    chatId: employee.telegram_chat_id, text, employeeId: employee.id,
    messageType: 'daily_orders', notificationDate: request.notification_date,
    force: request.force === true,
  };
}

async function callSendMessage(botToken, delivery, parseMode) {
  const response = await fetchTelegram(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: delivery.chatId,
      text: delivery.text,
      ...(parseMode ? { parse_mode: parseMode } : {}),
      // Only the violations notice sets this, to attach its "تم الاطلاع" buttons.
      ...(delivery.replyMarkup ? { reply_markup: delivery.replyMarkup } : {}),
    }),
  });

  const payload = await readTelegramResponse(response);
  // A 5xx reply is not a confirmed rejection: the message may have been delivered,
  // so it is neither retried here (plain fallback) nor settled as failed by callers.
  const ambiguous = ambiguousTelegramServerError(response, payload);
  if (ambiguous) throw ambiguous;
  return {
    ok: response.ok && payload.ok === true,
    description: payload.description,
    messageId: payload.result?.message_id,
  };
}

// Telegram's wording for a message whose formatting markers do not pair up.
const MARKDOWN_PARSE_FAILURE = /can't parse entities/iu;

/**
 * Sends the message, falling back to unformatted text if Telegram rejects the
 * formatting.
 *
 * The message template is editable from the settings page, so a single unbalanced
 * `*` makes Telegram refuse every send with "can't parse entities" — the rider
 * gets nothing at all. Delivering the figures without bold text is far better than
 * delivering nothing, so the send is retried plain and reported as unformatted so
 * the template still gets fixed.
 */
export async function postTelegramMessage(botToken, delivery) {
  const formatted = await callSendMessage(botToken, delivery, 'Markdown');
  if (formatted.ok) return { messageId: formatted.messageId, unformatted: false };

  if (!MARKDOWN_PARSE_FAILURE.test(formatted.description ?? '')) {
    throw new TelegramRequestError(formatted.description || 'Telegram rejected the message', 502);
  }

  logError('Telegram rejected the message formatting — retrying unformatted', {
    chat_id: String(delivery.chatId),
    error: formatted.description,
  });

  const plain = await callSendMessage(botToken, delivery, null);
  if (!plain.ok) {
    throw new TelegramRequestError(plain.description || 'Telegram rejected the message', 502);
  }
  return { messageId: plain.messageId, unformatted: true };
}

const UNIQUE_VIOLATION = '23505';

function telegramLogRow(delivery, status, errorMessage = null) {
  return {
    employee_id: delivery.employeeId,
    // chat_id is BIGINT. It used to be stringified here and coerced by PostgREST.
    chat_id: Number(delivery.chatId),
    message_type: delivery.messageType,
    message_text: delivery.text,
    notification_date: delivery.notificationDate,
    channel: 'telegram',
    status,
    error_message: errorMessage,
  };
}

export async function logTelegramDelivery(adminClient, delivery, status, errorMessage = null) {
  const { error } = await adminClient
    .from('telegram_notification_logs')
    .insert(telegramLogRow(delivery, status, errorMessage));
  if (error) throw new Error(error.message);
}

/**
 * Reserves today's daily slot for this rider before anything is sent.
 *
 * Claiming first is what makes a double-fired job safe: two concurrent runs both
 * race to insert the same 'pending' row and the partial unique index lets exactly
 * one through. Logging after sending would let both deliver before either wrote.
 *
 * Returns the claimed row id, or null when the day is already taken.
 */
/**
 * Retires the day's existing send so a corrected one can take its place.
 *
 * 'superseded' sits outside the unique index, so the row stays in the delivery
 * history while the slot frees up. Only ever reached from an explicit admin
 * resend — the scheduled run never sets force.
 */
async function supersedeDailySend(adminClient, delivery) {
  const { error } = await adminClient
    .from('telegram_notification_logs')
    .update({ status: 'superseded' })
    .eq('employee_id', delivery.employeeId)
    .eq('notification_date', delivery.notificationDate)
    .eq('message_type', delivery.messageType)
    .in('status', ['pending', 'sent']);
  if (error) throw new Error(error.message);
}

export async function claimDailySend(adminClient, delivery) {
  if (delivery.force) await supersedeDailySend(adminClient, delivery);

  const { data, error } = await adminClient
    .from('telegram_notification_logs')
    .insert(telegramLogRow(delivery, 'pending'))
    .select('id')
    .single();
  if (error) {
    if (error.code === UNIQUE_VIOLATION) return null;
    throw new Error(error.message);
  }
  return data.id;
}

// A pending send may have reached Telegram before the worker crashed or lost
// its response. Time cannot distinguish that from a pre-dispatch crash, so no
// pending claim is automatically reclaimed. An explicit admin force-send is
// the existing reviewed recovery path and preserves the audit history.

async function settleDailySend(adminClient, claimId, status, errorMessage = null) {
  const { error } = await adminClient
    .from('telegram_notification_logs')
    .update({ status, error_message: errorMessage })
    .eq('id', claimId);
  if (error) throw new Error(error.message);
}

export async function sendClaimedDelivery(adminClient, botToken, delivery, claimId) {
  try {
    const { messageId, unformatted } = await postTelegramMessage(botToken, delivery);
    await settleDailySend(adminClient, claimId, 'sent');
    return { success: true, messageId, unformatted };
  } catch (error) {
    if (isAmbiguousTelegramError(error)) {
      // The request may have reached Telegram. Keep `pending` inside the unique
      // index and tag it for operator review; stale recovery must never resend it.
      await settleDailySend(adminClient, claimId, 'pending', AMBIGUOUS_DELIVERY_ERROR);
      throw error;
    }
    // Confirmed or unexpected pre-send failure: release the pending claim so a
    // retry isn't stuck behind an orphaned pending row.
    const failureMessage = error instanceof TelegramRequestError
      ? error.message
      : (error instanceof Error ? error.message : 'Unexpected delivery failure');
    await settleDailySend(adminClient, claimId, 'failed', failureMessage);
    throw error;
  }
}

export async function sendTelegramDelivery(adminClient, settings, request) {
  if (!settings?.bot_token) {
    throw new TelegramRequestError('Telegram bot token is not configured', 503);
  }
  if (request.action === 'rider_daily' && !settings.enabled) {
    throw new TelegramRequestError('Telegram notifications are disabled', 409);
  }

  const delivery = await buildTelegramDelivery(adminClient, settings, request);

  if (delivery.messageType === 'daily_orders') {
    const claimId = await claimDailySend(adminClient, delivery);
    if (claimId === null) {
      return { success: true, alreadySent: true };
    }
    return sendClaimedDelivery(adminClient, settings.bot_token, delivery, claimId);
  }

  // Test sends are intentionally not deduplicated.
  try {
    const { messageId, unformatted } = await postTelegramMessage(settings.bot_token, delivery);
    await logTelegramDelivery(adminClient, delivery, 'sent');
    return { success: true, messageId, unformatted };
  } catch (error) {
    if (!(error instanceof TelegramRequestError)) throw error;
    await logTelegramDelivery(adminClient, delivery, 'failed', error.message);
    throw error;
  }
}

const DELIVERY_ERROR_LIMIT = 500;

/**
 * Sends one message at most once per ledger key: claim -> send -> settle.
 *
 * `claimKey` is the delivery descriptor the ledger row is built from
 * ({ employeeId, chatId, messageType, text, notificationDate }); the unique
 * index on (employee_id, notification_date, message_type) over the
 * 'pending'/'sent' statuses is what makes a second claim for the same day lose.
 *
 * outcome:
 * - 'sent'      Telegram confirmed; the claim is settled as 'sent'.
 * - 'failed'    Telegram definitely rejected it; the claim is settled 'failed',
 *               which leaves the unique index, so a later run may claim again.
 * - 'ambiguous' timeout / 5xx / network: Telegram may have delivered. The claim
 *               stays 'pending' tagged `delivery_state_unknown` — the same
 *               encoding sendClaimedDelivery uses — so a re-run never resends.
 * - 'skipped'   the slot was already claimed; `send` was not called.
 *
 * A claim or settle database failure is thrown: if it happens after the send
 * the row stays 'pending', which blocks a resend rather than risking one.
 */
export async function deliverOnce(adminClient, { claimKey, send }) {
  const claimId = await claimDailySend(adminClient, claimKey);
  if (claimId === null) return { outcome: 'skipped' };
  let response;
  try {
    response = await send();
  } catch (error) {
    if (isAmbiguousTelegramError(error)) {
      await settleDailySend(adminClient, claimId, 'pending', AMBIGUOUS_DELIVERY_ERROR);
      return { outcome: 'ambiguous', error };
    }
    const reason = error instanceof Error ? error.message.slice(0, DELIVERY_ERROR_LIMIT) : 'Unknown error';
    await settleDailySend(adminClient, claimId, 'failed', reason);
    return { outcome: 'failed', error };
  }
  await settleDailySend(adminClient, claimId, 'sent');
  return { outcome: 'sent', response };
}
