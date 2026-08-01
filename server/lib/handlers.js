/**
 * Shared handler business logic for API routes.
 *
 * Each exported function is a plain async `(req, res) => void` handler that
 * contains **only** business logic (no CORS / method-check — the caller is
 * responsible for that).
 *
 * • `server/index.js` imports these directly (ESM).
 * • `api/functions/*.js` import via `createRequire` (CJS bridge).
 */

import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import {
  validateAdminRequest,
  validateAiAnalyticsRequest,
  validateAiChatRequest,
  validateGroqRequest,
  validateSalaryRequest,
  validateTelegramRequest,
} from './requestValidation.js';
import { checkRateLimit } from './rateLimit.js';
import { readRiderDailyRows } from './riderDailyRows.js';
import { readTelegramSettings } from './telegramSettings.js';
import {
  configureTelegramRiderMenu,
  resolveTelegramWebhookOrigin,
  TelegramWebhookError,
} from './telegramWebhook.js';

export { telegramRiderAlertsHandler, telegramWebhookHandler } from './telegramWebhook.js';

const require = createRequire(import.meta.url);

const {
  requireAuth, getAdminClient, getErrorMessage,
  logInfo, logError,
  GROQ_API_KEY, GROQ_BASE_URL, DEFAULT_GROQ_MODEL,
  AI_CHAT_SYSTEM_PROMPT, AI_CHAT_TOOLS, executeAiTool, callGroqChat,
} = require('../../api/_lib.js');

function beginRequest(res) {
  const requestId = randomUUID();
  res.setHeader?.('X-Request-ID', requestId);
  return requestId;
}

function requireRecordArray(data, source) {
  if (!Array.isArray(data) || data.some((item) => !item || typeof item !== 'object' || Array.isArray(item))) {
    const error = new Error(`${source} returned an invalid response`);
    error.code = 'INVALID_UPSTREAM_RESPONSE';
    throw error;
  }
  return data;
}

function requireJsonObject(data, source) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    const error = new Error(`${source} returned an invalid response`);
    error.code = 'INVALID_UPSTREAM_RESPONSE';
    throw error;
  }
  return data;
}

function requireString(value, source) {
  if (typeof value !== 'string') {
    const error = new Error(`${source} returned an invalid response`);
    error.code = 'INVALID_UPSTREAM_RESPONSE';
    throw error;
  }
  return value;
}

function classifyAiUpstreamError(error) {
  if (error?.name === 'AbortError' || error?.code === 'GROQ_TIMEOUT') {
    return { status: 504, safeMessage: 'AI service request timed out' };
  }
  if (error?.code === 'GROQ_CIRCUIT_OPEN') {
    return { status: 503, safeMessage: 'AI service temporarily unavailable' };
  }
  if (
    error?.code === 'GROQ_UPSTREAM_ERROR'
    || error?.code === 'GROQ_INVALID_RESPONSE'
    || error?.code === 'INVALID_UPSTREAM_RESPONSE'
  ) {
    return { status: 502, safeMessage: 'AI service temporarily unavailable' };
  }
  return { status: 500, safeMessage: 'Internal server error' };
}

// ─── Salary engine error classifier ──────────────────────────────────────────

function classifySalaryError(message) {
  const clientPhrases = ['Invalid month_year', 'Invalid employee_id', 'Invalid mode', 'No authorization header', 'Not authenticated', 'Method not allowed', 'Only admin/finance'];
  const isAuthz = message.includes('Only admin/finance');
  const isClient = isAuthz || clientPhrases.some(p => message.includes(p));
  if (isAuthz) return 403;
  if (isClient) return 400;
  return 500;
}

// ─── Salary Engine ────────────────────────────────────────────────────────────

