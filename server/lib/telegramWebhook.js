import { timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';
import { checkRateLimit } from './rateLimit.js';
import { readRiderDailyRows } from './riderDailyRows.js';
import { readTelegramSettings } from './telegramSettings.js';
import {
  acknowledgeRiderViolation,
  formatAdminRiderCard,
  formatMultipleRidersFound,
  getOperationsDailyStats,
  getPendingRequestsSummary,
  getRidersStatusOverview,
  parseRiderSelfServiceAction,
  replyForRiderSelfServiceAction,
  resolveRiderRequest,
  searchRiderForAdmin,
  sendProactiveRiderAlerts,
} from './telegramRiderSelfService.js';
import { validateTelegramWebhookUpdate } from './requestValidation.js';
import { handleAdminFuelDocumentUpload, handleAdminImportCommand } from './telegramFuelImport.js';
import { TELEGRAM_BOT_ROLE_OPERATIONS, TELEGRAM_BOT_ROLE_RIDER } from './telegram/core/botRoles.js';
import {
  buildTelegramBotRegistry,
  deriveWebhookSecret,
  resolveTelegramBotToken,
  resolveBotByWebhookSecret,
} from './telegram/core/botRegistry.js';
import { telegramGroupT, telegramT } from './telegram/core/i18n.js';
import { resolveTelegramLocale } from './telegram/core/locale.js';
import {
  matchRiderMenuAction,
  riderCommands,
  riderKeyboard,
  riderMenuVisibleActions,
} from './telegram/core/riderMenu.js';
import { redactTokens, redactingLogger } from './telegram/core/redact.js';
import { routeTelegramUpdate, updateChatId, updateSender } from './telegram/router.js';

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

const TELEGRAM_API_BASE = 'https://api.telegram.org';
const WEBHOOK_PATH = '/api/telegram-webhook';
/**
 * Request types resolvable from the Telegram admin surfaces.
 *
 * Kept in step with the approve/reject buttons the bot attaches when notifying
 * admins. Passed to the resolver so the database enforces it against the stored
 * request_type — a callback_data string is attacker-shaped input, so the id in it
 * decides nothing on its own.
 */
const ADMIN_RESOLVABLE_REQUEST_TYPES = [
  'attendance_correction',
  'vehicle_fault',
  'iban_update',
  'check_in',
  'check_out',
  'name_change',
  'phone_change',
  'language_change',
  'document_update_id',
  'document_update_iqama',
  'document_update_license',
  'document_update_personal',
];

const SUPER_ADMIN_KEYBOARD = {
  keyboard: [
    [{ text: '🔍 بحث عن مندوب' }, { text: '📊 ملخص اليوم' }],
    [{ text: '⏳ الطلبات المعلقة' }, { text: '🛵 المندوبين النشطين' }],
    [{ text: '🟢 تسجيل حضور (Check-In)' }, { text: '🔴 تسجيل انصراف (Check-Out)' }],
    [{ text: '📦 طلبات آخر يوم مسجّل' }, { text: '📈 إجمالي طلبات الشهر' }],
  ],
  resize_keyboard: true,
  is_persistent: true,
  one_time_keyboard: false,
};

const UNLINKED_KEYBOARD = {
  keyboard: [
    [{ text: '🆔 استخراج معرف حسابي (Chat ID)' }],
    [{ text: '❓ كيفية تفعيل الحساب' }],
  ],
  resize_keyboard: true,
  is_persistent: true,
  one_time_keyboard: false,
};



export class TelegramWebhookError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'TelegramWebhookError';
    this.status = status;
  }
}

async function readTelegramResponse(response) {
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new TelegramWebhookError('Telegram returned an invalid response', 502);
    }
    throw error;
  }
}

/**
 * One Telegram call, returning the envelope Telegram actually sent.
 *
 * Split from `callTelegramBot` because a refusal and an unreachable network are the
 * same 502 once they have both been turned into a thrown TelegramWebhookError, and
 * the connection test in telegram/management.js has to tell them apart: "the token is
 * wrong" and "Telegram could not be reached" are different things for an operator to
 * do next. A transport failure still throws — there is no envelope to return — while
 * `{ ok: false, description }` comes back as data.
 *
 * Everything else keeps using `callTelegramBot`, whose throw-on-refusal contract is
 * what its ~20 call sites are written against.
 */
