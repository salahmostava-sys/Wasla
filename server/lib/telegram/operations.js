import {
  resolveTelegramActor,
  telegramLinkCodeFromText,
  verifyTelegramLinkChallenge,
} from './actors.js';
import {
  authorizeOperationsAction,
  TelegramAuthorizationError,
} from './core/authorization.js';
import { assertNoPayrollFields } from './core/denyPolicy.js';
import {
  formatAdminRiderCard,
  formatMultipleRidersFound,
  getOperationsDailyStats,
} from './operations/readModels.js';
import { searchRiderForActor } from './operations/adminConsole.js';
import { updateChatId, updateCommandText, updateSender } from './router.js';
import {
  beginTelegramDeliveryAttempt,
  createTelegramDelivery,
  settleTelegramDeliveryAttempt,
} from './delivery.js';
import { callTelegramBotEnvelope } from './core/client.js';
import { riyadhToday } from './core/time.js';
import { checkRateLimit } from '../rateLimit.js';

const INTENTS = Object.freeze([
  { names: ['/start', '/help', '/menu', 'help', 'مساعدة'], action: 'help', capability: 'operations.summary' },
  { names: ['/employee', '/rider', 'employee', 'الموظف', 'المندوب'], action: 'employee', capability: 'operations.riders.search' },
  { names: ['/attendance', 'attendance', 'الحضور'], action: 'attendance', capability: 'operations.attendance.summary' },
  { names: ['/orders', 'orders', 'الطلبات'], action: 'orders', capability: 'operations.orders.summary' },
  { names: ['/vehicles', 'vehicles', 'المركبات'], action: 'vehicles', capability: 'operations.vehicles.summary' },
  { names: ['/maintenance', 'maintenance', 'الصيانة'], action: 'maintenance', capability: 'operations.maintenance.summary' },
  { names: ['/documents', 'documents', 'المستندات'], action: 'documents', capability: 'operations.documents.summary' },
  { names: ['/violations', 'violations', 'المخالفات'], action: 'violations', capability: 'operations.violations.summary' },
  { names: ['/requests', 'requests', 'الطلبات المعلقة'], action: 'requests', capability: 'operations.requests.summary' },
  { names: ['/expiries', 'expiries', 'الانتهاء'], action: 'expiries', capability: 'operations.expiries.summary' },
  { names: ['/iban', 'iban', 'مراجعة iban'], action: 'iban', capability: 'operations.requests.iban.review' },
]);

function firstToken(text) {
  return String(text ?? '').trim().toLowerCase().split(/\s+/u)[0]?.split('@')[0] ?? '';
}

export function parseOperationsIntent(text) {
  const raw = String(text ?? '').trim();
  const token = firstToken(raw);
  for (const spec of INTENTS) {
    if (!spec.names.some((name) => raw.toLowerCase() === name || token === name)) continue;
    return { action: spec.action, capability: spec.capability, query: raw.split(/\s+/u).slice(1).join(' ').trim() };
  }
  return null;
}

function localizedText(payload, groupMode) {
  if (typeof payload === 'string') return payload;
  if (groupMode === 'en') return payload.en;
  if (groupMode === 'bilingual') {
    return payload.ar === payload.en ? payload.ar : `${payload.ar}\n\n${payload.en}`;
  }
  return payload.ar;
}

async function count(adminClient, table, configure = (query) => query) {
  const result = await configure(adminClient.from(table).select('id', { count: 'exact', head: true }));
  if (result.error) throw new Error(result.error.message);
  return result.count ?? 0;
}