async function executeEmployeeMode(adminClient, payload) {
  const { month_year, payment_method, employee_id, manual_deduction, manual_deduction_note } = payload;
  const { data, error } = await adminClient.rpc('calculate_salary_for_employee_month', {
    p_employee_id: employee_id,
    p_month_year: month_year,
    p_payment_method: payment_method || 'cash',
    p_manual_deduction: Number(manual_deduction || 0),
    p_manual_deduction_note: manual_deduction_note ?? null,
  });
  if (error) throw new Error(error.message);
  return { status: 200, data: requireRecordArray(data, 'Salary employee RPC') };
}

async function executeMonthMode(adminClient, payload) {
  const { month_year, payment_method } = payload;
  const { data, error } = await adminClient.rpc('calculate_salary_for_month', {
    p_month_year: month_year,
    p_payment_method: payment_method || 'cash',
  });
  if (error) throw new Error(error.message);
  return { status: 200, data: requireRecordArray(data, 'Salary month RPC') };
}

async function executeMonthPreviewMode(adminClient, payload) {
  const { data, error } = await adminClient.rpc('preview_salary_for_month', {
    p_month_year: payload.month_year,
  });
  if (error) throw new Error(error.message);
  return { status: 200, data: requireRecordArray(data, 'Salary preview RPC') };
}

async function executeSalaryEngineMode(adminClient, payload) {
  if (payload.mode === 'employee') return executeEmployeeMode(adminClient, payload);
  if (payload.mode === 'month') return executeMonthMode(adminClient, payload);
  if (payload.mode === 'month_preview') return executeMonthPreviewMode(adminClient, payload);

  return { status: 400, error: 'Invalid mode. Use "employee", "month", or "month_preview"' };
}

export async function salaryEngineHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const { user, callerClient } = auth;

    const { data: roleRows, error: roleError } = await callerClient
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id);
    if (roleError) throw new Error(roleError.message);

    const roles = new Set((roleRows ?? []).map(r => r.role));
    if (!roles.has('admin') && !roles.has('finance')) {
      return res.status(403).json({ error: 'Only admin/finance can run salary engine' });
    }

    const adminClient = getAdminClient();
    
    const rl = await checkRateLimit(adminClient, {
      subject: user.id, action: 'salary_engine', limit: 30, windowSeconds: 60,
    });
    if (!rl.allowed) {
      return res.status(429).json({ error: 'Too many requests. Please wait before trying again.' });
    }

    const validation = validateSalaryRequest(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });
    const payload = validation.value;

    logInfo('Salary engine request accepted', { request_id: requestId, user_id: user.id, mode: payload.mode, month_year: payload.month_year });

    const result = await executeSalaryEngineMode(adminClient, payload);
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.json({ data: result.data });
  } catch (err) {
    const message = getErrorMessage(err);
    logError('Salary engine failed', { request_id: requestId, error: message });
    const status = classifySalaryError(message);
    const safeMessage = status === 500 ? 'Internal server error' : message;
    return res.status(status).json({ error: safeMessage });
  }
}

// ─── Telegram ────────────────────────────────────────────────────────────────

const TELEGRAM_PERMISSION_BY_ACTION = {
  get_settings: ['settings', 'can_view'],
  get_audience: ['settings', 'can_view'],
  configure_rider_menu: ['settings', 'can_edit'],
  update_settings: ['settings', 'can_edit'],
  settings_test: ['settings', 'can_edit'],
  broadcast: ['settings', 'can_edit'],
  employee_test: ['employees', 'can_edit'],
  rider_daily_preview: ['orders', 'can_edit'],
  rider_daily_batch: ['orders', 'can_edit'],
};

// States the day explicitly instead of saying "today". Sending is on demand and
// order entry is manual, so the message may go out the same evening or a day
// later — "اليوم" would only sometimes be true, a dated line always is.
const DEFAULT_RIDER_TEMPLATE = `📦 *تحديث الطلبات — يوم {DATE}*
تم تسجيل *{DAILY_ORDERS} طلب* في حسابك.
📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*
🎯 التارجت: *{TARGET} طلب*
⏳ المتبقي للوصول للتارجت: *{REMAINING} طلب*`;

class TelegramRequestError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'TelegramRequestError';
    this.status = status;
  }
}