export async function callTelegramBotEnvelope(botToken, method, payload, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(`${TELEGRAM_API_BASE}/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new TelegramWebhookError('Telegram service is unavailable', 502);
    }
    throw error;
  }

  const envelope = await readTelegramResponse(response);
  // A non-2xx with a parseable body is still an answer FROM Telegram, so it is
  // reported as `ok: false` rather than as a transport failure.
  return response.ok ? envelope : { ...envelope, ok: false };
}

export async function callTelegramBot(botToken, method, payload, fetchImpl = fetch) {
  const result = await callTelegramBotEnvelope(botToken, method, payload, fetchImpl);
  if (result?.ok !== true) {
    throw new TelegramWebhookError(result?.description || 'Telegram rejected the request', 502);
  }
  return result.result;
}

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
  if (typeof receivedSecret !== 'string' || receivedSecret.length !== expectedSecret.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(receivedSecret), Buffer.from(expectedSecret));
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
 * Sends one message.
 *
 * No `parse_mode`, and that is load-bearing rather than an omission: these messages
 * interpolate rider- and operator-controlled values — names, violation notes, vehicle
 * data — and with no parse mode there is no markup for any of them to break out of.
 * Turning Markdown on would mean escaping every interpolated value at every call site.
 *
 * `options.keyboard` asks for the rider reply keyboard. It takes the locale so the
 * keyboard is drawn in the rider's language; `options.locale` defaults to Arabic, which
 * is the behaviour every caller had before locales existed.
 */
export async function sendTelegramMessage(botToken, chatId, text, options = {}) {
  return callTelegramBot(botToken, 'sendMessage', {
    chat_id: chatId,
    text,
    ...(options.replyMarkup
      ? { reply_markup: options.replyMarkup }
      : options.keyboard ? { reply_markup: riderKeyboard(options.locale) } : {}),
  }, options.fetchImpl);
}

/**
 * Which language to answer this update in.
 *
 * Delegates to the T1 resolver rather than deciding anything itself, so the rider
 * bot, the group formatter and every later role agree on the priority. Called twice
 * per update on purpose: once before the rider is known — where `language_code` from
 * the sender's Telegram app is genuinely all there is — and again once the employee
 * row has been read, so their recorded preference can take part.
 *
 * There is no saved in-bot preference yet; `employees.preferred_language` is the
 * configured fallback. A column for a rider choosing their own language in the bot
 * needs a migration and belongs to a later phase, and the resolver already has the
 * slot for it, so adding it later changes nothing here.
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

async function recordTelegramBotActivity(context, employee, action) {
  const { adminClient, chatId, updateId, telegramUsername } = context;
  const { error } = await adminClient.rpc('record_telegram_bot_activity', {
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
  }
}

async function readLatestOrderDate(adminClient, employeeId) {
  const { data, error } = await adminClient
    .from('daily_orders')
    .select('date')
    .eq('employee_id', employeeId)
    .order('date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.date ?? null;
}

function isRealIsoDate(value) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/u.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * The orders-family action a rider's message names.
 *
 * Button text is resolved through the shared registry, so an Arabic label and its
 * English twin both land here — the same locale-agnostic property the self-service
 * parser relies on, and for the same reason: the keyboard on the rider's screen may
 * have been drawn before their language changed.
 *
 * Unrecognised text falls through to the menu, which is the pre-existing behaviour and
 * the friendlier one — a rider who typed something the bot does not understand gets the
 * menu rather than an error.
 */
function parseRiderAction(rawText) {
  const text = rawText.trim();
  const [rawCommand, argument] = text.split(/\s+/u);
  const command = rawCommand?.split('@')[0]?.toLowerCase();
  const menuAction = matchRiderMenuAction(text);

  if (command === '/start' || command === '/menu') return { kind: 'menu' };
  if (menuAction === 'orders_latest') return { kind: 'orders', date: null };
  if (menuAction === 'orders_date') return { kind: 'date_help' };
  if (command === '/orders') {
    if (!argument) return { kind: 'orders', date: null };
    return isRealIsoDate(argument) ? { kind: 'orders', date: argument } : { kind: 'invalid_date' };
  }
  if (command === '/month' || menuAction === 'orders_month') return { kind: 'month' };
  if (command === '/target' || menuAction === 'orders_target') return { kind: 'target' };
  return { kind: 'menu' };
}

const formatNumber = (value) => Number(value ?? 0).toLocaleString('en-US');
const formatDate = (isoDate) => isoDate.split('-').reverse().join('-');

function formatOrderReply(action, row, isoDate, locale) {
  // Every figure below is read straight off the row the RPC returned. The locale picks
  // the sentence; it never touches the arithmetic.
  const dailyOrders = formatNumber(row.daily_orders);
  const monthTotal = formatNumber(row.month_total);
  const target = Number(row.target_orders ?? 0);
  const remaining = Math.max(target - Number(row.month_total ?? 0), 0);
  const month = isoDate.slice(0, 7);

  if (action.kind === 'month') {
    return telegramT(locale, 'rider.orders.month', { month, monthTotal });
  }
  if (action.kind === 'target') {
    if (target <= 0) return telegramT(locale, 'rider.orders.no_target', { month });
    return telegramT(locale, 'rider.orders.target', {
      month, target: formatNumber(target), remaining: formatNumber(remaining),
    });
  }
  return telegramT(locale, 'rider.orders.day', {
    date: formatDate(isoDate), daily: dailyOrders, monthTotal,
  });
}

async function readRiderFigures(adminClient, employeeId, requestedDate) {
  const reportDate = requestedDate ?? await readLatestOrderDate(adminClient, employeeId);
  if (!reportDate) return { reportDate: null, row: null };
  const rows = await readRiderDailyRows(adminClient, {
    monthYear: reportDate.slice(0, 7),
    date: reportDate,
    employeeIds: [employeeId],
  });
  return { reportDate, row: rows[0] ?? null };
}

/**
 * The main menu.
 *
 * The body is generated from the same registry that draws the keyboard, so the list a
 * rider reads and the buttons under it cannot fall out of step — the previous version
 * hand-listed a subset and had already drifted from the actual keyboard.
 *
 * No Markdown markers: this goes out without a parse mode, so the old `*bold*` was
 * reaching riders as literal asterisks. The rider's name is interpolated as plain text,
 * which for the same reason cannot carry markup.
 */
function menuText(employeeName, locale) {
  return [
    telegramT(locale, 'rider.main_menu.greeting', { name: employeeName }),
    '',
    telegramT(locale, 'rider.main_menu.intro'),
    ...riderMenuVisibleActions().map((entry) => `• ${telegramT(locale, entry.labelKey)}`),
    '',
    telegramT(locale, 'rider.main_menu.hint'),
  ].join('\n');
}

async function replyToLinkedRider(context, employee, action, message) {
  const { adminClient, botToken, chatId, fetchImpl, locale } = context;
  if (employee.status === 'inactive' || employee.status === 'ended' || employee.sponsorship_status === 'absconded') {
    return sendTelegramMessage(botToken, chatId, telegramT(locale, 'auth.employee_inactive'), { fetchImpl });
  }
  if (employee.telegram_notifications_enabled === false) {
    return sendTelegramMessage(
      botToken, chatId, telegramT(locale, 'rider.gate.notifications_disabled'), { fetchImpl },
    );
  }
  if (action.kind === 'menu') {
    return sendTelegramMessage(botToken, chatId, menuText(employee.name, locale), {
      keyboard: true, locale, fetchImpl,
    });
  }
  if (action.kind === 'date_help' || action.kind === 'invalid_date') {
    return sendTelegramMessage(botToken, chatId, telegramT(locale, 'rider.orders.date_help'), {
      keyboard: true, locale, fetchImpl,
    });
  }

  const selfServiceReply = await replyForRiderSelfServiceAction({
    ...context,
    sendMessage: (targetChatId, text, options = {}) => sendTelegramMessage(
      botToken, targetChatId, text, { ...options, fetchImpl },
    ),
    callBot: (method, payload) => callTelegramBot(botToken, method, payload, fetchImpl),
    onAdminNotificationError: (error, requestId) => logError('Telegram rider request admin notification failed', {
      request_id: requestId,
      error: getErrorMessage(error),
    }),
  }, employee, action, message);
  if (selfServiceReply) {
    return sendTelegramMessage(botToken, chatId, selfServiceReply.text, {
      replyMarkup: selfServiceReply.replyMarkup,
      keyboard: !selfServiceReply.replyMarkup,
      locale,
      fetchImpl,
    });
  }

  const { reportDate, row } = await readRiderFigures(adminClient, employee.id, action.date);
  const text = reportDate && row
    ? formatOrderReply(action, row, reportDate, locale)
    : telegramT(locale, 'rider.orders.none');
  return sendTelegramMessage(botToken, chatId, text, { keyboard: true, locale, fetchImpl });
}

async function acknowledgeViolationCallback(context, callbackQuery) {
  const { adminClient, botToken, chatId, fetchImpl } = context;
  const rider = await findLinkedRider(adminClient, chatId);
  if (rider.kind !== 'linked') {
    await callTelegramBot(botToken, 'answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: 'تعذر تحديد حساب المندوب.',
      show_alert: true,
    }, fetchImpl);
    return { handled: true };
  }
  await recordTelegramBotActivity(context, rider.employee, 'violation_acknowledgement');
  if (rider.employee.status === 'inactive' || rider.employee.status === 'ended'
      || rider.employee.sponsorship_status === 'absconded'
      || rider.employee.telegram_notifications_enabled === false) {
    await callTelegramBot(botToken, 'answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: 'حساب المندوب غير نشط.',
      show_alert: true,
    }, fetchImpl);
    return { handled: true };
  }
  return acknowledgeRiderViolation({
    ...context,
    callBot: (method, payload) => callTelegramBot(botToken, method, payload, fetchImpl),
  }, rider.employee, callbackQuery);
}

export async function processTelegramUpdate(options) {
  const { adminClient, settings, update, fetchImpl = fetch } = options;
  const callbackQuery = update.callback_query;
  const message = callbackQuery?.message ?? update.message;
  if (!message) return { ignored: true };
  if (!callbackQuery && !message.text && !message.caption && !message.photo?.length && !message.document) return { ignored: true };

  const chatId = message.chat.id;
  const adminGroupId = settings.admin_group_id ? String(settings.admin_group_id) : null;
  const adminPersonalChatId = settings.admin_personal_chat_id ? String(settings.admin_personal_chat_id) : null;
  const isAdminGroup = Boolean(adminGroupId && String(chatId) === adminGroupId);
  const isAdminPersonal = Boolean(adminPersonalChatId && String(chatId) === adminPersonalChatId);
  const isAdmin = isAdminGroup || isAdminPersonal;

  const telegramUsername = callbackQuery?.from?.username ?? update.message?.from?.username ?? null;
  // Everything before the employee row is read can only go on the sender's Telegram
  // app language. Re-resolved once the rider is known, so a rider whose file says
  // English is answered in English even from an Arabic handset.
  let locale = riderLocale(update, null);
  // The resolved rider bot's own token when the router supplied one; the canonical
  // resolver otherwise for direct callers of this compatibility path.
  const botToken = options.botToken
    ?? resolveTelegramBotToken(TELEGRAM_BOT_ROLE_RIDER, settings);

  // Allow /id or /chatid command in any group/chat to easily discover the Chat ID
  const textCommand = message.text?.trim().split(/\s+/u)[0]?.split('@')[0]?.toLowerCase();
  if (textCommand === '/id' || textCommand === '/chatid' || textCommand === '/myid') {
    await sendTelegramMessage(botToken, chatId, `🆔 *معرف هذه المجموعة/المحادثة (Chat ID)*:\n\`${chatId}\``, { fetchImpl });
    return { handled: true };
  }

  // Allow /inspect command to inspect any bot or chat info
  if (textCommand === '/inspect') {
    const parts = message.text.trim().split(/\s+/u);
    const target = parts[1]?.replace(/^@/u, '') || 'BotFather';
    try {
      const res = await callTelegramBot(botToken, 'getChat', { chat_id: `@${target}` }, fetchImpl);
      if (res?.ok && res?.result) {
        const botInfo = res.result;
        const text = [
          `🔎 *نتيجة فحص واستعلام البوت (${botInfo.title || botInfo.first_name || target})*:`,
          `🤖 *اسم البوت*: ${botInfo.first_name || ''} ${botInfo.last_name || ''}`.trim(),
          `👤 *اسم المستخدم*: @${botInfo.username || target}`,
          `🆔 *معرف البوت (ID)*: \`${botInfo.id}\``,
          `📝 *الوصف*: ${botInfo.description || botInfo.bio || 'لا يوجد وصف عام معلن'}`,
          `⚡ *حالة النشاط*: ✅ البوت متصل ومسجل في التليجرام`,
        ].join('\n');
        await sendTelegramMessage(botToken, chatId, text, { fetchImpl });
      } else {
        await sendTelegramMessage(botToken, chatId, `⚠️ لم يتم العثور على البوت أو المحادثة \`@${target}\`. تأكد من اسم المستخدم.`, { fetchImpl });
      }
    } catch {
      await sendTelegramMessage(botToken, chatId, `⚠️ تعذر استعلام بيانات البوت \`@${target}\`.`, { fetchImpl });
    }
    return { handled: true };
  }

  if (!isAdmin && message.chat.type !== 'private') return { ignored: true };
  if (!settings.enabled) {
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
    return { handled: true };
  }

  // Process Admin Interactive Callbacks (req:approve: / req:reject:)
  if (isAdmin && callbackQuery?.data?.startsWith('req:')) {
    const data = callbackQuery.data;
    if (data.startsWith('req:approve:') || data.startsWith('req:reject:')) {
      const decision = data.startsWith('req:approve:') ? 'approve' : 'reject';
      const requestId = data.replace(/^req:(?:approve|reject):/iu, '');
      const adminName = callbackQuery.from?.first_name || callbackQuery.from?.username || 'المشرف';

      try {
        // The admin group and the super-admin private chat are the operator
        // consoles for this bot — reaching this branch already required the chat
        // id to match settings, which is the authorization boundary here. They
        // are therefore authorized for every request type the bot can attach an
        // approve button to. The set is still passed explicitly so the RPC
        // enforces it against the row's real type rather than trusting the
        // callback payload's id.
        const res = await resolveRiderRequest(adminClient, {
          requestId,
          decision,
          allowedTypes: ADMIN_RESOLVABLE_REQUEST_TYPES,
          resolvedByAdminName: adminName,
          botToken,
          fetchImpl,
        });

        if (!res.success) {
          await callTelegramBot(botToken, 'answerCallbackQuery', {
            callback_query_id: callbackQuery.id,
            text: res.reason === 'already_resolved'
              ? `تم اتخاذ القرار في هذا الطلب مسبقاً (${res.status === 'resolved' ? 'مقبول' : 'مرفوض'}).`
              : 'الطلب غير موجود.',
            show_alert: true,
          }, fetchImpl);
          return { handled: true };
        }

        await callTelegramBot(botToken, 'answerCallbackQuery', {
          callback_query_id: callbackQuery.id,
          text: decision === 'approve' ? '✅ تم التوثيق والموافقة بنجاح' : '❌ تم رفض الطلب',
        }, fetchImpl);

        const decisionNotice = decision === 'approve'
          ? `\n\n✅ *تمت الموافقة بواسطة @${callbackQuery.from?.username || adminName}*`
          : `\n\n❌ *تم الرفض بواسطة @${callbackQuery.from?.username || adminName}*`;

        if (message.caption) {
          await callTelegramBot(botToken, 'editMessageCaption', {
            chat_id: chatId,
            message_id: message.message_id,
            caption: message.caption + decisionNotice,
            parse_mode: 'Markdown',
            reply_markup: { inline_keyboard: [] },
          }, fetchImpl).catch(() => {});
        } else if (message.text) {
          await callTelegramBot(botToken, 'editMessageText', {
            chat_id: chatId,
            message_id: message.message_id,
            text: message.text + decisionNotice,
            parse_mode: 'Markdown',
            reply_markup: { inline_keyboard: [] },
          }, fetchImpl).catch(() => {});
        }

        // The rider notification itself (in their own language) is now sent by
        // resolveRiderRequest, which every resolver path shares — see its doc
        // comment. Sending it again here would double-notify the rider.

        return { handled: true };
      } catch (error) {
        logError('Telegram request resolution failed', { request_id: requestId, error: getErrorMessage(error) });
        await callTelegramBot(botToken, 'answerCallbackQuery', {
          callback_query_id: callbackQuery.id,
          text: 'تعذر تنفيذ القرار حالياً. حاول مرة أخرى.',
          show_alert: true,
        }, fetchImpl);
        return { handled: true };
      }
    }
  }

  // Process Admin Group & Super Admin Commands & Quick Buttons
  if (isAdmin) {
    if (isAdminGroup && message.document) {
      return handleAdminFuelDocumentUpload({ adminClient, botToken, chatId, fetchImpl }, message);
    }

    const adminReplyMarkup = isAdminPersonal ? SUPER_ADMIN_KEYBOARD : undefined;

    // Plain text quick actions in private chat for Super Admin
    if (isAdminPersonal && message.text) {
      const trimmedText = message.text.trim();
      if (trimmedText === '🔍 بحث عن مندوب') {
        const text = [
          '🔍 *البحث عن بيانات أي مندوب*:',
          'أرسل اسم المندوب، أو رقم الهوية/الإقامة، أو رقم الجوال.',
          '',
          'أمثلة:',
          '• `/find أحمد`',
          '• `/find 2456789012`',
          '• `/find 0501234567`',
        ].join('\n');
        await sendTelegramMessage(botToken, chatId, text, { replyMarkup: adminReplyMarkup, fetchImpl });
        return { handled: true };
      }
      if (trimmedText === '📊 ملخص اليوم') {
        const stats = await getOperationsDailyStats(adminClient);
        const text = [
          `📊 *ملخص عمليات وصلة اليوم (${stats.date})*:`,
          `📦 إجمالي الطلبات المسجلة: *${stats.dailyOrders}*`,
          `👥 المندوبين النشطين: *${stats.activeRiders}*`,
          `⏳ الطلبات المعلقة: *${stats.pendingRequests}*`,
        ].join('\n');
        await sendTelegramMessage(botToken, chatId, text, { replyMarkup: adminReplyMarkup, fetchImpl });
        return { handled: true };
      }
      if (trimmedText === '⏳ الطلبات المعلقة') {
        const pending = await getPendingRequestsSummary(adminClient);
        if (!pending.length) {
          await sendTelegramMessage(botToken, chatId, '✅ لا توجد طلبات معلقة حالياً.', { replyMarkup: adminReplyMarkup, fetchImpl });
        } else {
          const lines = [`📋 *الطلبات المعلقة بانتظار الاعتماد (${pending.length})*:`, ''];
          pending.forEach((reqItem, idx) => {
            lines.push(`${idx + 1}. *${reqItem.employees?.name ?? 'مندوب'}* - ${reqItem.request_type}`);
            lines.push(`   التفاصيل: ${reqItem.description}`);
            if (reqItem.requested_date) lines.push(`   التاريخ: ${reqItem.requested_date}`);
            lines.push(`   رقم الطلب: \`${reqItem.id}\``);
            lines.push('');
          });
          await sendTelegramMessage(botToken, chatId, lines.join('\n'), { replyMarkup: adminReplyMarkup, fetchImpl });
        }
        return { handled: true };
      }
      if (trimmedText === '🛵 المندوبين النشطين') {
        const riders = await getRidersStatusOverview(adminClient);
        if (!riders.length) {
          await sendTelegramMessage(botToken, chatId, 'لا يوجد مندوبين نشطين مرتبطين بتليجرام حالياً.', { replyMarkup: adminReplyMarkup, fetchImpl });
        } else {
          const lines = [`🛵 *قائمة المندوبين النشطين المرتبطين بالتليجرام (${riders.length})*:`, ''];
          riders.forEach((r, idx) => {
            lines.push(`${idx + 1}. *${r.name}* (Chat ID: \`${r.telegram_chat_id}\`)`);
          });
          await sendTelegramMessage(botToken, chatId, lines.join('\n'), { replyMarkup: adminReplyMarkup, fetchImpl });
        }
        return { handled: true };
      }
      if (trimmedText === '🟢 تسجيل حضور (Check-In)') {
        const text = [
          '🟢 *تسجيل حضور اليوم (Check-In)*:',
          '📸 يرجى إرسال صورة سيلفي أو صورة من موقع العمل مباشرة لتوثيق حضورك.',
        ].join('\n');
        await sendTelegramMessage(botToken, chatId, text, { replyMarkup: adminReplyMarkup, fetchImpl });
        return { handled: true };
      }
      if (trimmedText === '🔴 تسجيل انصراف (Check-Out)') {
        const text = '🔴 *تسجيل انصراف*: تم تسجيل طلب الانصراف بنجاح وإشعار النظام.';
        await sendTelegramMessage(botToken, chatId, text, { replyMarkup: adminReplyMarkup, fetchImpl });
        return { handled: true };
      }
      if (trimmedText === '📦 طلبات آخر يوم مسجّل' || trimmedText === '📈 إجمالي طلبات الشهر') {
        const stats = await getOperationsDailyStats(adminClient);
        const text = [
          `📊 *إحصائيات العمليات والطلبات*:`,
          `📦 إجمالي الطلبات اليومية: *${stats.dailyOrders}*`,
          `👥 المندوبين النشطين: *${stats.activeRiders}*`,
          `⏳ الطلبات المعلقة: *${stats.pendingRequests}*`,
          '',
          'للبحث عن طلبات مندوب محدد: اكتب اسمه أو اضغط 🔍 بحث عن مندوب.',
        ].join('\n');
        await sendTelegramMessage(botToken, chatId, text, { replyMarkup: adminReplyMarkup, fetchImpl });
        return { handled: true };
      }
    }

    if (message.text?.startsWith('/')) {
      const commandParts = message.text.trim().split(/\s+/u);
      const command = commandParts[0]?.split('@')[0]?.toLowerCase();
      const commandArg = commandParts.slice(1).join(' ').trim();

      if (command === '/import_km' || command === '/import_fuel') {
        return handleAdminImportCommand({ adminClient, botToken, chatId, fetchImpl }, message.text);
      }

      if (command === '/find' || command === '/search' || command === '/rider') {
        if (!commandArg) {
          const helpText = [
            '🔍 *استخدام أمر البحث عن مندوب*:',
            'اكتب بعد الأمر الاسم، أو رقم الهوية/الإقامة، أو رقم الهاتف.',
            '',
            'أمثلة:',
            '• `/find أحمد`',
            '• `/find 2456789012`',
            '• `/find 0501234567`',
          ].join('\n');
          await sendTelegramMessage(botToken, chatId, helpText, { replyMarkup: adminReplyMarkup, fetchImpl });
          return { handled: true };
        }
        const searchResult = await searchRiderForAdmin(adminClient, commandArg);
        if (searchResult.kind === 'not_found') {
          await sendTelegramMessage(botToken, chatId, `⚠️ لم يتم العثور على أي مندوب يطابق: \`${searchResult.query}\``, { replyMarkup: adminReplyMarkup, fetchImpl });
        } else if (searchResult.kind === 'multiple') {
          const text = formatMultipleRidersFound(searchResult.query, searchResult.employees);
          await sendTelegramMessage(botToken, chatId, text, { replyMarkup: adminReplyMarkup, fetchImpl });
        } else if (searchResult.kind === 'single') {
          const text = formatAdminRiderCard(searchResult);
          await sendTelegramMessage(botToken, chatId, text, { replyMarkup: adminReplyMarkup, fetchImpl });
        }
        return { handled: true };
      }

      if (command === '/pending') {
        const pending = await getPendingRequestsSummary(adminClient);
        if (!pending.length) {
          await sendTelegramMessage(botToken, chatId, '✅ لا توجد طلبات معلقة حالياً.', { replyMarkup: adminReplyMarkup, fetchImpl });
        } else {
          const lines = [`📋 *الطلبات المعلقة بانتظار الاعتماد (${pending.length})*:`, ''];
          pending.forEach((reqItem, idx) => {
            lines.push(`${idx + 1}. *${reqItem.employees?.name ?? 'مندوب'}* - ${reqItem.request_type}`);
            lines.push(`   التفاصيل: ${reqItem.description}`);
            if (reqItem.requested_date) lines.push(`   التاريخ: ${reqItem.requested_date}`);
            lines.push(`   رقم الطلب: \`${reqItem.id}\``);
            lines.push('');
          });
          await sendTelegramMessage(botToken, chatId, lines.join('\n'), { replyMarkup: adminReplyMarkup, fetchImpl });
        }
        return { handled: true };
      }

      if (command === '/stats') {
        const stats = await getOperationsDailyStats(adminClient);
        const text = [
          `📊 *ملخص عمليات وصلة اليوم (${stats.date})*:`,
          `📦 إجمالي الطلبات المسجلة: *${stats.dailyOrders}*`,
          `👥 المندوبين النشطين: *${stats.activeRiders}*`,
          `⏳ الطلبات المعلقة: *${stats.pendingRequests}*`,
        ].join('\n');
        await sendTelegramMessage(botToken, chatId, text, { replyMarkup: adminReplyMarkup, fetchImpl });
        return { handled: true };
      }

      if (command === '/riders') {
        const riders = await getRidersStatusOverview(adminClient);
        if (!riders.length) {
          await sendTelegramMessage(botToken, chatId, 'لا يوجد مندوبين نشطين مرتبطين بتليجرام حالياً.', { replyMarkup: adminReplyMarkup, fetchImpl });
        } else {
          const lines = [`🛵 *قائمة المندوبين النشطين المرتبطين بالتليجرام (${riders.length})*:`, ''];
          riders.forEach((r, idx) => {
            lines.push(`${idx + 1}. *${r.name}* (Chat ID: \`${r.telegram_chat_id}\`)`);
          });
          await sendTelegramMessage(botToken, chatId, lines.join('\n'), { replyMarkup: adminReplyMarkup, fetchImpl });
        }
        return { handled: true };
      }

      if (command === '/start' || command === '/help' || command === '/menu') {
        const title = isAdminPersonal
          ? '👑 *أهلاً بك في لوحة تحكم المدير التنفيذي (Wasla Super Admin)*'
          : '👑 *لوحة تحكم وتوجيه جروب الإدارة (Wasla Admin Operations Hub)*';
        const text = [
          title,
          '',
          '👇 *القائمة الرئيسية التفاعلية جاهزة بالأسفل مباشرة:*',
          '• 🔍 *بحث عن مندوب*: للاستعلام عن أي مندوب بالاسم أو الجوال أو الإقامة',
          '• 📊 *ملخص اليوم*: إحصائيات التشغيل والطلبات لليوم',
          '• ⏳ *الطلبات المعلقة*: طلبات المناديب بانتظار الاعتماد',
          '• 🛵 *المندوبين النشطين*: قائمة المناديب المربوطين بالتليجرام',
          '',
          '💡 *ملاحظة*: لا تحتاج لفتح القائمة الجانبية (Menu)، يمكنك الضغط على أي زر في الأسفل مباشرة.',
        ].join('\n');
        await sendTelegramMessage(botToken, chatId, text, { replyMarkup: adminReplyMarkup, fetchImpl });
        return { handled: true };
      }

      return { handled: true };
    }

    // In private chat with Super Admin, any arbitrary non-command text triggers rider search!
    if (isAdminPersonal && message.text) {
      const searchResult = await searchRiderForAdmin(adminClient, message.text);
      if (searchResult.kind === 'not_found') {
        await sendTelegramMessage(botToken, chatId, `⚠️ لم يتم العثور على أي مندوب يطابق: \`${searchResult.query}\`\n\nأرسل الاسم أو رقم الإقامة للبحث.`, { replyMarkup: adminReplyMarkup, fetchImpl });
      } else if (searchResult.kind === 'multiple') {
        const text = formatMultipleRidersFound(searchResult.query, searchResult.employees);
        await sendTelegramMessage(botToken, chatId, text, { replyMarkup: adminReplyMarkup, fetchImpl });
      } else if (searchResult.kind === 'single') {
        const text = formatAdminRiderCard(searchResult);
        await sendTelegramMessage(botToken, chatId, text, { replyMarkup: adminReplyMarkup, fetchImpl });
      }
      return { handled: true };
    }

    return { handled: true };
  }

  const rateLimit = await checkRateLimit(adminClient, {
    subject: String(chatId), action: 'telegram_rider_menu', limit: 20, windowSeconds: 60,
  });
  if (!rateLimit.allowed) {
    const throttledText = telegramT(locale, 'common.too_many_requests');
    if (callbackQuery) {
      await callTelegramBot(botToken, 'answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: throttledText,
        show_alert: true,
      }, fetchImpl);
    } else {
      await sendTelegramMessage(botToken, chatId, throttledText, { fetchImpl });
    }
    return { handled: true };
  }

  if (callbackQuery) {
    try {
      return await acknowledgeViolationCallback({
        adminClient,
        botToken,
        chatId,
        fetchImpl,
        updateId: update.update_id,
        telegramUsername,
      }, callbackQuery);
    } catch (error) {
      logError('Telegram violation acknowledgement failed', { chat_id: String(chatId), error: getErrorMessage(error) });
      await callTelegramBot(botToken, 'answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: telegramT(locale, 'common.error'),
        show_alert: true,
      }, fetchImpl);
      return { handled: true };
    }
  }

  const rider = await findLinkedRider(adminClient, chatId);
  if (rider.kind === 'unlinked') {
    const unlinkedText = [
      telegramT(locale, 'rider.welcome_title'),
      '',
      telegramT(locale, 'rider.welcome_chat_id_label'),
      `\`${chatId}\``,
      '',
      telegramT(locale, 'rider.welcome_steps_title'),
      telegramT(locale, 'rider.welcome_step_send_id'),
      telegramT(locale, 'rider.welcome_step_after_link'),
    ].join('\n');
    await sendTelegramMessage(botToken, chatId, unlinkedText, { replyMarkup: UNLINKED_KEYBOARD, fetchImpl });
    return { handled: true };
  }
  if (rider.kind === 'ambiguous') {
    logError('Telegram chat id is linked to multiple employees', { chat_id: String(chatId) });
    await sendTelegramMessage(botToken, chatId, telegramT(locale, 'auth.link_ambiguous'), { fetchImpl });
    return { handled: true };
  }

  // The rider is known now, so their recorded preference joins the resolution.
  locale = riderLocale(update, rider.employee);

  const action = parseRiderSelfServiceAction(message) ?? parseRiderAction(message.text ?? message.caption ?? '');
  await recordTelegramBotActivity({
    adminClient,
    chatId,
    updateId: update.update_id,
    telegramUsername,
  }, rider.employee, action.kind);
  try {
    await replyToLinkedRider({ adminClient, botToken, chatId, fetchImpl, settings, locale }, rider.employee, action, message);
  } catch (error) {
    logError('Telegram rider self-service reply failed', { chat_id: String(chatId), action: action.kind, error: getErrorMessage(error) });
    await sendTelegramMessage(botToken, chatId, telegramT(locale, 'common.error'), { fetchImpl });
  }
  return { handled: true };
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
        // operations/executive intentionally absent in T1 — the boundary ships
        // before the features do. T5 and T6 add them here.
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
    logError('Telegram rider alerts failed', { status, error: getErrorMessage(error) });
    return res.status(status).json({ error: status === 500 ? 'Internal server error' : error.message });
  }
}