export async function readOperationsData(adminClient, intent, { actor } = {}) {
  if (intent.action === 'help') {
    return {
      ar: 'الأوامر المتاحة: الموظف، الحضور، الطلبات، المركبات، الصيانة، المستندات، المخالفات، الطلبات المعلقة، الانتهاء، مراجعة IBAN.',
      en: 'Available commands: Employee, Attendance, Orders, Vehicles, Maintenance, Documents, Violations, Requests, Expiries, and IBAN Review.',
    };
  }
  if (intent.action === 'employee') {
    if (!intent.query) return { ar: 'استخدم /employee ثم اسم أو رقم الموظف.', en: 'Use /employee followed by an employee name or number.' };
    const { result, showSensitive } = await searchRiderForActor(adminClient, actor?.userId, intent.query);
    const text = result.kind === 'single' ? formatAdminRiderCard(result, { showSensitive })
      : (result.kind === 'multiple' ? formatMultipleRidersFound(result.query, result.employees, { showSensitive }) : `No employee found: ${result.query}`);
    return { ar: text, en: text };
  }
  if (intent.action === 'orders') {
    const stats = await getOperationsDailyStats(adminClient);
    return { ar: `الطلبات: ${stats.dailyOrders} · المناديب النشطون: ${stats.activeRiders}`, en: `Orders: ${stats.dailyOrders} · Active riders: ${stats.activeRiders}` };
  }
  if (intent.action === 'requests') {
    const pending = await count(adminClient, 'telegram_rider_requests', (query) => query.eq('status', 'pending'));
    return { ar: `طلبات المندوبين غير المحسومة: ${pending}`, en: `Unresolved rider requests: ${pending}` };
  }
  if (intent.action === 'iban') {
    const result = await adminClient.from('telegram_rider_requests')
      .select('id, new_iban, created_at, employees(name)')
      .eq('request_type', 'iban_update').eq('status', 'pending').order('created_at').limit(10);
    if (result.error) throw new Error(result.error.message);
    const rows = result.data ?? [];
    if (!rows.length) return { ar: 'لا توجد طلبات IBAN معلقة.', en: 'No pending IBAN requests.' };
    const lines = rows.map((row, index) => `${index + 1}. ${row.employees?.name ?? '—'} · ${row.new_iban}`);
    return { ar: `طلبات IBAN المعلقة:\n${lines.join('\n')}`, en: `Pending IBAN requests:\n${lines.join('\n')}` };
  }

  const today = riyadhToday();
  const counters = {
    attendance: () => count(adminClient, 'attendance', (query) => query.eq('date', today)),
    vehicles: () => count(adminClient, 'vehicles', (query) => query.eq('status', 'active')),
    maintenance: () => count(adminClient, 'maintenance_logs', (query) => query.neq('status', 'مكتمل')),
    documents: () => count(adminClient, 'employees', (query) => query.not('residency_expiry', 'is', null)),
    violations: () => count(adminClient, 'external_deductions', (query) => query.eq('type', 'fine').neq('payment_status', 'paid')),
    expiries: () => count(adminClient, 'alerts', (query) => query.in('status', ['open', 'in_progress'])),
  };
  const total = await counters[intent.action]();
  const labels = {
    attendance: ['سجلات الحضور', 'Attendance records'], vehicles: ['المركبات النشطة', 'Active vehicles'],
    maintenance: ['أعمال الصيانة المفتوحة', 'Open maintenance items'], documents: ['ملفات الموظفين', 'Employee document records'],
    violations: ['المخالفات التشغيلية', 'Operational violations'], expiries: ['تنبيهات الانتهاء', 'Expiry alerts'],
  };
  return { ar: `${labels[intent.action][0]}: ${total}`, en: `${labels[intent.action][1]}: ${total}` };
}

async function deliverOperationsMessage({ adminClient, bot, update, text, intent }) {
  const chatId = updateChatId(update);
  const idempotencyKey = `operations:update:${update.update_id}:${intent.action}`;
  const created = await createTelegramDelivery(adminClient, {
    botRole: 'operations', recipientType: 'operations_group', telegramChatId: chatId,
    category: intent.action, source: 'operations_command', locale: 'bilingual', text,
    idempotencyKey, metadata: { update_id: update.update_id, capability: intent.capability },
  });
  if (!created.created) return;
  const attemptNo = await beginTelegramDeliveryAttempt(adminClient, created.delivery.id);
  try {
    const response = await callTelegramBotEnvelope(bot.token, 'sendMessage', {
      chat_id: chatId, text, reply_markup: operationsKeyboard(),
    });
    if (response?.ok !== true) throw new Error('telegram_rejected');
    await settleTelegramDeliveryAttempt(adminClient, created.delivery.id, attemptNo, {
      status: 'sent', telegramMessageId: response.result?.message_id,
    });
  } catch (error) {
    await settleTelegramDeliveryAttempt(adminClient, created.delivery.id, attemptNo, {
      status: 'failed', errorCode: error?.message === 'telegram_rejected' ? 'telegram_rejected' : 'transport_error',
    });
    throw error;
  }
}

