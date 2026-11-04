/**
 * The admin console of the rider bot: the commands and quick buttons that the
 * configured admin group and the super-admin personal chat can use.
 *
 * Every text this console shows for daily stats and rider search is produced by
 * renderDailyStats / renderRiderSearch below, so a wording change happens once.
 *
 * Rider search returns personal data, and the chat id alone used to be the only
 * gate. It now needs a resolved actor holding `operations.riders.search` (the same
 * capability the operations bot asks for), judged by the effective permission rule,
 * and the national id and phone are shown only to an actor who also holds the
 * sensitive-data permission. The rider and request lists (/pending, /riders), the
 * daily stats and their quick buttons need the same capability, and the fuel and
 * km imports (/import_km, /import_fuel and the workbook upload) need fuel.can_edit,
 * each judged by the same effective rule for a linked, active account. Every other
 * console reply is unchanged.
 */

import {
  hasEffectiveWaslaPermission,
  permissionForTelegramCapability,
  resolveTelegramActor,
} from '../actors.js';
import { sendTelegramMessage } from '../core/client.js';
import { telegramT } from '../core/i18n.js';
import {
  formatAdminRiderCard,
  formatMultipleRidersFound,
  formatPendingRequestsList,
  formatRidersStatusList,
  getOperationsDailyStats,
  getPendingRequestsPage,
  getRidersStatusPage,
  searchRiderForAdmin,
} from './readModels.js';
import {
  handleAdminFuelDocumentUpload,
  handleAdminImportCommand,
  isFuelImportDocument,
} from '../../telegramFuelImport.js';

const RIDER_SEARCH_CAPABILITY = 'operations.riders.search';

/**
 * The permission that unlocks national id and phone in the console. Wasla has no
 * dedicated "view sensitive" permission key (permissionPages.ts only knows view /
 * edit per page), so the strictest existing grant on the employee records is used:
 * employees.can_edit. Changing the rule is a change to this one constant.
 */
const SENSITIVE_RIDER_DATA_PERMISSION = Object.freeze({ key: 'employees', field: 'can_edit' });

/** The permission the fuel and km imports (commands and workbook upload) need. */
const FUEL_IMPORT_PERMISSION = Object.freeze({ key: 'fuel', field: 'can_edit' });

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

const SEARCH_USAGE_LINES = [
  '🔍 البحث عن بيانات أي مندوب:',
  'أرسل اسم المندوب، أو رقم الهوية/الإقامة، أو رقم الجوال.',
  '',
  'أمثلة:',
  '• `/find أحمد`',
  '• `/find 2456789012`',
  '• `/find 0501234567`',
];

/** The console is Arabic-only today; the table is the seam for another language. */
const CONSOLE_TEXTS = {
  ar: {
    dailyStats: (stats) => [
      `📊 ملخص عمليات وصلة اليوم (${stats.date}):`,
      `📦 إجمالي الطلبات المسجلة: ${stats.dailyOrders}`,
      `👥 المندوبين النشطين: ${stats.activeRiders}`,
      `⏳ الطلبات المعلقة: ${stats.pendingRequests}`,
    ].join('\n'),
    dailyStatsDetailed: (stats) => [
      '📊 إحصائيات العمليات والطلبات:',
      `📦 إجمالي الطلبات اليومية: ${stats.dailyOrders}`,
      `👥 المندوبين النشطين: ${stats.activeRiders}`,
      `⏳ الطلبات المعلقة: ${stats.pendingRequests}`,
      '',
      'للبحث عن طلبات مندوب محدد: اكتب اسمه أو اضغط 🔍 بحث عن مندوب.',
    ].join('\n'),
    notFound: (query, searchHint) => `⚠️ لم يتم العثور على أي مندوب يطابق: ${query}${searchHint ? '\n\nأرسل الاسم أو رقم الإقامة للبحث.' : ''}`,
    searchUsageCommand: [
      '🔍 استخدام أمر البحث عن مندوب:',
      'اكتب بعد الأمر الاسم، أو رقم الهوية/الإقامة، أو رقم الهاتف.',
      '',
      'أمثلة:',
      '• `/find أحمد`',
      '• `/find 2456789012`',
      '• `/find 0501234567`',
    ].join('\n'),
    searchUsageButton: SEARCH_USAGE_LINES.join('\n'),
  },
};

