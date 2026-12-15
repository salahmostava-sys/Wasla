import {
  resolveTelegramActor,
  telegramLinkCodeFromText,
  verifyTelegramLinkChallenge,
} from './actors.js';
import {
  authorizeExecutiveAction,
  TelegramAuthorizationError,
} from './core/authorization.js';
import { updateChatId, updateCommandText, updateMessage, updateSender } from './router.js';
import {
  beginTelegramDeliveryAttempt,
  createTelegramDelivery,
  settleTelegramDeliveryAttempt,
} from './delivery.js';
import { callTelegramBotEnvelope } from './core/client.js';
import { resolveTelegramLocale } from './core/locale.js';
import { riyadhMonth, riyadhToday } from './core/time.js';
import { checkRateLimit } from '../rateLimit.js';

const INTENTS = Object.freeze([
  { names: ['/start', '/help', '/menu'], action: 'help', capability: 'executive.summary' },
  { names: ['/summary'], action: 'summary', capability: 'executive.summary' },
  { names: ['/workforce'], action: 'workforce', capability: 'executive.workforce' },
  { names: ['/attendance'], action: 'attendance', capability: 'executive.operations' },
  { names: ['/orders'], action: 'orders', capability: 'executive.operations' },
  { names: ['/vehicles'], action: 'vehicles', capability: 'executive.fleet' },
  { names: ['/documents', '/violations'], action: 'compliance', capability: 'executive.compliance' },
  { names: ['/requests'], action: 'requests', capability: 'executive.requests' },
  { names: ['/payroll'], action: 'payroll', capability: 'executive.finance.payroll' },
]);

export function parseExecutiveIntent(text) {
  const token = String(text ?? '').trim().toLowerCase().split(/\s+/u)[0]?.split('@')[0] ?? '';
  const spec = INTENTS.find((candidate) => candidate.names.includes(token));
  return spec ? { action: spec.action, capability: spec.capability } : null;
}

async function count(adminClient, table, configure = (query) => query) {
  const result = await configure(adminClient.from(table).select('id', { count: 'exact', head: true }));
  if (result.error) throw new Error(result.error.message);
  return result.count ?? 0;
}

function response(ar, en, locale) {
  return { text: locale === 'en' ? en : ar };
}

const EXEC_PAGE_SIZE = 1000;
const EXEC_MAX_PAGES = 50;

async function readPageChunk(query, from) {
  const paged = typeof query.range === 'function' ? query.range(from, from + EXEC_PAGE_SIZE - 1) : query;
  const result = await paged;
  if (result.error) throw new Error(result.error.message);
  const chunk = Array.isArray(result.data) ? result.data : [];
  return chunk;
}

async function readPagedRows(buildQuery) {
  const rows = [];
  for (let page = 0; page < EXEC_MAX_PAGES; page++) {
    const from = page * EXEC_PAGE_SIZE;
    const query = buildQuery();
    const chunk = await readPageChunk(query, from);
    rows.push(...chunk);
    if (typeof query.range !== 'function' || chunk.length < EXEC_PAGE_SIZE) break;
  }
  return rows;
}

