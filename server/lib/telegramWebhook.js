import { timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';
import { checkRateLimit } from './rateLimit.js';
import { readTelegramSettings } from './telegramSettings.js';
import { reviewRiderRequest, sendProactiveRiderAlerts } from './telegramRiderSelfService.js';
import { handleRiderUpdate } from './telegram/rider/conversation.js';
import { validateTelegramWebhookUpdate } from './requestValidation.js';
import { handleAdminConsole } from './telegram/operations/adminConsole.js';
import { TELEGRAM_BOT_ROLE_OPERATIONS, TELEGRAM_BOT_ROLE_RIDER } from './telegram/core/botRoles.js';
import {
  buildTelegramBotRegistry,
  deriveWebhookSecret,
  resolveTelegramBotToken,
  resolveBotByWebhookSecret,
} from './telegram/core/botRegistry.js';
import { telegramGroupT, telegramT } from './telegram/core/i18n.js';
import { resolveTelegramLocale } from './telegram/core/locale.js';
import { riderCommands } from './telegram/core/riderMenu.js';
import { redactTokens, redactingLogger } from './telegram/core/redact.js';
import { routeTelegramUpdate, updateChatId, updateSender } from './telegram/router.js';
import { formatOrderReply, menuText, parseRiderAction, readRiderFigures } from './telegram/rider/orders.js';
export { formatOrderReply, menuText, parseRiderAction, readRiderFigures };
import { handleOperationsUpdate } from './telegram/operations.js';
import { handleExecutiveUpdate } from './telegram/executive.js';
import { sendOperationsAlerts } from './telegram/alerts.js';
import { callTelegramBot, sendTelegramMessage, TelegramWebhookError } from './telegram/core/client.js';
import { decodeReviewCallback } from './telegram/requests/catalog.js';
export { callTelegramBot, callTelegramBotEnvelope, TelegramWebhookError, sendTelegramMessage } from './telegram/core/client.js';

const require = createRequire(import.meta.url);
const {
  getAdminClient,
  getErrorMessage,
  logError,
  SUPABASE_SERVICE_ROLE_KEY,
} = require('../../api/_lib.js');

/**
 * The webhook's logger. Redacts bot tokens from the message and the metadata before
 * `logError` JSON-stringifies them — the leak path §34 has to close is not a
 * deliberate `{ token }` but an error message quoting an api.telegram.org URL.
 */
const logTelegramError = redactingLogger(logError);

const WEBHOOK_PATH = '/api/telegram-webhook';

/**
 * The secret registered with setWebhook for one bot.
 *
 * Delegates to the registry's derivation rather than repeating the HMAC. The two
 * must agree exactly — the registry identifies a bot by recomputing what this
 * function registered — and two copies of one formula is how they stop agreeing.
 */
export function telegramWebhookSecret(botToken, serviceRoleKey = SUPABASE_SERVICE_ROLE_KEY) {
  const secret = deriveWebhookSecret(botToken, serviceRoleKey);
  if (!secret) {
    throw new TelegramWebhookError('Telegram webhook secret cannot be generated', 503);
  }
  return secret;
}

export function webhookSecretMatches(receivedSecret, expectedSecret) {
  if (typeof receivedSecret !== 'string' || typeof expectedSecret !== 'string') return false;
  // Compared as UTF-8 bytes: equal string lengths do not imply equal byte
  // lengths, and timingSafeEqual throws RangeError on a byte-length mismatch.
  const received = Buffer.from(receivedSecret, 'utf8');
  const expected = Buffer.from(expectedSecret, 'utf8');
  if (received.length !== expected.length) return false;
  return timingSafeEqual(received, expected);
}

function normalizeHttpsOrigin(value) {
  if (!value) return null;
  const withProtocol = /^https?:\/\//iu.test(value) ? value : `https://${value}`;
  let url;
  try {
    url = new URL(withProtocol);
  } catch {
    return null;
  }
  return url.protocol === 'https:' ? url.origin : null;
}

export function resolveTelegramWebhookOrigin() {
  const productionOrigin = normalizeHttpsOrigin(
    process.env.TELEGRAM_WEBHOOK_ORIGIN || process.env.VERCEL_PROJECT_PRODUCTION_URL,
  );
  if (productionOrigin) return productionOrigin;
  throw new TelegramWebhookError(
    'Set TELEGRAM_WEBHOOK_ORIGIN or expose the Vercel production URL before activating the Telegram menu',
    503,
  );
}

const ADMIN_GROUP_COMMANDS = [
  { command: 'import_fuel', description: 'بدء رفع وتحديث ملف البنزين (اكسل)' },
  { command: 'import_km', description: 'بدء رفع وتحديث ملف الكيلومترات (اكسل)' },
];

export async function configureTelegramRiderMenu(options) {
  const { settings, env = process.env, webhookOrigin, fetchImpl = fetch, serviceRoleKey } = options;
  const botToken = resolveTelegramBotToken(TELEGRAM_BOT_ROLE_RIDER, settings, env);
  if (!botToken) throw new TelegramWebhookError('Telegram bot token is not configured', 503);

  const webhookUrl = `${webhookOrigin}${WEBHOOK_PATH}`;
  await callTelegramBot(botToken, 'setWebhook', {
    url: webhookUrl,
    secret_token: telegramWebhookSecret(botToken, serviceRoleKey),
    allowed_updates: ['message', 'callback_query'],
    max_connections: 20,
  }, fetchImpl);

  // 1. Private chats (riders): rider commands only, registered once per language.
  //
  // Telegram picks the list by the user's APP language, which is a different mechanism
  // from the locale the bot resolves for message text — Telegram will not ask us. So the
  // default registration (no `language_code`) carries Arabic, which is what a rider on
  // any non-English handset gets, and an explicit `en` registration carries English.
  //
  // The command NAMES are identical in both lists; only the descriptions differ. That
  // matters: a rider whose app language and Wasla language disagree still has every
  // command working, they just read the menu in one of the two.
  for (const { locale, languageCode } of [{ locale: 'ar', languageCode: null }, { locale: 'en', languageCode: 'en' }]) {
    await callTelegramBot(botToken, 'setMyCommands', {
      commands: riderCommands(locale),
      scope: { type: 'all_private_chats' },
      ...(languageCode ? { language_code: languageCode } : {}),
    }, fetchImpl);
  }

  // 2. Group chats (Admin Group): show admin commands ONLY (/find, /stats, /pending, /riders, /import_fuel, /import_km)
  //
  // Left in Arabic and left single-language: this is the operations group's surface, it
  // has its own configured language mode, and it is not the rider experience.
  await callTelegramBot(botToken, 'setMyCommands', {
    commands: ADMIN_GROUP_COMMANDS,
    scope: { type: 'all_group_chats' },
  }, fetchImpl);

  return {
    success: true,
    webhook_url: webhookUrl,
    commands: riderCommands('ar').map(({ command }) => command),
    admin_commands: ADMIN_GROUP_COMMANDS.map(({ command }) => command),
  };
}

/**
 * The language to answer in before the sender is known to be a rider: the handset's
 * Telegram app language is all there is. The rider conversation re-resolves it once
 * the employee row has been read.
 */
function handsetLocale(update) {
  return resolveTelegramLocale({ telegramLanguageCode: updateSender(update)?.language_code });
}

/** The first word of a text message as a lower-case command ('/id@bot' -> '/id'). */
function commandOf(message) {
  return message.text?.trim().split(/\s+/u)[0]?.split('@')[0]?.toLowerCase();
}

function inspectReport(botInfo, target) {
  return [
    `🔎 نتيجة فحص واستعلام البوت (${botInfo.title || botInfo.first_name || target}):`,
    `🤖 اسم البوت: ${botInfo.first_name || ''} ${botInfo.last_name || ''}`.trim(),
    `👤 اسم المستخدم: @${botInfo.username || target}`,
    `🆔 معرف البوت (ID): ${botInfo.id}`,
    `📝 الوصف: ${botInfo.description || botInfo.bio || 'لا يوجد وصف عام معلن'}`,
    `⚡ حالة النشاط: ✅ البوت متصل ومسجل في التليجرام`,
  ].join('\n');
}

async function inspectBot({ botToken, chatId, fetchImpl, message }) {
  const parts = message.text.trim().split(/\s+/u);
  const target = parts[1]?.replace(/^@/u, '') || 'BotFather';
  try {
    const res = await callTelegramBot(botToken, 'getChat', { chat_id: `@${target}` }, fetchImpl);
    if (res?.ok && res?.result) {
      await sendTelegramMessage(botToken, chatId, inspectReport(res.result, target), { fetchImpl });
    } else {
      await sendTelegramMessage(botToken, chatId, `⚠️ لم يتم العثور على البوت أو المحادثة @${target}. تأكد من اسم المستخدم.`, { fetchImpl });
    }
  } catch {
    await sendTelegramMessage(botToken, chatId, `⚠️ تعذر استعلام بيانات البوت @${target}.`, { fetchImpl });
  }
}

async function answerServiceDisabled({ botToken, callbackQuery, chatId, fetchImpl, locale }) {
  const disabledText = telegramT(locale, 'common.service_disabled');
  if (callbackQuery) {
    await callTelegramBot(botToken, 'answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: disabledText,
      show_alert: true,
    }, fetchImpl);
  } else {
    await sendTelegramMessage(botToken, chatId, disabledText, { fetchImpl });
  }
}

