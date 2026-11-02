/**
 * Telegram: settings, single/batch rider delivery, and audience broadcast.
 */

import { createRequire } from 'node:module';
import { validateTelegramRequest } from '../requestValidation.js';
import { checkRateLimit } from '../rateLimit.js';
import { readRiderDailyRows } from '../riderDailyRows.js';
import { readTelegramSettingsWithSchema } from '../telegramSettings.js';
import { riyadhToday as riyadhDate } from '../telegram/core/time.js';
import {
  callTelegramBotEnvelope,
  configureTelegramRiderMenu,
  resolveTelegramWebhookOrigin,
  TelegramWebhookError,
} from '../telegramWebhook.js';
import { TELEGRAM_BOT_ROLE_RIDER } from '../telegram/core/botRoles.js';
import {
  fetchTelegram,
  fetchTelegramFile,
  isAmbiguousTelegramError,
  readTelegramResponse,
  TELEGRAM_REQUEST_TIMEOUT_MS,
} from '../telegram/core/client.js';
import { writeTelegramAdminAudit } from '../telegram/audit.js';
import { redactTokens } from '../telegram/core/redact.js';
import { buildTelegramBotRegistry, resolveTelegramBotToken } from '../telegram/core/botRegistry.js';
import {
  buildTelegramManagementStatus,
  canPersistRoleToken,
  readTelegramWebhookStatus,
  testTelegramBotConnection,
  tokenColumnForRole,
  validateUnsavedTelegramToken,
} from '../telegram/management.js';
import { beginRequest } from './shared.js';
import { callerHasPayrollRole } from './payrollRole.js';

const require = createRequire(import.meta.url);
const AMBIGUOUS_DELIVERY_ERROR = 'delivery_state_unknown';

const {
  requireAuth, getAdminClient, getErrorMessage, logError, SUPABASE_SERVICE_ROLE_KEY,
} = require('../../../api/_lib.js');

// ─── Telegram ────────────────────────────────────────────────────────────────

const TELEGRAM_PERMISSION_BY_ACTION = {
  get_settings: ['settings', 'can_view'],
  get_audience: ['settings', 'can_view'],
  get_bot_roles: ['settings', 'can_view'],
  // can_edit rather than can_view: it reaches out to Telegram with a stored
  // credential. Read-only towards Wasla, but still an action somebody performs.
  test_bot_connection: ['settings', 'can_edit'],
  read_webhook_status: ['settings', 'can_edit'],
  update_group_language_mode: ['settings', 'can_edit'],
  // Setup actions. All can_edit: handling a bot credential — even only to validate it —
  // is a change to how the platform is configured, and a viewer must not reach it.
  // Button visibility in the browser is not what enforces this; this table is.
  test_bot_token: ['settings', 'can_edit'],
  save_bot_token: ['settings', 'can_edit'],
  update_operations_group: ['settings', 'can_edit'],
  configure_rider_menu: ['settings', 'can_edit'],
  update_settings: ['settings', 'can_edit'],
  send_test_to_me: ['settings', 'can_edit'],
  delivery_history: ['settings', 'can_view'],
  delivery_details: ['settings', 'can_view'],
  retry_delivery: ['settings', 'can_edit'],
  rider_simulator: ['settings', 'can_view'],
  actor_mapping_list: ['settings', 'can_view'],
  actor_candidate_list: ['settings', 'can_view'],
  actor_link_create: ['settings', 'can_edit'],
  actor_mapping_update: ['settings', 'can_edit'],
  alert_config_get: ['settings', 'can_view'],
  alert_config_update: ['settings', 'can_edit'],
  broadcast: ['settings', 'can_edit'],
  employee_test: ['employees', 'can_edit'],
  rider_daily_preview: ['orders', 'can_edit'],
  rider_daily_batch: ['orders', 'can_edit'],
  violation_notice_preview: ['violation_resolver', 'can_view'],
  violation_notice_batch: ['violation_resolver', 'can_edit'],
  get_telegram_dashboard_stats: ['settings', 'can_view'],
  get_rider_requests: ['settings', 'can_view'],
  resolve_rider_request: ['settings', 'can_edit'],
  get_request_photo: ['settings', 'can_view'],
  inspect_telegram_bot: ['settings', 'can_view'],
  // Data-update campaigns: same module as everything else Telegram-admin, same
  // view/edit split as the rest of this table.
  campaign_list: ['settings', 'can_view'],
  campaign_create: ['settings', 'can_edit'],
  campaign_send: ['settings', 'can_edit'],
  campaign_progress: ['settings', 'can_view'],
  // Payroll is the operational sender. Telegram Control Center is only the
  // monitoring/history surface, so these actions use Payroll permissions and
  // are additionally role-gated server-side by assertSalarySlipPayrollPermission.
  salary_slip_payroll_status: ['salaries', 'can_view'],
  salary_slip_send_preview: ['salaries', 'can_view'],
  salary_slip_send_batch: ['salaries', 'can_edit'],
  salary_slip_resend: ['salaries', 'can_edit'],
  salary_slip_upload: ['salaries', 'can_edit'],
  salary_slip_delivery_log: ['salaries', 'can_view'],
};

/**
 * Which rider request types each permission module may see and act on.
 *
 * Rider requests are not one homogeneous queue. `iban_update` changes where a
 * rider's salary is paid and belongs to whoever administers settings; the
 * attendance module has no business reading it, let alone approving it. Granting
 * a module blanket access to `resolve_rider_request` would have handed anyone
 * with attendance edit rights the ability to redirect payroll, because the
 * generic resolver takes an arbitrary request id and the type was never checked.
 *
 * So authorization is by request TYPE, derived server-side from the stored row —
 * never from anything the caller sends, and never from frontend filtering.
 */
const REQUEST_TYPES_BY_MODULE = {
  settings: [
    'attendance_correction', 'vehicle_fault', 'iban_update', 'check_in', 'check_out',
    'name_change', 'phone_change', 'language_change',
    'document_update_id', 'document_update_iqama', 'document_update_license', 'document_update_personal',
  ],
  attendance: ['check_in', 'check_out', 'attendance_correction'],
};

/** Request types the caller may view/resolve, as the union of their modules. */
async function readAuthorizedRequestTypes(callerClient, userId, permissionField) {
  const modules = Object.keys(REQUEST_TYPES_BY_MODULE);
  const { data: permissions, error } = await callerClient
    .from('user_permissions')
    .select('permission_key, can_view, can_edit')
    .eq('user_id', userId)
    .in('permission_key', modules);
  if (error) throw new Error(error.message);

  const allowed = new Set();
  for (const row of permissions ?? []) {
    if (!row?.[permissionField]) continue;
    for (const type of REQUEST_TYPES_BY_MODULE[row.permission_key] ?? []) allowed.add(type);
  }
  return [...allowed];
}

// States the day explicitly instead of saying "today". Sending is on demand and
// order entry is manual, so the message may go out the same evening or a day
// later — "اليوم" would only sometimes be true, a dated line always is.
const DEFAULT_RIDER_TEMPLATE = `📦 *تحديث الطلبات — يوم {DATE}*
تم تسجيل *{DAILY_ORDERS} طلب* في حسابك.
📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*
🎯 التارجت: *{TARGET} طلب*
⏳ المتبقي للوصول للتارجت: *{REMAINING} طلب*`;