function consoleTexts(locale) {
  return CONSOLE_TEXTS[locale] ?? CONSOLE_TEXTS.ar;
}

/** The one place the daily stats text is built. `variant: 'detailed'` is the figures-button wording. */
export function renderDailyStats(stats, locale, { variant = 'summary' } = {}) {
  const texts = consoleTexts(locale);
  return variant === 'detailed' ? texts.dailyStatsDetailed(stats) : texts.dailyStats(stats);
}

/**
 * The one place a rider search result becomes text. Returns null for a result that
 * has nothing to show (an empty query). Identifiers are hidden unless
 * `showSensitive` is true, so forgetting the option fails closed.
 */
export function renderRiderSearch(result, locale, { showSensitive = false, searchHint = false } = {}) {
  if (result.kind === 'not_found') return consoleTexts(locale).notFound(result.query, searchHint);
  if (result.kind === 'multiple') return formatMultipleRidersFound(result.query, result.employees, { showSensitive });
  if (result.kind === 'single') return formatAdminRiderCard(result, { showSensitive });
  return null;
}

/**
 * Who may search riders from the console, and whether they may see identifiers.
 *
 * The sender is mapped to a Wasla user the way the operations bot does it
 * (resolveTelegramActor); the shared group additionally needs the operations link,
 * the personal chat accepts any verified link, as the request-review callback does.
 * Both permissions are judged by the effective rule (Super Admin, explicit row;
 * a missing row denies), so an explicit deny wins.
 */
async function authorizeRiderSearch(adminClient, { senderTelegramUserId, requireOperationsLink }) {
  const denied = { allowed: false, showSensitive: false };
  const actor = await resolveConsoleActor(adminClient, { senderTelegramUserId, requireOperationsLink });
  if (!actor) return denied;
  const searchPermission = permissionForTelegramCapability(RIDER_SEARCH_CAPABILITY);
  if (!await hasEffectiveWaslaPermission(adminClient, actor.userId, searchPermission)) return denied;
  const showSensitive = await hasEffectiveWaslaPermission(adminClient, actor.userId, SENSITIVE_RIDER_DATA_PERMISSION);
  return { allowed: true, showSensitive };
}

/** The linked, active Wasla account behind a console sender, or null (deny by default). */
async function resolveConsoleActor(adminClient, { senderTelegramUserId, requireOperationsLink }) {
  if (senderTelegramUserId === undefined || senderTelegramUserId === null) return null;
  const actor = await resolveTelegramActor(
    adminClient,
    senderTelegramUserId,
    requireOperationsLink ? { role: 'operations' } : {},
  );
  return actor?.isActive ? actor : null;
}

/** True when the sender's account holds `permission` ({ key, field }) by the effective rule. */
async function senderHasPermission(adminClient, sender, permission) {
  const actor = await resolveConsoleActor(adminClient, sender);
  if (!actor) return false;
  return hasEffectiveWaslaPermission(adminClient, actor.userId, permission);
}

/**
 * The one rider search rule: without the sensitive-data permission a digits-only
 * query would still match national ids and phones, and the answer would confirm
 * which rider owns a number, so it is answered as not found.
 */
async function searchRiderForViewer(adminClient, query, showSensitive) {
  const trimmed = String(query ?? '').trim();
  if (!showSensitive && /^\d+$/u.test(trimmed)) return { kind: 'not_found', query: trimmed };
  return searchRiderForAdmin(adminClient, query);
}