function reviewerLabel(callbackQuery) {
  return callbackQuery.from?.first_name || callbackQuery.from?.username || 'المشرف';
}

function reviewDecisionNote(decision, callbackQuery) {
  const who = callbackQuery.from?.username || reviewerLabel(callbackQuery);
  return decision === 'approve'
    ? `\n\n✅ تمت الموافقة بواسطة @${who}`
    : `\n\n❌ تم الرفض بواسطة @${who}`;
}

function reviewAnswerText(review, decision) {
  if (review.status === 'forbidden') {
    return '⛔ غير مصرح لك باعتماد أو رفض الطلبات. اربط حساب تيليجرام بحساب وصلة يملك صلاحية المراجعة.';
  }
  if (review.status === 'already_resolved') {
    return `تم اتخاذ القرار في هذا الطلب مسبقاً (${review.currentStatus === 'resolved' ? 'مقبول' : 'مرفوض'}).`;
  }
  if (review.status !== 'approved' && review.status !== 'rejected') return 'الطلب غير موجود.';
  return decision === 'approve' ? '✅ تم التوثيق والموافقة بنجاح' : '❌ تم رفض الطلب';
}

/**
 * Admin Interactive Callbacks (req:approve: / req:reject:).
 *
 * Reaching this means the chat id matched the configured admin group / super-admin
 * chat, but the chat alone is not the authorization boundary: reviewRiderRequest
 * maps whoever pressed the button to an active Wasla user and applies the same
 * effective-permission, per-request-type rule as the dashboard. The RPC enforces the
 * type set against the row's real type rather than trusting the callback payload.
 */