export class TelegramRequestError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'TelegramRequestError';
    this.status = status;
  }
}

/** Actions whose authorization is by request type rather than a single module. */
const REQUEST_SCOPED_ACTIONS = {
  get_rider_requests: 'can_view',
  get_request_photo: 'can_view',
  resolve_rider_request: 'can_edit',
};

async function assertTelegramPermission(callerClient, userId, action) {
  const requestScopedField = REQUEST_SCOPED_ACTIONS[action];
  if (requestScopedField) {
    // Passing this gate only proves the caller may reach the action at all. WHICH
    // requests they may see or resolve is decided per row, against the stored
    // request_type, by the handlers below.
    const allowedTypes = await readAuthorizedRequestTypes(callerClient, userId, requestScopedField);
    if (allowedTypes.length === 0) {
      throw new TelegramRequestError('You do not have permission to use this Telegram action', 403);
    }
    return { allowedTypes };
  }

  const spec = TELEGRAM_PERMISSION_BY_ACTION[action];
  if (!spec) {
    throw new TelegramRequestError('Unknown or unpermitted Telegram action', 403);
  }
  const [permissionKey, permissionField] = spec;
  const { data: permission, error } = await callerClient
    .from('user_permissions')
    .select('can_view, can_edit')
    .eq('user_id', userId)
    .eq('permission_key', permissionKey)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!permission?.[permissionField]) {
    throw new TelegramRequestError('You do not have permission to use this Telegram action', 403);
  }
  return {};
}

export async function assertSalarySlipPayrollPermission(callerClient, userId, action) {
  await assertTelegramPermission(callerClient, userId, action);
  const hasPayrollRole = await callerHasPayrollRole(callerClient, userId);
  if (!hasPayrollRole) {
    throw new TelegramRequestError('Only admin/finance may access salary-slip delivery', 403);
  }
  return {};
}

export async function callerCanViewSalarySlipDetails(callerClient, userId) {
  try {
    await assertSalarySlipPayrollPermission(callerClient, userId, 'salary_slip_delivery_log');
    return true;
  } catch (error) {
    if (error instanceof TelegramRequestError && error.status === 403) return false;
    throw error;
  }
}

function publicTelegramSettings(settings) {
  return {
    admin_group_id: settings?.admin_group_id ?? null,
    admin_personal_chat_id: settings?.admin_personal_chat_id ?? null,
    rider_message_template: settings?.rider_message_template ?? DEFAULT_RIDER_TEMPLATE,
    enabled: settings?.enabled ?? true,
    bot_token_configured: Boolean(settings?.bot_token),
  };
}

async function updateTelegramSettings(adminClient, currentSettings, request) {
  const updates = {
    admin_group_id: request.admin_group_id,
    admin_personal_chat_id: request.admin_personal_chat_id ?? null,
    rider_message_template: request.rider_message_template,
    enabled: request.enabled,
    updated_at: new Date().toISOString(),
  };
  if (request.bot_token !== undefined) updates.bot_token = request.bot_token;

  let query = currentSettings?.id
    ? adminClient.from('telegram_settings').update(updates).eq('id', currentSettings.id)
    : adminClient.from('telegram_settings').insert(updates);
  let { data: savedSettings, error } = await query.select().single();

  if (error && error.message && error.message.includes('admin_personal_chat_id')) {
    delete updates.admin_personal_chat_id;
    query = currentSettings?.id
      ? adminClient.from('telegram_settings').update(updates).eq('id', currentSettings.id)
      : adminClient.from('telegram_settings').insert(updates);
    const retryRes = await query.select().single();
    if (retryRes.error) throw new Error(retryRes.error.message);
    savedSettings = retryRes.data;
  } else if (error) {
    throw new Error(error.message);
  }

  return publicTelegramSettings(savedSettings);
}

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
    const text = `🔔 *اختبار الربط مع منصة وصلة*\nمرحباً *${employee.name}*، تم ربط حسابك في التليجرام بنجاح وسوف تصلك الإشعارات والتقارير اليومية عبر هذا الحساب.`;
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