function operationsKeyboard() {
  return {
    keyboard: [
      [{ text: 'الموظف' }, { text: 'الحضور' }, { text: 'الطلبات' }],
      [{ text: 'المركبات' }, { text: 'المستندات' }, { text: 'المخالفات' }],
      [{ text: 'الطلبات المعلقة' }, { text: 'الانتهاء' }, { text: 'مراجعة IBAN' }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

function approvedGroup(settings, update) {
  const configuredGroupId = settings?.operations_group_id ?? settings?.admin_group_id ?? null;
  const incomingChatId = updateChatId(update);
  return isConfiguredGroup(incomingChatId, configuredGroupId);
}

function isConfiguredGroup(incomingChatId, configuredGroupId) {
  const isApprovedGroup = configuredGroupId !== null
    && incomingChatId !== null
    && incomingChatId !== undefined
    && String(incomingChatId) === String(configuredGroupId);
  return isApprovedGroup;
}

async function linkOperationsActor(adminClient, bot, update, isApprovedGroup, linkCode, deliver) {
  if (!isApprovedGroup) {
    return { handled: true, denied: true, reason: 'unapproved_operations_group', role: bot?.role };
  }
  const senderId = updateSender(update)?.id;
  const limit = await checkRateLimit(adminClient, {
    subject: String(senderId ?? 'unknown'), action: 'telegram_actor_link', limit: 5, windowSeconds: 300,
  });
  if (!limit.allowed) return { handled: true, denied: true, reason: 'link_rate_limited', role: bot?.role };
  const verification = await verifyTelegramLinkChallenge(adminClient, {
    code: linkCode, telegramUserId: senderId, botRole: 'operations',
  });
  await deliver({
    text: verification.verified
      ? 'تم ربط حساب تيليجرام بحساب وصلة.\n\nTelegram is now linked to your Wasla account.'
      : 'تعذر التحقق من رمز الربط.\n\nThe link code is invalid or expired.',
    intent: { action: 'link', capability: 'actor_link' },
    scope: null,
  });
  return { handled: true, linked: verification.verified, role: bot?.role };
}

async function dispatchOperationsIntent(bot, settings, update, groupMode, resolveActor, readData, deliver) {
  const intent = parseOperationsIntent(updateCommandText(update));
  if (!intent) return { handled: true, ignored: true, reason: 'unknown_command' };
  try {
    const scope = await authorizeOperationsAction(bot, {
      chatId: updateChatId(update),
      senderTelegramUserId: updateSender(update)?.id,
      settings,
      capability: intent.capability,
      resolveOperationsActor: (telegramUserId) => resolveActor(telegramUserId, intent.capability),
    });
    const data = assertNoPayrollFields(bot.role, await readData(intent, { actor: scope }));
    const text = localizedText(data, groupMode);
    await deliver({ text, intent, scope });
    return { handled: true, role: bot.role, capability: intent.capability };
  } catch (error) {
    if (error instanceof TelegramAuthorizationError) {
      return { handled: true, denied: true, reason: error.reason, role: bot?.role };
    }
    throw error;
  }
}

export async function handleOperationsUpdate({
  bot, settings, update, adminClient, groupMode = settings?.group_language_mode ?? 'ar',
  resolveActor = (telegramUserId, capability) => resolveTelegramActor(adminClient, telegramUserId, { role: 'operations', capability }),
  readData = (intent, context) => readOperationsData(adminClient, intent, context),
  deliver = (delivery) => deliverOperationsMessage({ adminClient, bot, update, ...delivery }),
}) {
  const isApprovedGroup = approvedGroup(settings, update);

  const linkCode = telegramLinkCodeFromText(updateCommandText(update));
  if (linkCode) {
    return await linkOperationsActor(adminClient, bot, update, isApprovedGroup, linkCode, deliver);
  }
  return await dispatchOperationsIntent(bot, settings, update, groupMode, resolveActor, readData, deliver);
}