async function handleReviewCallback(options, reviewCallback) {
  const { adminClient, botToken, callbackQuery, chatId, fetchImpl, isAdminGroup, message } = options;
  const { decision, requestId } = reviewCallback;
  const callBot = (method, payload) => callTelegramBot(botToken, method, payload, fetchImpl);
  try {
    const telegramUserId = callbackQuery.from?.id;
    const review = await reviewRiderRequest(adminClient, {
      reviewer: { kind: 'telegram', telegramUserId },
      requestId,
      decision,
      requireOperationsLink: isAdminGroup,
      // The RPC stores this label in resolution_note, so the Telegram
      // account that pressed the button stays traceable without a schema change.
      resolvedByLabel: `${reviewerLabel(callbackQuery)} (Telegram ${telegramUserId})`,
      botToken,
      fetchImpl,
      notice: {
        chatId,
        messageId: message.message_id,
        caption: message.caption,
        text: message.text,
        // Plain text, no parse_mode: the caption/text Telegram hands back has its
        // markup already stripped and quotes rider input, and usernames such as
        // @ahmed_ali broke legacy Markdown — Telegram rejected the edit and the
        // approve/reject buttons stayed on the message.
        decisionNote: reviewDecisionNote(decision, callbackQuery),
      },
      transport: {
        editMessageCaption: (payload) => callBot('editMessageCaption', payload),
        editMessageText: (payload) => callBot('editMessageText', payload),
        editMessageReplyMarkup: (payload) => callBot('editMessageReplyMarkup', payload),
      },
    });
    const decided = review.status === 'approved' || review.status === 'rejected';
    await callBot('answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: reviewAnswerText(review, decision),
      ...(decided ? {} : { show_alert: true }),
    });
    // The rider notification itself (in their own language) is sent by
    // resolveRiderRequest, which every resolver path shares. Sending it again
    // here would double-notify the rider.
    return review.status === 'forbidden' ? { handled: true, denied: true } : { handled: true };
  } catch (error) {
    logError('Telegram request resolution failed', { request_id: requestId, error: getErrorMessage(error) });
    await callBot('answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: 'تعذر تنفيذ القرار حالياً. حاول مرة أخرى.',
      show_alert: true,
    });
    return { handled: true };
  }
}