function monthEndDate(monthYear) {
  const [y, m] = monthYear.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${monthYear}-${String(lastDay).padStart(2, '0')}`;
}

function executiveHelp(_adminClient, locale) {
  return response(
    'الأوامر: /summary /workforce /attendance /orders /vehicles /documents /violations /requests. يظهر /payroll فقط بصلاحية مستقلة.',
    'Commands: /summary /workforce /attendance /orders /vehicles /documents /violations /requests. /payroll requires a separate grant.',
    locale,
  );
}

async function executiveSummary(adminClient, locale) {
  const [workforce, vehicles, requests] = await Promise.all([
    count(adminClient, 'employees', (query) => query.eq('status', 'active')),
    count(adminClient, 'vehicles', (query) => query.eq('status', 'active')),
    count(adminClient, 'telegram_rider_requests', (query) => query.eq('status', 'pending')),
  ]);
  return response(`ملخص الشركة: ${workforce} موظف نشط · ${vehicles} مركبة نشطة · ${requests} طلب معلق`, `Company summary: ${workforce} active staff · ${vehicles} active vehicles · ${requests} pending requests`, locale);
}

async function executiveWorkforce(adminClient, locale) {
  const total = await count(adminClient, 'employees', (query) => query.eq('status', 'active'));
  return response(`القوى العاملة النشطة: ${total}`, `Active workforce: ${total}`, locale);
}

async function executiveAttendance(adminClient, locale) {
  const today = riyadhToday();
  const total = await count(adminClient, 'attendance', (query) => query.eq('date', today));
  return response(`سجلات الحضور اليوم: ${total}`, `Attendance records today: ${total}`, locale);
}

async function executiveOrders(adminClient, locale) {
  const month = riyadhMonth();
  const rows = await readPagedRows(() => {
    let query = adminClient
      .from('daily_orders')
      .select('orders_count')
      .gte('date', `${month}-01`);
    if (typeof query.lte === 'function') query = query.lte('date', monthEndDate(month));
    if (typeof query.order === 'function') query = query.order('id');
    return query;
  });
  const total = rows.reduce((sum, row) => sum + Number(row.orders_count ?? 0), 0);
  return response(`طلبات الشهر: ${total}`, `Orders this month: ${total}`, locale);
}

async function executiveVehicles(adminClient, locale) {
  const total = await count(adminClient, 'vehicles', (query) => query.eq('status', 'active'));
  return response(`المركبات النشطة: ${total}`, `Active vehicles: ${total}`, locale);
}

async function executiveCompliance(adminClient, locale) {
  const total = await count(adminClient, 'alerts', (query) => query.in('status', ['open', 'in_progress']));
  return response(`تنبيهات الامتثال المفتوحة: ${total}`, `Open compliance alerts: ${total}`, locale);
}

async function executiveRequests(adminClient, locale) {
  const total = await count(adminClient, 'telegram_rider_requests', (query) => query.eq('status', 'pending'));
  return response(`طلبات المندوبين المعلقة: ${total}`, `Pending rider requests: ${total}`, locale);
}

async function executivePayroll(adminClient, locale) {
  const month = riyadhMonth();
  const rows = await readPagedRows(() => {
    let query = adminClient
      .from('salary_records')
      .select('net_salary')
      .eq('month_year', month)
      .eq('is_approved', true);
    if (typeof query.order === 'function') query = query.order('id');
    return query;
  });
  const total = rows.reduce((sum, row) => sum + Number(row.net_salary ?? 0), 0);
  return response(`إجمالي الرواتب المعتمدة: ${total}`, `Approved payroll total: ${total}`, locale);
}

const executiveReaders = new Map([
  ['help', executiveHelp],
  ['summary', executiveSummary],
  ['workforce', executiveWorkforce],
  ['attendance', executiveAttendance],
  ['orders', executiveOrders],
  ['vehicles', executiveVehicles],
  ['compliance', executiveCompliance],
  ['requests', executiveRequests],
  ['payroll', executivePayroll],
]);

async function readExecutiveData(adminClient, intent, locale = 'ar') {
  const read = executiveReaders.get(intent.action);
  if (!read) throw new Error('Unsupported executive action');
  return await read(adminClient, locale);
}

async function deliverExecutiveMessage({ adminClient, bot, update, text, intent, locale }) {
  const chatId = updateChatId(update);
  const created = await createTelegramDelivery(adminClient, {
    botRole: 'executive', recipientType: 'wasla_user', telegramChatId: chatId,
    category: intent.action === 'payroll' ? 'payroll_summary' : 'executive_summary',
    source: 'executive_summary', locale, text,
    idempotencyKey: `executive:update:${update.update_id}:${intent.action}`,
    metadata: intent.action === 'payroll' ? { period: riyadhMonth() } : { capability: intent.capability },
  });
  if (!created.created) return;
  const attemptNo = await beginTelegramDeliveryAttempt(adminClient, created.delivery.id);
  try {
    const envelope = await callTelegramBotEnvelope(bot.token, 'sendMessage', { chat_id: chatId, text });
    if (envelope?.ok !== true) throw new Error('telegram_rejected');
    await settleTelegramDeliveryAttempt(adminClient, created.delivery.id, attemptNo, {
      status: 'sent', telegramMessageId: envelope.result?.message_id,
    });
  } catch (error) {
    await settleTelegramDeliveryAttempt(adminClient, created.delivery.id, attemptNo, {
      status: 'failed', errorCode: error?.message === 'telegram_rejected' ? 'telegram_rejected' : 'transport_error',
    });
    throw error;
  }
}

export async function handleExecutiveUpdate({
  bot, update, adminClient, locale = resolveTelegramLocale({ telegramLanguageCode: updateSender(update)?.language_code }),
  resolveActor = (telegramUserId, capability) => resolveTelegramActor(adminClient, telegramUserId, { role: 'executive', capability }),
  readData = (intent, context) => readExecutiveData(adminClient, intent, context?.locale ?? locale),
  deliver = (delivery) => deliverExecutiveMessage({ adminClient, bot, update, locale, ...delivery }),
}) {
  if (updateMessage(update)?.chat?.type !== 'private') {
    return { handled: true, denied: true, reason: 'private_chat_required', role: bot?.role };
  }
  const linkCode = telegramLinkCodeFromText(updateCommandText(update));
  if (linkCode) {
    const senderId = updateSender(update)?.id;
    const limit = await checkRateLimit(adminClient, {
      subject: String(senderId ?? 'unknown'), action: 'telegram_actor_link', limit: 5, windowSeconds: 300,
    });
    if (!limit.allowed) return { handled: true, denied: true, reason: 'link_rate_limited', role: bot?.role };
    const verification = await verifyTelegramLinkChallenge(adminClient, {
      code: linkCode, telegramUserId: senderId, botRole: 'executive',
    });
    await deliver({
      text: verification.verified
        ? (locale === 'en' ? 'Telegram is now linked to your Wasla account.' : 'تم ربط حساب تيليجرام بحساب وصلة.')
        : (locale === 'en' ? 'The link code is invalid or expired.' : 'تعذر التحقق من رمز الربط.'),
      intent: { action: 'link', capability: 'actor_link' }, scope: null,
    });
    return { handled: true, linked: verification.verified, role: bot?.role };
  }
  const intent = parseExecutiveIntent(updateCommandText(update));
  if (!intent) return { handled: true, ignored: true, reason: 'unknown_command' };
  try {
    const telegramUserId = updateSender(update)?.id;
    let actor = null;
    const scope = await authorizeExecutiveAction(bot, {
      senderTelegramUserId: telegramUserId,
      capability: intent.capability,
      resolveExecutiveActor: async (senderId) => {
        actor = await resolveActor(senderId, intent.capability);
        return actor;
      },
    });
    if (!actor?.capabilities?.includes(intent.capability)) {
      throw new TelegramAuthorizationError('missing_executive_permission');
    }
    const payload = await readData(intent, { actor: scope, locale });
    await deliver({ text: payload.text, intent, scope });
    return { handled: true, role: bot.role, capability: intent.capability };
  } catch (error) {
    if (error instanceof TelegramAuthorizationError) {
      return { handled: true, denied: true, reason: error.reason, role: bot?.role };
    }
    throw error;
  }
}