async function assertTelegramPermission(callerClient, userId, action) {
  const [permissionKey, permissionField] = TELEGRAM_PERMISSION_BY_ACTION[action];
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
}

function publicTelegramSettings(settings) {
  return {
    admin_group_id: settings?.admin_group_id ?? null,
    rider_message_template: settings?.rider_message_template ?? DEFAULT_RIDER_TEMPLATE,
    enabled: settings?.enabled ?? true,
    bot_token_configured: Boolean(settings?.bot_token),
  };
}

async function updateTelegramSettings(adminClient, currentSettings, request) {
  const updates = {
    admin_group_id: request.admin_group_id,
    rider_message_template: request.rider_message_template,
    enabled: request.enabled,
    updated_at: new Date().toISOString(),
  };
  if (request.bot_token !== undefined) updates.bot_token = request.bot_token;

  const query = currentSettings?.id
    ? adminClient.from('telegram_settings').update(updates).eq('id', currentSettings.id)
    : adminClient.from('telegram_settings').insert(updates);
  const { data: savedSettings, error } = await query.select().single();
  if (error) throw new Error(error.message);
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
const stripTelegramMarkdown = (value) => String(value).replace(/[_*`[\]]/gu, '');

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
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: delivery.chatId,
        text: delivery.text,
        ...(parseMode ? { parse_mode: parseMode } : {}),
      }),
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new TelegramRequestError('Telegram service is unavailable', 502);
    }
    throw error;
  }

  const payload = await response.json();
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
async function postTelegramMessage(botToken, delivery) {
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
    if (error.code === UNIQUE_VIOLATION) return reclaimStaleDailySend(adminClient, delivery);
    throw new Error(error.message);
  }
  return data.id;
}

// A run killed mid-flight (serverless timeout, crash) leaves its claim 'pending'.
// 'pending' sits inside the unique index, so without this the rider would be
// blocked for the rest of the day and never receive the message at all.
const STALE_CLAIM_MS = 10 * 60 * 1000;

async function reclaimStaleDailySend(adminClient, delivery) {
  const { data: existing, error } = await adminClient
    .from('telegram_notification_logs')
    .select('id, status, created_at')
    .eq('employee_id', delivery.employeeId)
    .eq('notification_date', delivery.notificationDate)
    .eq('message_type', delivery.messageType)
    .in('status', ['pending', 'sent'])
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!existing || existing.status !== 'pending') return null;

  const age = Date.now() - new Date(existing.created_at).getTime();
  if (age < STALE_CLAIM_MS) return null;

  // Re-stamp so two recovering runs cannot both consider it stale.
  const { data: retaken, error: retakeError } = await adminClient
    .from('telegram_notification_logs')
    .update({ created_at: new Date().toISOString() })
    .eq('id', existing.id)
    .eq('status', 'pending')
    .lt('created_at', new Date(Date.now() - STALE_CLAIM_MS).toISOString())
    .select('id')
    .maybeSingle();
  if (retakeError) throw new Error(retakeError.message);
  return retaken?.id ?? null;
}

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
    if (!(error instanceof TelegramRequestError)) throw error;
    // 'failed' drops the row out of the unique index, so a retry can claim again.
    await settleDailySend(adminClient, claimId, 'failed', error.message);
    throw error;
  }
}

async function sendTelegramDelivery(adminClient, settings, request) {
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
const BATCH_SEND_CONCURRENCY = 5;

async function mapWithConcurrency(items, limit, worker) {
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

async function readExistingDailySendEmployeeIds(adminClient, date, employeeIds) {
  const chunks = [];
  for (let index = 0; index < employeeIds.length; index += TELEGRAM_LOG_LOOKUP_CHUNK) {
    chunks.push(employeeIds.slice(index, index + TELEGRAM_LOG_LOOKUP_CHUNK));
  }

  // Keep each PostgREST `in` filter comfortably below URL limits. The maximum
  // batch is 2,000 riders, so a single filter containing every UUID is too large.
  const pages = await mapWithConcurrency(chunks, BATCH_SEND_CONCURRENCY, async (chunk) => {
    const { data, error } = await adminClient
      .from('telegram_notification_logs')
      .select('employee_id')
      .eq('notification_date', date)
      .eq('message_type', 'daily_orders')
      .in('status', ['pending', 'sent'])
      .in('employee_id', chunk);
    if (error) throw new Error(error.message);
    return Array.isArray(data) ? data : [];
  });

  return new Set(pages.flat().map((row) => row.employee_id));
}

const TELEGRAM_AUDIENCE_PAGE_SIZE = 500;
const TELEGRAM_AUDIENCE_SELECT = [
  'id',
  'name',
  'status',
  'telegram_chat_id',
  'telegram_username',
  'telegram_notifications_enabled',
  'telegram_first_used_at',
  'telegram_last_used_at',
  'telegram_usage_count',
  'telegram_last_action',
].join(', ');

async function readTelegramAudienceRows(adminClient, employeeIds) {
  const requestedIds = employeeIds ? uniqueEmployeeIds(employeeIds) : null;
  const chunks = requestedIds
    ? Array.from(
      { length: Math.ceil(requestedIds.length / TELEGRAM_LOG_LOOKUP_CHUNK) },
      (_, index) => requestedIds.slice(
        index * TELEGRAM_LOG_LOOKUP_CHUNK,
        (index + 1) * TELEGRAM_LOG_LOOKUP_CHUNK,
      ),
    )
    : [null];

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

function isTelegramAudienceEligible(employee) {
  return Boolean(employee.telegram_chat_id)
    && employee.telegram_notifications_enabled !== false
    && employee.status !== 'inactive'
    && employee.status !== 'ended';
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

const uniqueEmployeeIds = (employeeIds) => [...new Set(employeeIds)];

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
    readExistingDailySendEmployeeIds(adminClient, request.notification_date, employeeIds),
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

async function executeTelegramAction(adminClient, settings, request) {
  if (request.action === 'get_settings') return publicTelegramSettings(settings);
  if (request.action === 'get_audience') return readTelegramAudience(adminClient);
  if (request.action === 'configure_rider_menu') {
    return configureTelegramRiderMenu({
      botToken: settings?.bot_token,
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
  return sendTelegramDelivery(adminClient, settings, request);
}

export async function telegramHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    const auth = await requireAuth(req, res);
    if (!auth) return;

    const validation = validateTelegramRequest(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });
    const request = validation.value;
    await assertTelegramPermission(auth.callerClient, auth.user.id, request.action);

    const adminClient = getAdminClient();
    const rateLimit = await checkRateLimit(adminClient, {
      subject: auth.user.id, action: 'telegram', limit: 300, windowSeconds: 60,
    });
    if (!rateLimit.allowed) return res.status(429).json({ error: 'Too many Telegram requests' });

    const settings = await readTelegramSettings(adminClient);
    return res.json(await executeTelegramAction(adminClient, settings, request));
  } catch (error) {
    const message = getErrorMessage(error);
    const status = error instanceof TelegramRequestError || error instanceof TelegramWebhookError
      ? error.status
      : 500;
    logError('Telegram request failed', { request_id: requestId, status, error: message });
    return res.status(status).json({ error: status === 500 ? 'Internal server error' : message });
  }
}

// ─── Admin Update User ────────────────────────────────────────────────────────

async function handleCreateUser(supabaseAdmin, { email, password, name, role }) {
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  const normalizedName = String(name ?? '').trim();

  let createdUserId = null;
  try {
    const { data: createdUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: normalizedEmail, password, email_confirm: true,
      user_metadata: { name: normalizedName },
    });
    if (createError) throw createError;
    createdUserId = createdUser.user?.id ?? null;
    if (!createdUserId) throw new Error('User creation returned no user id');

    const { error: profileError } = await supabaseAdmin.from('profiles')
      .update({ email: normalizedEmail, name: normalizedName, is_active: true })
      .eq('id', createdUserId);
    if (profileError) throw profileError;

    await supabaseAdmin.from('user_roles').delete().eq('user_id', createdUserId);
    const { error: insertRoleError } = await supabaseAdmin.from('user_roles')
      .insert({ user_id: createdUserId, role });
    if (insertRoleError) throw insertRoleError;
  } catch (err) {
    if (createdUserId) {
      await supabaseAdmin.auth.admin.deleteUser(createdUserId)
        .catch(e => logError('Failed to cleanup partially created user', { error: e.message }));
    }
    throw err;
  }
  return { success: true, user_id: createdUserId };
}

async function handleDeleteUser(supabaseAdmin, user_id, callerId) {
  if (user_id === callerId) throw new Error('You cannot delete your own account');
  const { error } = await supabaseAdmin.auth.admin.deleteUser(user_id);
  if (error) throw error;
  return { success: true };
}

async function handleRevokeSession(supabaseAdmin, user_id) {
  const { error } = await supabaseAdmin.auth.admin.signOut(user_id, 'global');
  if (error) throw error;
  return { success: true };
}

async function handleUpdatePassword(supabaseAdmin, user_id, password) {
  const { error } = await supabaseAdmin.auth.admin.updateUserById(user_id, { password });
  if (error) throw error;
  return { success: true };
}

async function updateAuthLayer(supabaseAdmin, user_id, { email, password }) {
  const authUpdates = {};
  if (email !== undefined) authUpdates.email = email.toLowerCase().trim();
  if (password !== undefined && password.trim() !== '') authUpdates.password = password;
  
  if (Object.keys(authUpdates).length === 0) return;

  if (authUpdates.email) authUpdates.email_confirm = true;
  const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(user_id, authUpdates);
  if (authError) throw authError;
}

async function updateProfileLayer(supabaseAdmin, user_id, { email, name, is_active }) {
  const profileUpdates = {};
  if (name !== undefined) profileUpdates.name = name.trim();
  if (email !== undefined) profileUpdates.email = email.toLowerCase().trim();
  if (is_active !== undefined) profileUpdates.is_active = is_active;

  if (Object.keys(profileUpdates).length === 0) return;

  const { error: profileError } = await supabaseAdmin.from('profiles')
    .update(profileUpdates)
    .eq('id', user_id);
  if (profileError) throw profileError;
}

async function updateRoleLayer(supabaseAdmin, user_id, role) {
  if (role === undefined) return;
  const { data: updatedRows, error: roleError } = await supabaseAdmin.from('user_roles')
    .update({ role })
    .eq('user_id', user_id)
    .select('id');
  if (roleError) throw roleError;
  if (updatedRows?.length) return;

  const { error: insertRoleError } = await supabaseAdmin.from('user_roles')
    .insert({ user_id, role });
  if (insertRoleError) throw insertRoleError;
}

async function handleUpdateUser(supabaseAdmin, user_id, { email, password, name, role, is_active }) {
  await updateAuthLayer(supabaseAdmin, user_id, { email, password });
  await updateProfileLayer(supabaseAdmin, user_id, { email, name, is_active });
  await updateRoleLayer(supabaseAdmin, user_id, role);
  return { success: true };
}

async function dispatchAction(supabaseAdmin, normalizedAction, { user_id, password, email, name, role, is_active }, callerId) {
  if (normalizedAction === 'create_user') return handleCreateUser(supabaseAdmin, { email, password, name, role });
  if (normalizedAction === 'update_user') return handleUpdateUser(supabaseAdmin, user_id, { email, password, name, role, is_active });
  if (normalizedAction === 'delete_user') return handleDeleteUser(supabaseAdmin, user_id, callerId);
  if (normalizedAction === 'revoke_session') return handleRevokeSession(supabaseAdmin, user_id);
  if (normalizedAction === 'update_password') return handleUpdatePassword(supabaseAdmin, user_id, password);
  throw new Error('Unsupported action');
}

function classifyAdminError(message) {
  const clientPhrases = ['Invalid', 'required', 'must be', 'cannot delete', 'email is required', 'password is required', 'name is required', 'action is required'];
  const isClient = clientPhrases.some(p => message.toLowerCase().includes(p.toLowerCase()));
  const isAuthError = message.includes('Only admins') || message.includes('Not authenticated');
  if (isAuthError) return { status: 403, safeMessage: message };
  if (isClient) return { status: 400, safeMessage: message };
  return { status: 500, safeMessage: 'Internal server error' };
}

// Returns the caller's user-management access level:
//   { allowed, isAdmin }
// A true `admin` can manage everyone; a non-admin with delegated
// `settings.can_edit` can manage regular users only (see assertDelegateAllowed).
async function resolveUserManagementAccess(callerClient, callerUserId) {
  const { data: roleRows, error: roleError } = await callerClient
    .from('user_roles')
    .select('role')
    .eq('user_id', callerUserId);
  if (roleError) throw new Error(roleError.message);

  const callerRoles = new Set((roleRows ?? []).map(r => r.role));
  if (callerRoles.has('admin')) return { allowed: true, isAdmin: true };

  // Delegated access: a non-admin can be granted "settings" edit permission via the
  // permissions matrix (user_permissions), which unlocks regular-user management.
  const { data: settingsPerm, error: settingsPermError } = await callerClient
    .from('user_permissions')
    .select('can_edit')
    .eq('user_id', callerUserId)
    .eq('permission_key', 'settings')
    .maybeSingle();
  if (settingsPermError) throw new Error(settingsPermError.message);
  return { allowed: Boolean(settingsPerm?.can_edit), isAdmin: false };
}

// Guardrail: a delegated (non-admin) user manager must NOT be able to grant the
// admin role or touch an existing admin account — otherwise "settings" delegation
// silently becomes full admin (privilege escalation / account takeover).
async function assertDelegateAllowed(supabaseAdmin, action, { user_id, role }) {
  // Cannot create or assign the admin role.
  if ((action === 'create_user' || action === 'update_user') && role === 'admin') {
    throw new Error('Only admins can assign the admin role');
  }
  // Cannot modify/delete/reset an account that is itself an admin.
  const targetsExistingUser = ['update_user', 'update_password', 'delete_user', 'revoke_session'].includes(action);
  if (targetsExistingUser && user_id) {
    const { data: targetRoles, error } = await supabaseAdmin
      .from('user_roles')
      .select('role')
      .eq('user_id', user_id);
    if (error) throw new Error(error.message);
    if ((targetRoles ?? []).some(r => r.role === 'admin')) {
      throw new Error('Only admins can modify an admin account');
    }
  }
}

export async function adminUpdateUserHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const { user: callerUser, callerClient } = auth;

    const access = await resolveUserManagementAccess(callerClient, callerUser.id);
    if (!access.allowed) {
      return res.status(403).json({ error: 'Only admins or users with settings management access can update users' });
    }

    const supabaseAdmin = getAdminClient();

    const rl = await checkRateLimit(supabaseAdmin, {
      subject: callerUser.id, action: 'admin_update_user', limit: 30, windowSeconds: 60,
    });
    if (!rl.allowed) {
      return res.status(429).json({ error: 'Too many requests. Please wait before trying again.' });
    }

    const validation = validateAdminRequest(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });
    const { user_id, password, email, name, role, is_active, action: normalizedAction } = validation.value;

    // Delegated (non-admin) managers may only manage regular users — never grant
    // the admin role or modify an admin account (prevents privilege escalation).
    if (!access.isAdmin) {
      await assertDelegateAllowed(supabaseAdmin, normalizedAction, { user_id, role });
    }

    logInfo('Admin update user request', { request_id: requestId, admin_user_id: callerUser.id, action: normalizedAction });

    const result = await dispatchAction(supabaseAdmin, normalizedAction, { user_id, password, email, name, role, is_active }, callerUser.id);
    return res.json(result);
  } catch (err) {
    const message = getErrorMessage(err);
    logError('Admin update user failed', { request_id: requestId, error: message });
    const { status, safeMessage } = classifyAdminError(message);
    return res.status(status).json({ error: safeMessage });
  }
}

// ─── Groq Chat ────────────────────────────────────────────────────────────────

export async function groqChatHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    if (!GROQ_API_KEY) {
      logError('GROQ_API_KEY not configured', { request_id: requestId });
      return res.status(500).json({ error: 'AI service is not configured on the server' });
    }

    const auth = await requireAuth(req, res);
    if (!auth) return;
    const { user: callerUser, callerClient } = auth;

    const { data: roleRows, error: roleError } = await callerClient
      .from('user_roles')
      .select('role')
      .eq('user_id', callerUser.id);
    if (roleError) throw new Error(roleError.message);
    const roles = new Set((roleRows ?? []).map(r => r.role));
    if (!roles.has('admin') && !roles.has('operations')) {
      return res.status(403).json({ error: 'Only admin/operations can access groq-chat directly' });
    }

    const adminClient = getAdminClient();
    const rl = await checkRateLimit(adminClient, {
      subject: callerUser.id, action: 'groq_chat', limit: 15, windowSeconds: 60,
    });
    if (!rl.allowed) {
      return res.status(429).json({ error: 'Too many requests. Please wait before trying again.' });
    }

    const validation = validateGroqRequest(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });
    const { messages, model, temperature, max_tokens } = validation.value;

    logInfo('groq-chat request accepted', { request_id: requestId, user_id: callerUser.id, message_count: messages.length });

    const responseMessage = await callGroqChat(
      GROQ_API_KEY,
      GROQ_BASE_URL,
      messages,
      null,
      typeof model === 'string' ? model : DEFAULT_GROQ_MODEL,
      {
        temperature: typeof temperature === 'number' ? temperature : 0.7,
        maxTokens: typeof max_tokens === 'number' ? max_tokens : 1024,
        requestId,
      },
    );
    return res.json({
      message: requireString(responseMessage.content, 'Groq chat completion'),
    });
  } catch (err) {
    const message = getErrorMessage(err);
    logError('groq-chat unhandled error', { request_id: requestId, error: message });
    const { status, safeMessage } = classifyAiUpstreamError(err);
    return res.status(status).json({ error: safeMessage });
  }
}

// ─── AI Chat ──────────────────────────────────────────────────────────────────

async function handleAiToolCalls(
  responseMessage,
  conversation,
  callerClient,
  userRole,
  requestId,
) {
  if (!responseMessage.tool_calls?.length) {
    return requireString(responseMessage.content, 'Groq chat completion');
  }

  conversation.push(responseMessage);

  for (const toolCall of responseMessage.tool_calls) {
    let fnArgs = {};
    try { fnArgs = JSON.parse(toolCall.function.arguments || '{}'); } catch { fnArgs = {}; }

    let result = {};
    try {
      result = await executeAiTool(callerClient, userRole, toolCall.function.name, fnArgs);
    } catch (e) {
      result = { error: `Tool error: ${e.message}` };
    }

    conversation.push({ role: 'tool', tool_call_id: toolCall.id, content: JSON.stringify(result) });
  }

  const finalResponse = await callGroqChat(
    GROQ_API_KEY,
    GROQ_BASE_URL,
    conversation,
    null,
    DEFAULT_GROQ_MODEL,
    { requestId },
  );
  return requireString(finalResponse.content, 'Groq final tool completion');
}

export async function aiChatHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    if (!GROQ_API_KEY) {
      return res.status(500).json({ error: 'GROQ_API_KEY not configured' });
    }

    const auth = await requireAuth(req, res);
    if (!auth) return;
    const { user: callerUser, callerClient } = auth;

    const adminClient = getAdminClient();
    const rl = await checkRateLimit(adminClient, {
      subject: callerUser.id, action: 'ai_chat', limit: 15, windowSeconds: 60,
    });
    if (!rl.allowed) {
      return res.status(429).json({ error: 'Too many requests. Please wait before trying again.' });
    }

    // Fail-closed: default to most restrictive role so sensitive tools stay gated.
    let userRole = 'viewer';
    try {
      const { data: role } = await callerClient.rpc('get_my_role');
      if (typeof role === 'string' && role.length > 0) userRole = role;
    } catch (e) {
      logError('[ai-chat] get_my_role failed; defaulting to viewer', { request_id: requestId, error: e?.message });
    }

    const validation = validateAiChatRequest(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });
    const { messages: clientMessages } = validation.value;

    // Second layer behind the schema: pin the role explicitly so the server's
    // system prompt can never be displaced, and a fabricated tool result can
    // never enter the conversation, even if the schema is later loosened.
    const conversation = [
      { role: 'system', content: AI_CHAT_SYSTEM_PROMPT },
      ...clientMessages.map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      })),
    ];

    const responseMessage = await callGroqChat(
      GROQ_API_KEY,
      GROQ_BASE_URL,
      conversation,
      AI_CHAT_TOOLS,
      DEFAULT_GROQ_MODEL,
      { requestId },
    );
    const finalContent = await handleAiToolCalls(
      responseMessage,
      conversation,
      callerClient,
      userRole,
      requestId,
    );
    
    return res.json({ message: finalContent });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    logError('[ai-chat] error', { request_id: requestId, error: message });
    const { status, safeMessage } = classifyAiUpstreamError(e);
    return res.status(status).json({ error: safeMessage });
  }
}

async function callAiAnalyticsBackend(path, payload, requestId) {
  const backendUrl = process.env.AI_BACKEND_URL;
  const internalKey = process.env.AI_INTERNAL_KEY;
  if (!backendUrl || !internalKey) throw new Error('AI analytics backend is not configured');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30_000);
  try {
    return await fetch(`${backendUrl.replace(/\/$/, '')}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Key': internalKey,
        'X-Request-ID': requestId,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function canUseAiAnalytics(callerClient) {
  const { data: allowed, error } = await callerClient.rpc('has_permission', {
    p_resource: 'ai_analytics',
    p_action: 'view',
  });
  if (error) throw new Error(error.message);
  return Boolean(allowed);
}

async function sendAiAnalyticsResponse(res, requestId, path, payload) {
  const upstreamResponse = await callAiAnalyticsBackend(path, payload, requestId);
  if (upstreamResponse.ok) {
    const data = requireJsonObject(await upstreamResponse.json(), 'AI analytics service');
    return res.json(data);
  }

  logError('AI analytics upstream failed', { request_id: requestId, status: upstreamResponse.status });
  const status = upstreamResponse.status < 500 ? upstreamResponse.status : 502;
  return res.status(status).json({ error: 'AI analytics service temporarily unavailable' });
}

export async function aiAnalyticsHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const { user, callerClient } = auth;
    if (!await canUseAiAnalytics(callerClient)) {
      return res.status(403).json({ error: 'AI analytics permission required' });
    }

    const adminClient = getAdminClient();
    const rateLimitResult = await checkRateLimit(adminClient, {
      subject: user.id, action: 'ai_analytics', limit: 30, windowSeconds: 60,
    });
    if (!rateLimitResult.allowed) {
      return res.status(429).json({ error: 'Too many requests. Please wait before trying again.' });
    }

    const validation = validateAiAnalyticsRequest(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });
    const analyticsRequest = validation.value;

    return sendAiAnalyticsResponse(
      res,
      requestId,
      analyticsRequest.path,
      analyticsRequest.payload,
    );
  } catch (error) {
    const message = getErrorMessage(error);
    logError('AI analytics request failed', { request_id: requestId, error: message });
    const status = error?.name === 'AbortError' ? 504 : 500;
    return res.status(status).json({ error: status === 504 ? 'AI analytics request timed out' : 'Internal server error' });
  }
}