/**
 * Rider search for the operations bot's already-authorized actor. Returns the
 * result and whether identifiers may be shown, by the same rule as the console.
 */
export async function searchRiderForActor(adminClient, userId, query) {
  const showSensitive = await hasEffectiveWaslaPermission(adminClient, userId, SENSITIVE_RIDER_DATA_PERMISSION);
  return { result: await searchRiderForViewer(adminClient, query, showSensitive), showSensitive };
}

/**
 * Runs one rider search for the console and sends the reply.
 * A refused sender gets the standard unauthorized reply and nothing else.
 */
async function replyToRiderSearch(context, query, { searchHint = false } = {}) {
  const { adminClient, botToken, chatId, fetchImpl, locale, isAdminGroup, message, replyMarkup } = context;
  const send = (text) => sendTelegramMessage(botToken, chatId, text, { replyMarkup, fetchImpl });

  const access = await authorizeRiderSearch(adminClient, {
    senderTelegramUserId: message.from?.id,
    requireOperationsLink: isAdminGroup,
  });
  if (!access.allowed) {
    await send(telegramT(locale, 'auth.not_authorized'));
    return;
  }

  const result = await searchRiderForViewer(adminClient, query, access.showSensitive);
  const text = renderRiderSearch(result, locale, { showSensitive: access.showSensitive, searchHint });
  if (text) await send(text);
}

/**
 * Handles one message from an admin chat. `isAdminGroup` / `isAdminPersonal` come
 * from the webhook's comparison of the chat id with the configured admin chats.
 */