/** True for an update that carries nothing the bot can act on. */
function hasNothingToHandle(message, callbackQuery) {
  if (!message) return true;
  if (callbackQuery) return false;
  return !(message.text || message.caption || message.photo?.length || message.document);
}

/** Which kind of chat sent the update, judged against the configured admin chats. */
function classifyChat(settings, chatId) {
  const sameChat = (configured) => Boolean(configured) && String(chatId) === String(configured);
  const isAdminGroup = sameChat(settings.admin_group_id);
  const isAdminPersonal = sameChat(settings.admin_personal_chat_id);
  return { isAdminGroup, isAdminPersonal, isAdmin: isAdminGroup || isAdminPersonal };
}

const CHAT_ID_COMMANDS = new Set(['/id', '/chatid', '/myid']);

/**
 * Chat-discovery commands, answered before anything else: /id in any chat, /inspect
 * only in the admin chats (the same restriction as other privileged commands).
 * Returns null when the update is neither.
 */
async function answerDiscoveryCommand({ botToken, chatId, fetchImpl, isAdmin, message }) {
  const textCommand = commandOf(message);
  if (CHAT_ID_COMMANDS.has(textCommand)) {
    await sendTelegramMessage(botToken, chatId, `🆔 معرف هذه المجموعة/المحادثة (Chat ID):\n${chatId}`, { fetchImpl });
    return { handled: true };
  }
  if (isAdmin && textCommand === '/inspect') {
    await inspectBot({ botToken, chatId, fetchImpl, message });
    return { handled: true };
  }
  return null;
}

/**
 * The dispatcher: classifies the chat and hands the update to the one module that
 * owns that kind of conversation.
 *
 *   discovery commands (/id, /inspect) -> answered here
 *   admin chat + review button         -> reviewRiderRequest
 *   admin chat                         -> handleAdminConsole
 *   private rider chat                 -> handleRiderUpdate
 */