async function logTelegramDelivery(adminClient, delivery, status, errorMessage = null) {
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

async function claimDailySend(adminClient, delivery) {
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

async function sendClaimedDelivery(adminClient, botToken, delivery, claimId) {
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
    if (!(error instanceof TelegramRequestError)) throw error;
    // 'failed' drops the row out of the unique index, so a retry can claim again.
    await settleDailySend(adminClient, claimId, 'failed', error.message);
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

// Telegram tolerates roughly 30 messages/second to distinct users. Staying well
// under that matters more than finishing fast: a 429 from Telegram would record
// real sends as failed.
export const BATCH_SEND_CONCURRENCY = 5;

export async function mapWithConcurrency(items, limit, worker) {
  const results = [];
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(runners);
  return results;
}

const TELEGRAM_LOG_LOOKUP_CHUNK = 100;

// Keep each PostgREST `in` filter comfortably below URL limits. The maximum batch
// is 2,000 riders, so a single filter containing every UUID is too large.
export const chunkEmployeeIds = (employeeIds) => Array.from(
  { length: Math.ceil(employeeIds.length / TELEGRAM_LOG_LOOKUP_CHUNK) },
  (_, index) => employeeIds.slice(
    index * TELEGRAM_LOG_LOOKUP_CHUNK,
    (index + 1) * TELEGRAM_LOG_LOOKUP_CHUNK,
  ),
);

export async function readExistingSendEmployeeIds(adminClient, date, messageType, employeeIds) {
  const pages = await mapWithConcurrency(
    chunkEmployeeIds(employeeIds),
    BATCH_SEND_CONCURRENCY,
    async (chunk) => {
      const { data, error } = await adminClient
        .from('telegram_notification_logs')
        .select('employee_id')
        .eq('notification_date', date)
        .eq('message_type', messageType)
        .in('status', ['pending', 'sent'])
        .in('employee_id', chunk);
      if (error) throw new Error(error.message);
      return Array.isArray(data) ? data : [];
    },
  );

  return new Set(pages.flat().map((row) => row.employee_id));
}

const TELEGRAM_AUDIENCE_PAGE_SIZE = 500;
const TELEGRAM_AUDIENCE_SELECT = [
  'id',
  'name',
  'status',
  'sponsorship_status',
  'telegram_chat_id',
  'telegram_username',
  'telegram_notifications_enabled',
  'telegram_first_used_at',
  'telegram_last_used_at',
  'telegram_usage_count',
  'telegram_last_action',
].join(', ');

export function uniqueEmployeeIds(employeeIds) {
  return [...new Set(employeeIds)];
}

export async function readTelegramAudienceRows(adminClient, employeeIds) {
  const requestedIds = employeeIds ? uniqueEmployeeIds(employeeIds) : null;
  const chunks = requestedIds ? chunkEmployeeIds(requestedIds) : [null];

  const pages = [];
  for (const chunk of chunks) {
    let from = 0;
    while (true) {
      let query = adminClient
        .from('employees')
        .select(TELEGRAM_AUDIENCE_SELECT)
        .order('telegram_last_used_at', { ascending: false, nullsFirst: false })
        .order('name', { ascending: true })
        .range(from, from + TELEGRAM_AUDIENCE_PAGE_SIZE - 1);

      query = chunk
        ? query.in('id', chunk)
        : query.not('telegram_chat_id', 'is', null);

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const rows = Array.isArray(data) ? data : [];
      pages.push(...rows);
      if (rows.length < TELEGRAM_AUDIENCE_PAGE_SIZE) break;
      from += TELEGRAM_AUDIENCE_PAGE_SIZE;
    }
  }

  return pages;
}

export function isTelegramAudienceEligible(employee) {
  return Boolean(employee.telegram_chat_id)
    && employee.telegram_notifications_enabled !== false
    && employee.status !== 'inactive'
    && employee.status !== 'ended'
    && employee.sponsorship_status !== 'absconded';
}

export async function readTelegramAudience(adminClient) {
  const rows = await readTelegramAudienceRows(adminClient);
  const recentCutoff = Date.now() - (30 * 24 * 60 * 60 * 1000);

  return {
    linked: rows.length,
    eligible: rows.filter(isTelegramAudienceEligible).length,
    used: rows.filter((row) => Number(row.telegram_usage_count ?? 0) > 0).length,
    used_last_30_days: rows.filter((row) => (
      row.telegram_last_used_at
      && new Date(row.telegram_last_used_at).getTime() >= recentCutoff
    )).length,
    rows: rows.map((row) => ({
      employee_id: row.id,
      employee_name: row.name,
      employee_status: row.status,
      telegram_username: row.telegram_username,
      notifications_enabled: row.telegram_notifications_enabled !== false,
      first_used_at: row.telegram_first_used_at,
      last_used_at: row.telegram_last_used_at,
      usage_count: Number(row.telegram_usage_count ?? 0),
      last_action: row.telegram_last_action,
      eligible: isTelegramAudienceEligible(row),
    })),
  };
}

function formatBroadcastMessage(template, employeeName) {
  return template.replaceAll('{EMPLOYEE_NAME}', stripTelegramMarkdown(employeeName));
}

async function logTelegramDeliveryBestEffort(adminClient, delivery, status, errorMessage = null) {
  try {
    await logTelegramDelivery(adminClient, delivery, status, errorMessage);
  } catch (error) {
    logError('Telegram broadcast delivery log failed', {
      employee_id: delivery.employeeId,
      status,
      error: getErrorMessage(error),
    });
  }
}

async function sendBroadcastRow(adminClient, settings, employee, template) {
  const delivery = {
    chatId: employee.telegram_chat_id,
    text: formatBroadcastMessage(template, employee.name),
    employeeId: employee.id,
    messageType: 'admin_broadcast',
    notificationDate: null,
  };

  if (delivery.text.length > 4_096) {
    return { outcome: 'failed', employee, error: 'Personalized Telegram message is too long' };
  }

  try {
    const telegramResponse = await postTelegramMessage(settings.bot_token, delivery);
    await logTelegramDeliveryBestEffort(adminClient, delivery, 'sent');
    return { outcome: 'sent', employee, unformatted: telegramResponse.unformatted === true };
  } catch (error) {
    const message = getErrorMessage(error);
    await logTelegramDeliveryBestEffort(adminClient, delivery, 'failed', message);
    return { outcome: 'failed', employee, error: message };
  }
}

export async function executeTelegramBroadcast(adminClient, settings, request) {
  if (!settings?.bot_token) {
    throw new TelegramRequestError('Telegram bot token is not configured', 503);
  }
  if (!settings.enabled) {
    throw new TelegramRequestError('Telegram notifications are disabled', 409);
  }

  const requestedIds = request.employee_ids ? uniqueEmployeeIds(request.employee_ids) : null;
  const rows = await readTelegramAudienceRows(adminClient, requestedIds);
  const eligible = rows.filter(isTelegramAudienceEligible);
  const outcomes = await mapWithConcurrency(
    eligible,
    BATCH_SEND_CONCURRENCY,
    (employee) => sendBroadcastRow(adminClient, settings, employee, request.text),
  );
  const failures = outcomes.filter((result) => result.outcome === 'failed');

  return {
    requested: requestedIds?.length ?? rows.length,
    sent: outcomes.filter((result) => result.outcome === 'sent').length,
    failed: failures.length,
    unformatted: outcomes.filter((result) => result.unformatted === true).length,
    skipped: {
      unknown: requestedIds ? Math.max(requestedIds.length - rows.length, 0) : 0,
      not_linked: rows.filter((row) => !row.telegram_chat_id).length,
      notifications_disabled: rows.filter((row) => (
        row.telegram_chat_id && row.telegram_notifications_enabled === false
      )).length,
      inactive: rows.filter((row) => (
        row.telegram_chat_id
        && row.telegram_notifications_enabled !== false
        && (row.status === 'inactive' || row.status === 'ended')
      )).length,
    },
    failures: failures.slice(0, 25).map(({ employee, error }) => ({
      employee_id: employee.id,
      employee_name: employee.name,
      error,
    })),
  };
}

// ─── Unpaid violations notice ────────────────────────────────────────────────

const VIOLATION_NOTICE_MESSAGE_TYPE = 'unpaid_violation_notice';

// Enough detail for the rider to recognise each fine without turning the message
// into a wall of text. The count and total always cover every unpaid fine, listed
// or not, so a capped list never understates what is owed.
const NOTICE_MAX_LISTED_FINES = 8;
const NOTICE_DESCRIPTION_LIMIT = 160;
const NOTICE_NOTE_LIMIT = 200;
const TELEGRAM_MAX_MESSAGE_LENGTH = 4_096;

const UNPAID_FINE_SELECT = [
  'id', 'employee_id', 'amount', 'incident_date', 'apply_month', 'violation_number',
  'violation_city', 'violation_description', 'violation_plate_number', 'payroll_note',
].join(', ');

const fineAmount = (fine) => Number(fine.amount) || 0;

const formatFineAmount = (amount) => amount.toLocaleString('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Every fine the rider still owes, grouped by rider.
 *
 * Mirrors the "المخالفات المرحلة" table exactly — every fine whose payment_status
 * is not 'paid' — so the notice can never list something different from the screen
 * the operator pressed the button on. NULL counts as unpaid: the column was added
 * after fines already existed, and a fine with no settlement state recorded has
 * certainly not been settled.
 */
async function readUnpaidFinesByEmployee(adminClient, employeeIds) {
  const pages = await mapWithConcurrency(
    chunkEmployeeIds(employeeIds),
    BATCH_SEND_CONCURRENCY,
    async (chunk) => {
      const { data, error } = await adminClient
        .from('external_deductions')
        .select(UNPAID_FINE_SELECT)
        .eq('type', 'fine')
        .in('employee_id', chunk)
        .or('payment_status.is.null,payment_status.eq.unpaid')
        .order('incident_date', { ascending: true })
        .limit(5_000);
      if (error) throw new Error(error.message);
      return Array.isArray(data) ? data : [];
    },
  );

  const finesByEmployee = new Map();
  for (const fine of pages.flat()) {
    const rows = finesByEmployee.get(fine.employee_id) ?? [];
    rows.push(fine);
    finesByEmployee.set(fine.employee_id, rows);
  }
  return finesByEmployee;
}

function violationNoticeFineLines(fine, position) {
  const detail = (label, value) => (value ? `${label}: ${stripTelegramMarkdown(value)}` : null);
  return [
    `${position}) *${formatFineAmount(fineAmount(fine))} ر.س* — ${fine.incident_date ?? 'بدون تاريخ'}`,
    detail('رقم المخالفة', fine.violation_number),
    detail('المدينة', fine.violation_city),
    detail('اللوحة', fine.violation_plate_number),
    detail('الوصف', fine.violation_description?.slice(0, NOTICE_DESCRIPTION_LIMIT)),
    detail('الملاحظة', fine.payroll_note?.slice(0, NOTICE_NOTE_LIMIT)),
  ].filter(Boolean);
}

/**
 * The notice one rider receives, with an acknowledgement button per listed fine.
 *
 * The buttons reuse the existing `violation_ack:<id>` callback, which re-checks
 * that the fine belongs to the rider before recording anything — so the follow-up
 * is tracked in telegram_violation_acknowledgements rather than left to a phone call.
 */
export function buildViolationNoticeMessage(employee, fines, adminNote) {
  const total = fines.reduce((sum, fine) => sum + fineAmount(fine), 0);
  const listed = fines.slice(0, NOTICE_MAX_LISTED_FINES);
  const lines = [
    '⚠️ *مخالفات مرورية لم يتم سدادها*',
    `عزيزي ${stripTelegramMarkdown(employee.name)}، المسجّل على حسابك ${fines.length.toLocaleString('en-US')} مخالفة غير مسددة بإجمالي *${formatFineAmount(total)} ر.س*:`,
  ];
  listed.forEach((fine, index) => {
    lines.push('', ...violationNoticeFineLines(fine, index + 1));
  });
  if (fines.length > listed.length) {
    lines.push('', `و${(fines.length - listed.length).toLocaleString('en-US')} مخالفة أخرى — اختر «⚠️ المخالفات» من قائمة البوت لعرضها كلها.`);
  }
  if (adminNote) lines.push('', `📌 ملاحظة الإدارة: ${stripTelegramMarkdown(adminNote)}`);
  lines.push('', 'يرجى مراجعة الإدارة لتسوية المخالفات، واضغط «تم الاطلاع» أدناه لتأكيد استلامك هذا الإشعار.');

  return {
    text: lines.join('\n').slice(0, TELEGRAM_MAX_MESSAGE_LENGTH),
    replyMarkup: {
      inline_keyboard: listed.map((fine, index) => [{
        text: `تم الاطلاع على المخالفة ${index + 1}`,
        callback_data: `violation_ack:${fine.id}`,
      }]),
    },
  };
}

/** Why a rider would not receive the notice, or 'ready' when they will. */
export function violationNoticeStatus(employee, fineCount) {
  if (!employee.telegram_chat_id) return 'not_linked';
  if (employee.telegram_notifications_enabled === false) return 'notifications_disabled';
  if (employee.status === 'inactive' || employee.status === 'ended') return 'inactive';
  if (fineCount === 0) return 'no_unpaid_violations';
  return 'ready';
}

function violationNoticeRows(employees, finesByEmployee, existingSendIds) {
  return employees.map((employee) => {
    const fines = finesByEmployee.get(employee.id) ?? [];
    const baseStatus = violationNoticeStatus(employee, fines.length);
    return {
      employee_id: employee.id,
      employee_name: employee.name,
      unpaid_count: fines.length,
      unpaid_total: fines.reduce((sum, fine) => sum + fineAmount(fine), 0),
      status: baseStatus === 'ready' && existingSendIds.has(employee.id)
        ? 'already_sent'
        : baseStatus,
    };
  });
}

async function readViolationNoticeState(adminClient, employeeIds) {
  const [employees, finesByEmployee] = await Promise.all([
    readTelegramAudienceRows(adminClient, employeeIds),
    readUnpaidFinesByEmployee(adminClient, employeeIds),
  ]);
  return { employees, finesByEmployee };
}

/**
 * Reads exactly who would be notified and about what, without contacting Telegram
 * or claiming a delivery slot.
 */
export async function executeViolationNoticePreview(adminClient, settings, request) {
  const employeeIds = uniqueEmployeeIds(request.employee_ids);
  const date = riyadhDate();
  const [{ employees, finesByEmployee }, existingSendIds] = await Promise.all([
    readViolationNoticeState(adminClient, employeeIds),
    readExistingSendEmployeeIds(adminClient, date, VIOLATION_NOTICE_MESSAGE_TYPE, employeeIds),
  ]);
  const rows = violationNoticeRows(employees, finesByEmployee, existingSendIds);
  const readyRows = rows.filter((row) => row.status === 'ready');

  const configurationIssue = !settings?.bot_token
    ? 'bot_not_configured'
    : !settings.enabled
      ? 'notifications_disabled'
      : null;

  return {
    date,
    requested: employeeIds.length,
    // Ids that matched no employee row at all, so the counts add up to `requested`.
    unknown: employeeIds.length - employees.length,
    ready: readyRows.length,
    already_sent: rows.filter((row) => row.status === 'already_sent').length,
    no_unpaid_violations: rows.filter((row) => row.status === 'no_unpaid_violations').length,
    total_amount: readyRows.reduce((sum, row) => sum + row.unpaid_total, 0),
    can_send: configurationIssue === null,
    configuration_issue: configurationIssue,
    rows,
  };
}

async function sendViolationNoticeRow(adminClient, settings, employee, fines, request, date) {
  const message = buildViolationNoticeMessage(employee, fines, request.note);
  const delivery = {
    chatId: employee.telegram_chat_id,
    text: message.text,
    replyMarkup: message.replyMarkup,
    employeeId: employee.id,
    messageType: VIOLATION_NOTICE_MESSAGE_TYPE,
    notificationDate: date,
    force: request.force === true,
  };

  try {
    const claimId = await claimDailySend(adminClient, delivery);
    if (claimId === null) return { outcome: 'already_sent' };
    const sent = await sendClaimedDelivery(adminClient, settings.bot_token, delivery, claimId);
    return { outcome: 'sent', unformatted: sent.unformatted === true };
  } catch (error) {
    const failure = getErrorMessage(error);
    logError('Violation notice send failed', { employee_id: employee.id, error: failure });
    return { outcome: 'failed', error: failure };
  }
}

/**
 * Sends each rider their own unpaid fines, on demand.
 *
 * The client says who; the server decides what — the fines, amounts and notes all
 * come from external_deductions, so the notice cannot be forged and cannot drift
 * from the payroll figures the same rows drive.
 */
export async function executeViolationNoticeBatch(adminClient, settings, request) {
  if (!settings?.bot_token) {
    throw new TelegramRequestError('Telegram bot token is not configured', 503);
  }
  if (!settings.enabled) {
    throw new TelegramRequestError('Telegram notifications are disabled', 409);
  }

  const employeeIds = uniqueEmployeeIds(request.employee_ids);
  const date = riyadhDate();
  const { employees, finesByEmployee } = await readViolationNoticeState(adminClient, employeeIds);
  // Nothing is dropped silently: every requested rider is either sent to or
  // counted under the reason they were held back.
  //
  // Riders who already received today's notice are NOT filtered out here — the
  // per-rider claim below is what deduplicates, which is also what lets `force`
  // supersede the earlier send instead of being quietly ignored.
  const sendable = [];
  const skipped = {};
  for (const employee of employees) {
    const fines = finesByEmployee.get(employee.id) ?? [];
    const status = violationNoticeStatus(employee, fines.length);
    if (status === 'ready') sendable.push(employee);
    else skipped[status] = (skipped[status] ?? 0) + 1;
  }
  const outcomes = await mapWithConcurrency(
    sendable,
    BATCH_SEND_CONCURRENCY,
    (employee) => sendViolationNoticeRow(
      adminClient, settings, employee, finesByEmployee.get(employee.id) ?? [], request, date,
    ),
  );
  const failures = outcomes.filter((result) => result?.outcome === 'failed');

  return {
    date,
    requested: employeeIds.length,
    unknown: employeeIds.length - employees.length,
    sent: outcomes.filter((result) => result?.outcome === 'sent').length,
    already_sent: outcomes.filter((result) => result?.outcome === 'already_sent').length,
    failed: failures.length,
    failure_reason: failures[0]?.error ?? null,
    unformatted: outcomes.filter((result) => result?.unformatted === true).length,
    skipped,
  };
}

async function sendBatchRow(adminClient, settings, row, request) {
  try {
    const result = await sendTelegramDelivery(adminClient, settings, {
      action: 'rider_daily',
      employee_id: row.employee_id,
      notification_date: request.notification_date,
      daily_orders: row.daily_orders,
      month_total: row.month_total,
      target: row.target_orders,
      force: request.force === true,
    });
    if (result.alreadySent) return { outcome: 'already_sent' };
    return { outcome: 'sent', unformatted: result.unformatted === true };
  } catch (error) {
    const message = getErrorMessage(error);
    logError('Rider daily batch send failed', { employee_id: row.employee_id, error: message });
    // Returned, not just logged: a bare "1 failed" count sends the admin hunting
    // through Vercel logs for a reason the server already had in hand.
    return { outcome: 'failed', error: message };
  }
}

/** Only an explicit NULL skip_reason means "send it". */
const isSendable = (row) => row.skip_reason === null;

/**
 * Tallies skip_reason across the returned rows: { reason: count }.
 *
 * Anything that is not an explicit NULL counts, including undefined. Treating
 * undefined as neither sendable nor skipped left riders out of both tallies, so
 * the counts silently stopped adding up to the number requested.
 */
function countByReason(rows) {
  const counts = {};
  for (const row of rows) {
    if (isSendable(row)) continue;
    const reason = row.skip_reason ?? 'unknown_reason';
    counts[reason] = (counts[reason] ?? 0) + 1;
  }
  return counts;
}

/**
 * Reads the exact server-side figures that a batch send would use, without
 * claiming a delivery slot or contacting Telegram.
 */
async function executeRiderDailyPreview(adminClient, settings, request) {
  const monthYear = request.notification_date.slice(0, 7);
  const employeeIds = uniqueEmployeeIds(request.employee_ids);
  const [rows, existingSendIds] = await Promise.all([
    readRiderDailyRows(adminClient, {
      monthYear, date: request.notification_date, employeeIds,
    }),
    readExistingSendEmployeeIds(adminClient, request.notification_date, 'daily_orders', employeeIds),
  ]);

  const previewRows = rows.map((row) => {
    const dailyOrders = Number(row.daily_orders ?? 0);
    const monthTotal = Number(row.month_total ?? 0);
    const targetOrders = Number(row.target_orders ?? 0);
    let status = row.skip_reason ?? 'ready';
    if (status === 'ready' && existingSendIds.has(row.employee_id)) status = 'already_sent';

    return {
      employee_id: row.employee_id,
      employee_name: row.employee_name,
      daily_orders: dailyOrders,
      month_total: monthTotal,
      target_orders: targetOrders,
      remaining_orders: Math.max(targetOrders - monthTotal, 0),
      status,
    };
  });

  const configurationIssue = !settings?.bot_token
    ? 'bot_not_configured'
    : !settings.enabled
      ? 'notifications_disabled'
      : null;
  const readyRows = previewRows.filter((row) => row.status === 'ready');

  return {
    date: request.notification_date,
    requested: employeeIds.length,
    unknown: employeeIds.length - rows.length,
    ready: readyRows.length,
    already_sent: previewRows.filter((row) => row.status === 'already_sent').length,
    zero_orders: readyRows.filter((row) => row.daily_orders === 0).length,
    can_send: configurationIssue === null,
    configuration_issue: configurationIssue,
    rows: previewRows,
  };
}

/**
 * Sends the daily message to the requested riders, on demand.
 *
 * The figures come from the database, not the request: the client says who and
 * for which day, the server works out what. That keeps the message identical to
 * the aggregation the screen renders and leaves nothing forgeable.
 *
 * The totals always span every order-capable platform, even when the grid has a
 * platform filter applied — a rider's month total is their whole month, not the
 * slice an admin happens to be looking at.
 */
async function executeRiderDailyBatch(adminClient, settings, request) {
  if (!settings?.bot_token) {
    throw new TelegramRequestError('Telegram bot token is not configured', 503);
  }
  if (!settings.enabled) {
    throw new TelegramRequestError('Telegram notifications are disabled', 409);
  }

  const monthYear = request.notification_date.slice(0, 7);
  // Deduplicated so the row count can be compared against it: the query returns one
  // row per employee, so a repeated id would otherwise show up as a rider that does
  // not exist.
  const employeeIds = uniqueEmployeeIds(request.employee_ids);

  // The query decides eligibility and returns one row per requested rider, each
  // carrying a skip_reason. Nothing is filtered out here, so no rider can vanish
  // between the request and the report.
  const rows = await readRiderDailyRows(adminClient, {
    monthYear,
    date: request.notification_date,
    employeeIds,
  });

  const sendable = rows.filter(isSendable);
  const skipped = countByReason(rows);

  const outcomes = await mapWithConcurrency(
    sendable,
    BATCH_SEND_CONCURRENCY,
    (row) => sendBatchRow(adminClient, settings, row, request),
  );

  const failures = outcomes.filter((result) => result?.outcome === 'failed');

  return {
    date: request.notification_date,
    requested: employeeIds.length,
    // Riders the query never returned at all — an id that matches no employee row.
    // Counted so the totals always add up to `requested`.
    unknown: employeeIds.length - rows.length,
    sent: outcomes.filter((result) => result?.outcome === 'sent').length,
    already_sent: outcomes.filter((result) => result?.outcome === 'already_sent').length,
    failed: failures.length,
    // One representative reason. Repeated failures almost always share a cause
    // (missing column, bad token, blocked chat), so the first is the useful one.
    failure_reason: failures[0]?.error ?? null,
    // Delivered, but Telegram refused the template's formatting so it went as
    // plain text. Surfaced rather than swallowed so the template gets repaired.
    unformatted: outcomes.filter((result) => result?.unformatted === true).length,
    // { reason: count } for every rider held back, so the UI can explain each one.
    skipped,
  };
}

async function getTelegramDashboardStats(adminClient, settings) {
  const now = new Date();
  const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);

  const [
    resTotal,
    resLinked,
    resPending,
    resLogs,
  ] = await Promise.all([
    adminClient.from('employees').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    adminClient.from('employees').select('*', { count: 'exact', head: true }).eq('status', 'active').not('telegram_chat_id', 'is', null),
    adminClient.from('telegram_rider_requests').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
    adminClient.from('telegram_notification_logs').select('*', { count: 'exact', head: true }).gte('created_at', firstDayOfMonth),
  ]);

  return {
    bot_enabled: settings?.enabled ?? false,
    bot_configured: Boolean(settings?.bot_token),
    admin_group_configured: Boolean(settings?.admin_group_id),
    total_active_employees: resTotal?.count ?? 0,
    linked_telegram_employees: resLinked?.count ?? 0,
    pending_rider_requests: resPending?.count ?? 0,
    monthly_notifications_sent: resLogs?.count ?? 0,
  };
}

/**
 * Rider requests the caller is allowed to see.
 *
 * `allowedTypes` is applied as a server-side `.in()` filter, not trimmed from the
 * result afterwards and certainly not left to the frontend: a caller with only
 * attendance rights must never receive an iban_update row in the payload at all,
 * because everything in that row — the rider, the new IBAN — is the sensitive
 * part. An empty list would mean "authorized for nothing", and the permission
 * gate has already rejected that case before we get here.
 */
export async function getRiderRequests(adminClient, statusFilter, allowedTypes) {
  if (!Array.isArray(allowedTypes) || allowedTypes.length === 0) {
    throw new TelegramRequestError('You do not have permission to use this Telegram action', 403);
  }

  let query = adminClient
    .from('telegram_rider_requests')
    .select('*')
    .in('request_type', allowedTypes);

  if (statusFilter && statusFilter !== 'all') {
    query = query.eq('status', statusFilter);
  }

  const { data, error } = await query.order('created_at', { ascending: false }).limit(50);
  if (error) {
    logError('getRiderRequests failed', { error: error.message });
    throw new TelegramRequestError('تعذر تحميل طلبات المناديب', 500);
  }
  const requests = data || [];
  if (requests.length === 0) return [];

  const employeeIds = [...new Set(requests.map((row) => row.employee_id).filter(Boolean))];
  const vehicleIds = [...new Set(requests.map((row) => row.vehicle_id).filter(Boolean))];
  const [employeesResult, vehiclesResult] = await Promise.all([
    employeeIds.length
      ? adminClient.from('employees').select('id, name, phone_number, telegram_username').in('id', employeeIds)
      : Promise.resolve({ data: [], error: null }),
    vehicleIds.length
      ? adminClient.from('vehicles').select('id, plate_number, plate_number_en').in('id', vehicleIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (employeesResult.error) {
    logError('getRiderRequests employee enrichment failed', { error: employeesResult.error.message });
  }
  if (vehiclesResult.error) {
    logError('getRiderRequests vehicle enrichment failed', { error: vehiclesResult.error.message });
  }

  const employeeById = new Map((employeesResult.data || []).map((employee) => [employee.id, employee]));
  const vehicleById = new Map((vehiclesResult.data || []).map((vehicle) => [vehicle.id, vehicle]));

  return requests.map((request) => ({
    ...request,
    employees: employeeById.get(request.employee_id) || null,
    vehicles: request.vehicle_id ? vehicleById.get(request.vehicle_id) || null : null,
  }));
}

/**
 * Returns a rider request's photo as inline image data, authorized by REQUEST ID.
 *
 * The previous implementation took a raw `file_id` from the browser and handed
 * back `https://api.telegram.org/file/bot<TOKEN>/<path>`. That leaked the bot
 * token to every client that could open an attendance photo — the token grants
 * full control of the bot, so it is a total compromise, and it travelled to the
 * browser in a plain JSON field where it would also land in logs and history.
 * It was doubly wrong because `file_id` was attacker-supplied: any file id
 * observed anywhere could be exchanged for a URL, with no check that the caller
 * was allowed to see that particular request.
 *
 * So: the caller names a request, not a file. We load the request, authorize
 * against its stored request_type, read the file id from the row, fetch the
 * bytes server-side, and return a data URI. The token never leaves the server.
 */
export async function getRiderRequestPhoto(adminClient, settings, requestId, allowedTypes, callBotImpl) {
  if (!Array.isArray(allowedTypes) || allowedTypes.length === 0) {
    throw new TelegramRequestError('You do not have permission to use this Telegram action', 403);
  }
  if (!settings?.bot_token) throw new TelegramRequestError('Bot token is not configured', 503);

  const { data: riderRequest, error } = await adminClient
    .from('telegram_rider_requests')
    .select('id, request_type, telegram_photo_file_id')
    .eq('id', requestId)
    .maybeSingle();
  if (error) throw new Error(error.message);

  // Same response for "does not exist" and "not yours to see", so this cannot be
  // used to probe which request ids exist.
  if (!riderRequest || !allowedTypes.includes(riderRequest.request_type)) {
    throw new TelegramRequestError('Request not found', 404);
  }
  if (!riderRequest.telegram_photo_file_id) {
    throw new TelegramRequestError('This request has no photo', 404);
  }

  // Fixed a pre-existing production bug here: the default fallback pointed at a
  // module that does not exist ('../telegramBotClient.js'), so this action threw
  // "Cannot find module" whenever it ran without an explicit callBotImpl — i.e.
  // every real call, since the only production call site (executeTelegramAction
  // below) never supplies one. callTelegramBotEnvelope (telegramWebhook.js) is
  // the function that actually returns the {ok, result} envelope this code reads.
  const callBot = callBotImpl ?? (await import('../telegramWebhook.js')).callTelegramBotEnvelope;
  const fileResponse = await callBot(settings.bot_token, 'getFile', {
    file_id: riderRequest.telegram_photo_file_id,
  });
  if (!fileResponse?.ok || !fileResponse?.result?.file_path) {
    throw new TelegramRequestError('Telegram photo file not found or expired', 404);
  }

  const imageResponse = await fetchTelegramFile(settings.bot_token, fileResponse.result.file_path, {
    timeoutMs: TELEGRAM_REQUEST_TIMEOUT_MS,
  });
  if (!imageResponse.ok) {
    throw new TelegramRequestError('Telegram photo could not be downloaded', 502);
  }

  const contentType = imageResponse.headers.get('content-type') || 'image/jpeg';
  const base64 = Buffer.from(await imageResponse.arrayBuffer()).toString('base64');
  return { ok: true, content_type: contentType, data_url: `data:${contentType};base64,${base64}` };
}

/**
 * The three-role management view.
 *
 * Reads nothing the caller supplied: the registry is built from server configuration
 * and the schema flag comes from the settings read. `buildTelegramManagementStatus`
 * owns the projection, so this function cannot accidentally widen the response.
 */
async function readTelegramBotRoles(adminClient, context) {
  const mappings = await adminClient.from('telegram_actor_mappings')
    .select('id', { count: 'exact', head: true })
    .eq('executive_enabled', true).eq('is_active', true);
  return buildTelegramManagementStatus({
    settings: context.storedSettings,
    registry: context.registry,
    multiBotColumnsAvailable: context.multiBotColumnsAvailable,
    executiveActorMappingConfigured: !mappings.error && (mappings.count ?? 0) > 0,
  });
}

/**
 * Tests one role's stored credential.
 *
 * The role is the only input. The credential is looked up in the registry, so there
 * is no path by which a browser can have this endpoint validate a token it supplies.
 */
function testTelegramBotRole(request, context) {
  return testTelegramBotConnection({
    role: request.role,
    registry: context.registry,
    callBot: (botToken, method, payload) => callTelegramBotEnvelope(botToken, method, payload),
  });
}

/**
 * Validates a token the operator typed, without storing it.
 *
 * Separate from saving on purpose: an operator should be able to check a credential
 * before committing it, and merging the two would mean every check wrote.
 */
function testTelegramBotToken(request) {
  return validateUnsavedTelegramToken({
    token: request.bot_token,
    callBot: (botToken, method, payload) => callTelegramBotEnvelope(botToken, method, payload),
  });
}

/**
 * Stores a bot token, and returns nothing derived from it.
 *
 * ── What makes this write-only ──────────────────────────────────────────────
 *
 * The response is built by `readTelegramBotRoles`, the same safe projection the management
 * screen already uses — so the value that was just written cannot come back, not as a
 * masked string, not as a length, not as a prefix. There is deliberately no `get_bot_token`
 * counterpart anywhere in this file.
 *
 * The column is chosen server-side from the role. The caller names a role, never a column,
 * so no request can steer a credential into a different field.
 */
async function saveTelegramBotToken(adminClient, currentSettings, request, context) {
  if (!canPersistRoleToken(request.role, context.multiBotColumnsAvailable)) {
    // Refused before the value is used for anything. The UI knows this state from
    // `get_bot_roles` and disables the form, so reaching here means an out-of-date client.
    throw new TelegramRequestError(
      'Saving this bot configuration requires the new Telegram database settings to be activated',
      409,
    );
  }
  const column = tokenColumnForRole(request.role);
  if (!column) throw new TelegramRequestError('Unknown Telegram bot role', 400);

  const updates = { [column]: request.bot_token, updated_at: new Date().toISOString() };
  const query = currentSettings?.id
    ? adminClient.from('telegram_settings').update(updates).eq('id', currentSettings.id)
    : adminClient.from('telegram_settings').insert(updates);
  // `select('id')` and nothing else. Selecting the row back would pull the credential
  // into this process for no reason, and into whatever logs an error here might reach.
  const { error } = await query.select('id').single();
  if (error) throw new Error(error.message);

  // Re-read so the returned status reflects the write, including the registry rebuild
  // that makes the role count as configured.
  const { settings: storedSettings, multiBotColumnsAvailable } =
    await readTelegramSettingsWithSchema(adminClient);
  return readTelegramBotRoles(adminClient, {
    storedSettings,
    multiBotColumnsAvailable,
    registry: buildTelegramBotRegistry({
      settings: storedSettings,
      serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY,
    }),
  });
}

/** Read-only webhook state for one role, from the stored credential. */
function readTelegramWebhook(request, context) {
  return readTelegramWebhookStatus({
    role: request.role,
    registry: context.registry,
    callBot: (botToken, method, payload) => callTelegramBotEnvelope(botToken, method, payload),
  });
}

/**
 * Stores the approved operations group.
 *
 * Gated on the migration for the same reason as the tokens: the column arrives with
 * 20260817120000. Until then the operations authorization path falls back to
 * `admin_group_id`, which the management screen reports as an inheritance rather than as
 * a configured group.
 */
export async function updateTelegramOperationsGroup(adminClient, currentSettings, request, context) {
  if (!context.multiBotColumnsAvailable) {
    throw new TelegramRequestError(
      'Saving this bot configuration requires the new Telegram database settings to be activated',
      409,
    );
  }
  if (!currentSettings?.id) {
    throw new TelegramRequestError('Save the Telegram settings before choosing a group', 409);
  }
  const { error } = await adminClient
    .from('telegram_settings')
    .update({
      operations_group_id: request.operations_group_id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', currentSettings.id);
  if (error) throw new Error(error.message);

  await writeTelegramAdminAudit(adminClient, {
    actorUserId: context.actorUserId,
    action: 'telegram_operations_group_updated',
    tableName: 'telegram_settings',
    recordId: currentSettings.id,
    meta: { configured: request.operations_group_id !== null },
  });

  const { settings: storedSettings, multiBotColumnsAvailable } =
    await readTelegramSettingsWithSchema(adminClient);
  return readTelegramBotRoles(adminClient, {
    storedSettings,
    multiBotColumnsAvailable,
    registry: buildTelegramBotRegistry({
      settings: storedSettings,
      serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY,
    }),
  });
}

/**
 * Stores the operations group's message language.
 *
 * Refused up front when the T1 migration is not applied, rather than attempted and
 * translated from a Postgres error: the caller already knows the state from
 * `get_bot_roles`, and a write that half-succeeds on a missing column is worse than
 * one that never ran. The value itself is re-validated by the schema in
 * requestValidation.js against the same three modes the CHECK constraint allows.
 */
export async function updateTelegramGroupLanguageMode(adminClient, currentSettings, request, context) {
  if (!context.multiBotColumnsAvailable) {
    throw new TelegramRequestError(
      'The Telegram multi-bot configuration has not been activated on this database yet',
      409,
    );
  }
  if (!currentSettings?.id) {
    throw new TelegramRequestError('Save the Telegram settings before choosing a group language', 409);
  }

  const { data: saved, error } = await adminClient
    .from('telegram_settings')
    .update({
      group_language_mode: request.group_language_mode,
      updated_at: new Date().toISOString(),
    })
    .eq('id', currentSettings.id)
    .select('group_language_mode')
    .single();
  if (error) throw new Error(error.message);

  await writeTelegramAdminAudit(adminClient, {
    actorUserId: context.actorUserId,
    action: 'telegram_operations_group_language_updated',
    tableName: 'telegram_settings',
    recordId: currentSettings.id,
    meta: { group_language_mode: saved?.group_language_mode ?? null },
  });

  return { group_language_mode: saved?.group_language_mode ?? null };
}

async function executeTelegramAction(adminClient, settings, request, context = {}) {
  if (request.action === 'get_settings') return publicTelegramSettings(settings);
  if (request.action === 'get_bot_roles') return readTelegramBotRoles(adminClient, context);
  if (request.action === 'test_bot_connection') return testTelegramBotRole(request, context);
  if (request.action === 'read_webhook_status') return readTelegramWebhook(request, context);
  if (request.action === 'test_bot_token') return testTelegramBotToken(request);
  if (request.action === 'save_bot_token') {
    return saveTelegramBotToken(adminClient, settings, request, context);
  }
  if (request.action === 'update_operations_group') {
    return updateTelegramOperationsGroup(adminClient, settings, request, context);
  }
  if (request.action === 'update_group_language_mode') {
    return updateTelegramGroupLanguageMode(adminClient, settings, request, context);
  }
  if (request.action === 'get_audience') return readTelegramAudience(adminClient);
  if ([
    'send_test_to_me', 'delivery_history', 'delivery_details', 'retry_delivery', 'rider_simulator',
    'actor_mapping_list', 'actor_candidate_list', 'actor_link_create', 'actor_mapping_update',
    'alert_config_get', 'alert_config_update',
  ].includes(request.action)) {
    const { executeControlCenterAction } = await import('../telegram/controlCenter.js');
    return executeControlCenterAction(adminClient, request, context);
  }
  if (request.action === 'get_telegram_dashboard_stats') {
    return getTelegramDashboardStats(adminClient, settings);
  }
  if (request.action === 'inspect_telegram_bot') {
    if (!settings?.bot_token) {
      throw new TelegramRequestError('Telegram bot token is not configured', 503);
    }
    const cleanTarget = (request.bot_username || '').replace(/^@/u, '').trim();
    if (!cleanTarget) throw new TelegramRequestError('Bot username is required', 400);

    const { callTelegramBot, TelegramWebhookError } = await import('../telegramWebhook.js');
    let chat;
    try {
      chat = await callTelegramBot(settings.bot_token, 'getChat', { chat_id: `@${cleanTarget}` });
    } catch (error) {
      if (error instanceof TelegramWebhookError) {
        throw new TelegramRequestError(`Could not find Telegram bot or chat @${cleanTarget}`, 404);
      }
      throw error;
    }
    if (!chat) {
      throw new TelegramRequestError(`Could not find Telegram bot or chat @${cleanTarget}`, 404);
    }
    return {
      id: chat.id,
      username: chat.username || cleanTarget,
      first_name: chat.first_name || chat.title || cleanTarget,
      type: chat.type,
      description: chat.description || chat.bio || null,
      active: true,
    };
  }
  if (request.action === 'get_rider_requests') {
    return getRiderRequests(adminClient, request.status, context.allowedRequestTypes);
  }
  if (request.action === 'resolve_rider_request') {
    const { resolveRiderRequest } = await import('../telegramRiderSelfService.js');
    return resolveRiderRequest(adminClient, {
      requestId: request.request_id,
      decision: request.decision,
      allowedTypes: context.allowedRequestTypes,
      resolvedBy: context.actorUserId,
      resolvedByAdminName: 'لوحة التحكم',
      botToken: settings?.bot_token,
    });
  }
  if (request.action === 'get_request_photo') {
    return getRiderRequestPhoto(adminClient, settings, request.request_id, context.allowedRequestTypes);
  }
  if (request.action === 'configure_rider_menu') {
    return configureTelegramRiderMenu({
      settings,
      webhookOrigin: resolveTelegramWebhookOrigin(),
    });
  }
  if (request.action === 'update_settings') {
    return updateTelegramSettings(adminClient, settings, request);
  }
  if (request.action === 'rider_daily_preview') {
    return executeRiderDailyPreview(adminClient, settings, request);
  }
  if (request.action === 'rider_daily_batch') {
    return executeRiderDailyBatch(adminClient, settings, request);
  }
  if (request.action === 'broadcast') {
    return executeTelegramBroadcast(adminClient, settings, request);
  }
  if (request.action === 'violation_notice_preview') {
    return executeViolationNoticePreview(adminClient, settings, request);
  }
  if (request.action === 'violation_notice_batch') {
    return executeViolationNoticeBatch(adminClient, settings, request);
  }
  if (request.action.startsWith('campaign_')) {
    const { executeTelegramCampaignAction } = await import('./telegramCampaigns.js');
    return executeTelegramCampaignAction(adminClient, settings, request, context);
  }
  if (request.action.startsWith('salary_slip_')) {
    const { executeTelegramSalarySlipAction } = await import('./telegramSalarySlips.js');
    return executeTelegramSalarySlipAction(adminClient, settings, request, context);
  }
  return sendTelegramDelivery(adminClient, settings, request);
}

/**
 * Gateway statuses mean Telegram itself (the upstream) failed. The error raised
 * for them — even a TelegramRequestError — carries Telegram's own description
 * (see postTelegramMessage), which is not ours to echo to the browser.
 */
const UPSTREAM_FAILURE_STATUSES = new Set([502, 504]);
const UPSTREAM_FAILURE_MESSAGE = 'Telegram request failed';

/**
 * Maps a thrown error to the HTTP answer.
 *
 * 4xx messages and TelegramRequestError messages are written for the caller and
 * are returned as-is, except at a gateway status (502/504): those carry
 * Telegram's own description and get a fixed message. Anything else at 5xx —
 * PostgREST text, transport failures — is answered with a fixed message too; the
 * real text goes only to the internal (token-redacted) log.
 */
export function telegramErrorResponse(error) {
  const status = (typeof error?.status === 'number' && error.status >= 400 && error.status < 600)
    ? error.status
    : (error instanceof TelegramRequestError || error instanceof TelegramWebhookError ? error.status : 500);
  if (UPSTREAM_FAILURE_STATUSES.has(status)) return { status, body: { error: UPSTREAM_FAILURE_MESSAGE } };
  const intended = error instanceof TelegramRequestError || status < 500;
  const message = intended ? getErrorMessage(error) : '';
  return { status, body: { error: message || 'Internal server error' } };
}

export async function telegramHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    const auth = await requireAuth(req, res);
    if (!auth) return;

    const validation = validateTelegramRequest(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });
    const request = validation.value;
    const authorization = request.action.startsWith('salary_slip_')
      ? await assertSalarySlipPayrollPermission(auth.callerClient, auth.user.id, request.action)
      : await assertTelegramPermission(auth.callerClient, auth.user.id, request.action);

    const adminClient = getAdminClient();
    const rateLimit = await checkRateLimit(adminClient, {
      subject: auth.user.id, action: 'telegram', limit: 300, windowSeconds: 60,
    });
    if (!rateLimit.allowed) return res.status(429).json({ error: 'Too many Telegram requests' });

    const { settings: storedSettings, multiBotColumnsAvailable } =
      await readTelegramSettingsWithSchema(adminClient);
    const settings = storedSettings && {
      ...storedSettings,
      // Preserve the legacy property consumed by the existing delivery functions,
      // but populate it through the one canonical env-first resolver.
      bot_token: resolveTelegramBotToken(TELEGRAM_BOT_ROLE_RIDER, storedSettings),
    };
    // Built from the STORED row, not from `settings` above: that copy has already had
    // `bot_token` replaced by the env-first resolution, so a registry built from it
    // would report `token_source: 'settings'` for a credential that actually lives in
    // the environment.
    const registry = buildTelegramBotRegistry({
      settings: storedSettings,
      serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY,
    });
    const canViewPayroll = ['delivery_history', 'delivery_details'].includes(request.action)
      ? await callerCanViewSalarySlipDetails(auth.callerClient, auth.user.id)
      : false;
    return res.json(await executeTelegramAction(adminClient, settings, request, {
      allowedRequestTypes: authorization?.allowedTypes ?? [],
      actorUserId: auth.user.id,
      storedSettings,
      registry,
      multiBotColumnsAvailable,
      canViewPayroll,
    }));
  } catch (error) {
    const { status, body } = telegramErrorResponse(error);
    logError('Telegram request failed', { request_id: requestId, status, error: redactTokens(getErrorMessage(error)) });
    return res.status(status).json(body);
  }
}