export async function handleAdminConsole({
  adminClient, botToken, chatId, fetchImpl, locale, isAdminGroup, isAdminPersonal, message,
}) {
  const sender = { senderTelegramUserId: message.from?.id, requireOperationsLink: isAdminGroup };
  const refuse = () => sendTelegramMessage(botToken, chatId, telegramT(locale, 'auth.not_authorized'), {
    replyMarkup: isAdminPersonal ? SUPER_ADMIN_KEYBOARD : undefined,
    fetchImpl,
  });

  if (isAdminGroup && message.document) {
    // Other documents are ignored silently by the upload handler, so only a
    // workbook that would start an import is refused out loud.
    if (isFuelImportDocument(message.document)
      && !await senderHasPermission(adminClient, sender, FUEL_IMPORT_PERMISSION)) {
      await refuse();
      return { handled: true };
    }
    return handleAdminFuelDocumentUpload({ adminClient, botToken, chatId, fetchImpl }, message);
  }

  const replyMarkup = isAdminPersonal ? SUPER_ADMIN_KEYBOARD : undefined;
  const send = (text) => sendTelegramMessage(botToken, chatId, text, { replyMarkup, fetchImpl });
  const canSearchRiders = () => senderHasPermission(
    adminClient, sender, permissionForTelegramCapability(RIDER_SEARCH_CAPABILITY),
  );
  /** Runs `reply` for a sender who may search riders; anyone else gets the refusal. */
  const whenRidersAllowed = async (reply) => {
    if (await canSearchRiders()) await reply();
    else await refuse();
  };
  const searchContext = { adminClient, botToken, chatId, fetchImpl, locale, isAdminGroup, message, replyMarkup };
  const sendPendingList = () => whenRidersAllowed(
    async () => send(formatPendingRequestsList(await getPendingRequestsPage(adminClient))),
  );
  const sendRidersList = () => whenRidersAllowed(
    async () => {
      const showSensitive = await senderHasPermission(adminClient, sender, SENSITIVE_RIDER_DATA_PERMISSION);
      await send(formatRidersStatusList(await getRidersStatusPage(adminClient), { showSensitive }));
    },
  );
  const sendStats = (variant) => whenRidersAllowed(
    async () => send(renderDailyStats(await getOperationsDailyStats(adminClient), locale, { variant })),
  );

  // Plain text quick actions in private chat for Super Admin
  if (isAdminPersonal && message.text) {
    const trimmedText = message.text.trim();
    if (trimmedText === '🔍 بحث عن مندوب') {
      await send(consoleTexts(locale).searchUsageButton);
      return { handled: true };
    }
    if (trimmedText === '📊 ملخص اليوم') {
      await sendStats('summary');
      return { handled: true };
    }
    if (trimmedText === '⏳ الطلبات المعلقة') {
      await sendPendingList();
      return { handled: true };
    }
    if (trimmedText === '🛵 المندوبين النشطين') {
      await sendRidersList();
      return { handled: true };
    }
    if (trimmedText === '🟢 تسجيل حضور (Check-In)') {
      await send([
        '🟢 تسجيل حضور اليوم (Check-In):',
        '📸 يرجى إرسال صورة سيلفي أو صورة من موقع العمل مباشرة لتوثيق حضورك.',
      ].join('\n'));
      return { handled: true };
    }
    if (trimmedText === '🔴 تسجيل انصراف (Check-Out)') {
      await send('🔴 تسجيل انصراف: تم تسجيل طلب الانصراف بنجاح وإشعار النظام.');
      return { handled: true };
    }
    if (trimmedText === '📦 طلبات آخر يوم مسجّل' || trimmedText === '📈 إجمالي طلبات الشهر') {
      await sendStats('detailed');
      return { handled: true };
    }
  }

  if (message.text?.startsWith('/')) {
    const commandParts = message.text.trim().split(/\s+/u);
    const command = commandParts[0]?.split('@')[0]?.toLowerCase();
    const commandArg = commandParts.slice(1).join(' ').trim();

    if (command === '/import_km' || command === '/import_fuel') {
      if (!await senderHasPermission(adminClient, sender, FUEL_IMPORT_PERMISSION)) {
        await refuse();
        return { handled: true };
      }
      return handleAdminImportCommand({ adminClient, botToken, chatId, fetchImpl }, message.text);
    }

    if (command === '/find' || command === '/search' || command === '/rider') {
      if (!commandArg) {
        await send(consoleTexts(locale).searchUsageCommand);
        return { handled: true };
      }
      await replyToRiderSearch(searchContext, commandArg);
      return { handled: true };
    }

    if (command === '/pending') {
      await sendPendingList();
      return { handled: true };
    }

    if (command === '/stats') {
      await sendStats('summary');
      return { handled: true };
    }

    if (command === '/riders') {
      await sendRidersList();
      return { handled: true };
    }

    if (command === '/start' || command === '/help' || command === '/menu') {
      const title = isAdminPersonal
        ? '👑 أهلاً بك في لوحة تحكم المدير التنفيذي (Wasla Super Admin)'
        : '👑 لوحة تحكم وتوجيه جروب الإدارة (Wasla Admin Operations Hub)';
      await send([
        title,
        '',
        '👇 القائمة الرئيسية التفاعلية جاهزة بالأسفل مباشرة:',
        '• 🔍 بحث عن مندوب: للاستعلام عن أي مندوب بالاسم أو الجوال أو الإقامة',
        '• 📊 ملخص اليوم: إحصائيات التشغيل والطلبات لليوم',
        '• ⏳ الطلبات المعلقة: طلبات المناديب بانتظار الاعتماد',
        '• 🛵 المندوبين النشطين: قائمة المناديب المربوطين بالتليجرام',
        '',
        '💡 ملاحظة: لا تحتاج لفتح القائمة الجانبية (Menu)، يمكنك الضغط على أي زر في الأسفل مباشرة.',
      ].join('\n'));
      return { handled: true };
    }

    return { handled: true };
  }

  // In private chat with Super Admin, any arbitrary non-command text triggers rider search!
  if (isAdminPersonal && message.text) {
    await replyToRiderSearch(searchContext, message.text, { searchHint: true });
    return { handled: true };
  }

  return { handled: true };
}