export async function processTelegramUpdate(options) {
  const { adminClient, settings, update, fetchImpl = fetch } = options;
  const callbackQuery = update.callback_query;
  const message = callbackQuery?.message ?? update.message;
  if (hasNothingToHandle(message, callbackQuery)) return { ignored: true };

  const chatId = message.chat.id;
  const { isAdminGroup, isAdminPersonal, isAdmin } = classifyChat(settings, chatId);
  // The resolved rider bot's own token when the router supplied one; the canonical
  // resolver otherwise for direct callers of this compatibility path.
  const botToken = options.botToken
    ?? resolveTelegramBotToken(TELEGRAM_BOT_ROLE_RIDER, settings);

  const discovery = await answerDiscoveryCommand({ botToken, chatId, fetchImpl, isAdmin, message });
  if (discovery) return discovery;

  if (!isAdmin && message.chat.type !== 'private') return { ignored: true };
  if (!settings.enabled) {
    // Everything before the employee row is read can only go on the sender's Telegram
    // app language; the rider conversation re-resolves it once the rider is known.
    await answerServiceDisabled({ botToken, callbackQuery, chatId, fetchImpl, locale: handsetLocale(update) });
    return { handled: true };
  }
  if (!isAdmin) return handleRiderUpdate({ adminClient, settings, update, transport: riderTransport(botToken, fetchImpl) });

  const reviewCallback = decodeReviewCallback(callbackQuery?.data);
  if (reviewCallback) {
    return handleReviewCallback({
      adminClient, botToken, callbackQuery, chatId, fetchImpl, isAdminGroup, message,
    }, reviewCallback);
  }
  return handleAdminConsole({
    adminClient, botToken, chatId, fetchImpl, locale: handsetLocale(update), isAdminGroup, isAdminPersonal, message,
  });
}

/** The two Telegram calls the rider conversation is allowed to make. */
function riderTransport(botToken, fetchImpl) {
  return {
    sendMessage: (targetChatId, text, sendOptions = {}) => sendTelegramMessage(
      botToken, targetChatId, text, { ...sendOptions, fetchImpl },
    ),
    callBot: (method, payload) => callTelegramBot(botToken, method, payload, fetchImpl),
  };
}

/**
 * Sends the router's canned reply for a role that has no feature handler yet.
 *
 * Operations replies in the group's configured language(s); the executive bot in the
 * sender's. Failures are swallowed: the update has already been accepted, and a 500
 * here would make Telegram retry an update whose only remaining work is a courtesy
 * message — which turns one undeliverable reply into a retry loop.
 */
export async function replyToUnimplementedRole({
  adminClient,
  botToken,
  update,
  outcome,
  sendMessage = sendTelegramMessage,
}) {
  const chatId = updateChatId(update);
  if (!chatId) return;
  const senderId = updateSender(update)?.id ?? 'unknown';
  const rateLimit = await checkRateLimit(adminClient, {
    subject: `${outcome.role}:${chatId}:${senderId}`,
    action: 'telegram_unimplemented_role',
    limit: 5,
    windowSeconds: 60,
  });
  if (!rateLimit.allowed) return;
  const text = outcome.role === TELEGRAM_BOT_ROLE_OPERATIONS
    ? telegramGroupT(outcome.groupMode, outcome.messageKey)
    : telegramT(outcome.locale, outcome.messageKey);
  await sendMessage(botToken, chatId, text).catch(() => {});
}

/**
 * The webhook. One path, three possible bots, identity from the presented secret.
 *
 * The order here is the security model:
 *
 *   1. build the registry of configured bots (server-side config only);
 *   2. match the `X-Telegram-Bot-Api-Secret-Token` header against it;
 *   3. everything after that operates under the role the match produced.
 *
 * Step 2 is the only place a role is decided, and it consumes a header holding a
 * value derived from a bot token under the service role key — so it cannot be
 * chosen by whoever posts to this endpoint. Nothing downstream re-derives the role,
 * and the request body is never consulted for it.
 *
 * Backward compatibility is a property of the derivation rather than a special case:
 * the rider bot's registered secret is unchanged, so it matches the rider entry and
 * lands in the same `processTelegramUpdate` as before, with the same token.
 */
export async function telegramWebhookHandler(req, res) {
  try {
    const adminClient = getAdminClient();
    const settings = await readTelegramSettings(adminClient);
    const registry = buildTelegramBotRegistry({
      settings,
      serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY,
    });
    if (registry.length === 0) {
      throw new TelegramWebhookError('Telegram bot token is not configured', 503);
    }

    const bot = resolveBotByWebhookSecret(registry, req.headers?.['x-telegram-bot-api-secret-token']);
    if (!bot) {
      // Deliberately the same message for an unknown secret as for a wrong one.
      // Distinguishing them would tell a prober which roles are configured.
      return res.status(401).json({ error: 'Invalid Telegram webhook secret' });
    }

    const validation = validateTelegramWebhookUpdate(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });

    const outcome = await routeTelegramUpdate({
      bot,
      adminClient,
      settings,
      update: validation.value,
      handlers: {
        // The existing rider pipeline, reached with the resolved bot's own token so
        // an env-configured rider token is used for replies instead of the column.
        rider: ({ adminClient: client, settings: config, update }) => processTelegramUpdate({
          adminClient: client, settings: config, update, botToken: bot.token,
        }),
        operations: (options) => handleOperationsUpdate(options),
        executive: (options) => handleExecutiveUpdate(options),
      },
    });

    if (outcome?.unimplemented) {
      await replyToUnimplementedRole({
        adminClient,
        botToken: bot.token,
        update: validation.value,
        outcome,
      });
    }

    return res.json({ ok: true });
  } catch (error) {
    const status = error instanceof TelegramWebhookError ? error.status : 500;
    // Redacted: an error thrown by fetch or by Telegram can quote the request URL,
    // and that URL contains the bot token.
    logTelegramError('Telegram webhook failed', { status, error: getErrorMessage(error) });
    return res.status(status).json({
      error: status === 500 ? 'Internal server error' : redactTokens(error.message),
    });
  }
}

export async function telegramRiderAlertsHandler(req, res) {
  try {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) throw new TelegramWebhookError('CRON_SECRET is not configured', 503);
    const received = req.headers?.authorization;
    const expected = `Bearer ${cronSecret}`;
    if (!webhookSecretMatches(received, expected)) {
      return res.status(401).json({ error: 'Invalid cron authorization' });
    }

    const adminClient = getAdminClient();
    const settings = await readTelegramSettings(adminClient);
    const botToken = resolveTelegramBotToken(TELEGRAM_BOT_ROLE_RIDER, settings);
    if (!settings?.enabled || !botToken) {
      return res.json({ ok: true, skipped: 'telegram_disabled' });
    }
    const deliverySummary = await sendProactiveRiderAlerts({
      adminClient,
      settings,
      sendMessage: (chatId, text, options = {}) => sendTelegramMessage(
        botToken, chatId, text, { ...options },
      ),
    });
    return res.json({ ok: true, ...deliverySummary });
  } catch (error) {
    const status = error instanceof TelegramWebhookError ? error.status : 500;
    // The detail (which may quote Telegram or PostgREST) stays in the redacted log.
    logTelegramError('Telegram rider alerts failed', { status, error: getErrorMessage(error) });
    return res.status(status).json({ error: status >= 500 ? 'Internal server error' : error.message });
  }
}

export async function telegramOperationsAlertsHandler(req, res) {
  try {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) throw new TelegramWebhookError('CRON_SECRET is not configured', 503);
    if (!webhookSecretMatches(req.headers?.authorization, `Bearer ${cronSecret}`)) {
      return res.status(401).json({ error: 'Invalid cron authorization' });
    }
    const adminClient = getAdminClient();
    const settings = await readTelegramSettings(adminClient);
    const botToken = resolveTelegramBotToken(TELEGRAM_BOT_ROLE_OPERATIONS, settings);
    const summary = await sendOperationsAlerts({ adminClient, settings, botToken });
    return res.json({ ok: true, ...summary });
  } catch (error) {
    const status = error instanceof TelegramWebhookError ? error.status : 500;
    logTelegramError('Telegram operations alerts failed', { status, error: getErrorMessage(error) });
    return res.status(status).json({ error: status >= 500 ? 'Internal server error' : error.message });
  }
}
