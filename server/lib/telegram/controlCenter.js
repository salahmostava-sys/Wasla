import { createTelegramLinkChallenge, validateExecutiveDomains } from './actors.js';
import {
  beginTelegramDeliveryAttempt,
  createTelegramDelivery,
  isTelegramDeliveryRetrySafe,
  SALARY_CATEGORIES,
  settleTelegramDeliveryAttempt,
} from './delivery.js';
import { findBotByRole } from './core/botRegistry.js';
import { riderKeyboard } from './core/riderMenu.js';
import { menuText } from './rider/orders.js';
import { callTelegramBotEnvelope, isAmbiguousTelegramError } from './core/client.js';
import { simulateRider } from './simulator.js';
import { writeTelegramAdminAudit } from './audit.js';

const TEST_COPY = Object.freeze({
  generic: {
    ar: 'رسالة تجريبية آمنة من مركز تحكم تليجرام في وصلة.',
    en: 'Safe test message from Wasla Telegram Control Center.',
  },
  campaign_preview: {
    ar: 'معاينة حملة تجريبية — لن تُحدّث هذه الرسالة أي بيانات.',
    en: 'Test campaign preview — this message will not update any data.',
  },
  operations_alert: {
    ar: 'تنبيه عمليات تجريبي — لا يتطلب أي إجراء.',
    en: 'Test operations alert — no action is required.',
  },
  executive_summary: {
    ar: 'ملخص تنفيذي تجريبي — لا يحتوي على بيانات تشغيلية.',
    en: 'Test executive summary — no operational data is included.',
  },
});

function safeErrorCode(error) {
  const raw = String(error?.code ?? error?.name ?? 'telegram_rejected').toLowerCase();
  return raw.replace(/[^a-z0-9_]/gu, '_').slice(0, 80) || 'telegram_rejected';
}

/**
 * The sent message's id, or a throw when Telegram refused it.
 *
 * callTelegramBotEnvelope does not throw on a rejection — it returns the
 * envelope with ok:false — so a send must be checked before it is settled as
 * sent. The id lives at envelope.result.message_id, not on the envelope.
 */
function sentMessageId(envelope) {
  if (envelope?.ok !== true) {
    const telegramCode = Number.isInteger(envelope?.error_code) ? `_${envelope.error_code}` : '';
    throw Object.assign(new Error('Telegram rejected the message'), {
      status: 502, code: `telegram_rejected${telegramCode}`,
    });
  }
  return envelope.result?.message_id ?? null;
}

function redactDeliveryRowIfNeeded(row, canViewPayroll) {
  if (canViewPayroll || !SALARY_CATEGORIES.has(row.message_category)) return row;
  return {
    ...row,
    employee_id: null,
    salary_slip_delivery_id: null,
    safe_preview_text: row.message_category === 'payroll_summary' ? 'Payroll summary' : 'Salary slip',
  };
}

const SALARY_CATEGORY_LIST = `(${[...SALARY_CATEGORIES].join(',')})`;

function assertDeliveryFilterAccess(request, canViewPayroll) {
  if (!canViewPayroll && request.salary_slip_delivery_id) {
    throw Object.assign(new Error('Payroll permission is required to filter salary-slip deliveries'), { status: 403 });
  }
}

function filterDeliveryKind(query, request) {
  if (request.bot_role) query = query.eq('bot_role', request.bot_role);
  if (request.status) query = query.eq('status', request.status);
  if (request.category) query = query.eq('message_category', request.category);
  return query;
}

function filterDeliveryEmployee(query, request, canViewPayroll) {
  if (request.employee_id) {
    query = query.eq('employee_id', request.employee_id);
    // Prevent redaction oracle: non-payroll callers filtering by employee_id must never see salary rows.
    if (!canViewPayroll) query = query.not('message_category', 'in', SALARY_CATEGORY_LIST);
  }
  return query;
}

function filterDeliverySource(query, request) {
  if (request.campaign_id) query = query.eq('campaign_id', request.campaign_id);
  if (request.salary_slip_delivery_id) query = query.eq('salary_slip_delivery_id', request.salary_slip_delivery_id);
  if (request.locale) query = query.eq('locale', request.locale);
  return query;
}

function filterDeliveryDates(query, request) {
  if (request.from) query = query.gte('created_at', `${request.from}T00:00:00+03:00`);
  if (request.to) query = query.lte('created_at', `${request.to}T23:59:59.999+03:00`);
  return query;
}

function deliveryPage(result, request, canViewPayroll) {
  if (result.error) throw new Error(result.error.message);
  const rows = (result.data ?? []).map((row) => redactDeliveryRowIfNeeded(row, canViewPayroll));
  return { rows, page: request.page, page_size: request.page_size, total: result.count ?? rows.length };
}

export async function readDeliveryHistory(adminClient, request, { canViewPayroll = false } = {}) {
  assertDeliveryFilterAccess(request, canViewPayroll);
  if (!canViewPayroll && request.category && SALARY_CATEGORIES.has(request.category)) {
    return { rows: [], page: request.page, page_size: request.page_size, total: 0 };
  }
  const start = (request.page - 1) * request.page_size;
  let query = adminClient.from('telegram_delivery_log').select(
    'id, bot_role, recipient_type, employee_id, campaign_id, salary_slip_delivery_id, request_id, message_category, delivery_source, locale, safe_preview_text, document_type, telegram_message_id, status, attempt_count, last_error_code, created_at, sent_at, failed_at',
    { count: 'exact' },
  );
  query = filterDeliveryKind(query, request);
  query = filterDeliveryEmployee(query, request, canViewPayroll);
  query = filterDeliverySource(query, request);
  query = filterDeliveryDates(query, request);
  const result = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(start, start + request.page_size - 1);
  return deliveryPage(result, request, canViewPayroll);
}

export async function readDeliveryDetails(adminClient, request, { canViewPayroll = false } = {}) {
  const [delivery, attempts] = await Promise.all([
    adminClient.from('telegram_delivery_log').select(
      'id, bot_role, recipient_type, employee_id, campaign_id, salary_slip_delivery_id, request_id, message_category, delivery_source, locale, safe_preview_text, document_type, telegram_message_id, status, attempt_count, last_error_code, created_at, sent_at, failed_at',
    ).eq('id', request.delivery_id).maybeSingle(),
    adminClient.from('telegram_delivery_attempts').select(
      'attempt_no, status, telegram_message_id, error_code, started_at, completed_at',
    ).eq('delivery_id', request.delivery_id).order('attempt_no'),
  ]);
  if (delivery.error) throw new Error(delivery.error.message);
  if (attempts.error) throw new Error(attempts.error.message);
  if (!delivery.data) throw Object.assign(new Error('Delivery not found'), { status: 404 });
  const row = redactDeliveryRowIfNeeded(delivery.data, canViewPayroll);
  return { delivery: row, attempts: attempts.data ?? [] };
}

async function mappedTarget(adminClient, userId, role) {
  const result = await adminClient.from('telegram_actor_mappings')
    .select('telegram_user_id, operations_enabled, executive_enabled, is_active, verified_at')
    .eq('user_id', userId).eq('is_active', true).maybeSingle();
  if (result.error) throw new Error(result.error.message);
  const mapping = result.data;
  if (!mapping?.verified_at || (role === 'operations' && !mapping.operations_enabled)
      || (role === 'executive' && !mapping.executive_enabled)) {
    const error = new Error('Your Wasla user is not linked to this Telegram bot role');
    error.status = 409;
    throw error;
  }
  return String(mapping.telegram_user_id);
}

async function sendTracked(adminClient, { registry, actorUserId, role, category, text, locale, replyMarkup }) {
  const chatId = await mappedTarget(adminClient, actorUserId, role);
  const bot = findBotByRole(registry, role);
  if (!bot?.token) {
    const error = new Error(`${role} Telegram bot is not configured`);
    error.status = 503;
    throw error;
  }
  const created = await createTelegramDelivery(adminClient, {
    botRole: role, recipientType: 'wasla_user', telegramChatId: chatId,
    category, source: 'test', locale, text,
    idempotencyKey: `test:${actorUserId}:${role}:${category}:${Date.now()}`,
    metadata: { test: true, actor_user_id: actorUserId },
  });
  const attempt = await beginTelegramDeliveryAttempt(adminClient, created.delivery.id);
  try {
    const sent = await callTelegramBotEnvelope(bot.token, 'sendMessage', {
      chat_id: chatId, text, ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
    const messageId = sentMessageId(sent);
    await settleTelegramDeliveryAttempt(adminClient, created.delivery.id, attempt, {
      status: 'sent', telegramMessageId: messageId,
    });
    return { success: true, delivery_id: created.delivery.id, messageId };
  } catch (error) {
    await settleTelegramDeliveryAttempt(adminClient, created.delivery.id, attempt, {
      status: 'failed', errorCode: safeErrorCode(error),
    });
    throw error;
  }
}

export async function sendTestToMe(adminClient, request, context) {
  const role = request.message_type === 'operations_alert' ? 'operations'
    : request.message_type === 'executive_summary' ? 'executive' : 'rider';
  const text = request.message_type === 'rider_menu'
    ? menuText(request.locale === 'en' ? 'Test user' : 'مستخدم تجريبي', request.locale)
    : TEST_COPY[request.message_type][request.locale];
  return sendTracked(adminClient, {
    ...context, role, category: request.message_type, text, locale: request.locale,
    replyMarkup: request.message_type === 'rider_menu' ? riderKeyboard(request.locale) : null,
  });
}

async function readRetryableDelivery(adminClient, request) {
  const found = await adminClient.from('telegram_delivery_log').select('*').eq('id', request.delivery_id).maybeSingle();
  if (found.error) throw new Error(found.error.message);
  if (!isTelegramDeliveryRetrySafe(found.data)) {
    const error = new Error('This delivery is not safe to retry');
    error.status = 409;
    throw error;
  }
  if (!found.data.safe_preview_text || String(found.data.safe_preview_text).endsWith('…')) {
    throw Object.assign(new Error('Truncated delivery preview cannot be safely retried'), { status: 409 });
  }
  return found;
}

async function claimRetry(adminClient, found) {
  // Atomically claim the failed delivery to prevent concurrent double-sends.
  const logTable = adminClient.from('telegram_delivery_log');
  if (typeof logTable?.update === 'function') {
    const claimed = await logTable
      .update({ status: 'sending' })
      .eq('id', found.data.id)
      .eq('status', 'failed')
      .select('id')
      .maybeSingle();
    if (claimed.error) throw new Error(claimed.error.message);
    if (!claimed.data) {
      throw Object.assign(new Error('This delivery is already being retried'), { status: 409 });
    }
  }
}

export async function retryDelivery(adminClient, request, context) {
  const found = await readRetryableDelivery(adminClient, request);
  const bot = findBotByRole(context.registry, found.data.bot_role);
  if (!bot?.token || !found.data.telegram_chat_id) throw Object.assign(new Error('Delivery target is unavailable'), { status: 409 });

  await claimRetry(adminClient, found);

  await writeTelegramAdminAudit(adminClient, {
    actorUserId: context.actorUserId,
    action: 'telegram_delivery_retry_invoked',
    tableName: 'telegram_delivery_log',
    recordId: found.data.id,
    meta: {
      bot_role: found.data.bot_role,
      delivery_source: found.data.delivery_source,
    },
  });
  const attempt = await beginTelegramDeliveryAttempt(adminClient, found.data.id);
  try {
    const sent = await callTelegramBotEnvelope(bot.token, 'sendMessage', {
      chat_id: found.data.telegram_chat_id, text: found.data.safe_preview_text,
    });
    const messageId = sentMessageId(sent);
    await settleTelegramDeliveryAttempt(adminClient, found.data.id, attempt, { status: 'sent', telegramMessageId: messageId });
    return { success: true, delivery_id: found.data.id, messageId };
  } catch (error) {
    if (isAmbiguousTelegramError(error)) {
      await settleTelegramDeliveryAttempt(adminClient, found.data.id, attempt, {
        status: 'sending',
        errorCode: 'delivery_state_unknown',
      });
    } else {
      await settleTelegramDeliveryAttempt(adminClient, found.data.id, attempt, { status: 'failed', errorCode: safeErrorCode(error) });
    }
    throw error;
  }
}

async function listActorMappings(adminClient) {
  const result = await adminClient.from('telegram_actor_mappings')
    .select('id, user_id, telegram_user_id, operations_enabled, executive_enabled, executive_domains, is_active, verified_at, updated_at')
    .order('updated_at', { ascending: false });
  if (result.error) throw new Error(result.error.message);
  const mappings = result.data ?? [];
  const profileResult = mappings.length
    ? await adminClient.from('profiles').select('id, name').in('id', mappings.map((mapping) => mapping.user_id))
    : { data: [], error: null };
  if (profileResult.error) throw new Error(profileResult.error.message);
  const names = new Map((profileResult.data ?? []).map((profile) => [profile.id, profile.name]));
  return { rows: mappings.map(({ user_id: userId, ...mapping }) => ({ ...mapping, user_name: names.get(userId) ?? 'Wasla user' })) };
}

async function listActorCandidates(adminClient) {
  const profiles = await adminClient.from('profiles').select('id, name').eq('is_active', true).order('name').limit(500);
  if (profiles.error) throw new Error(profiles.error.message);
  return { rows: profiles.data ?? [] };
}

async function resolveAccountTier(adminClient, userId) {
  const [profileRes, roleRes] = await Promise.all([
    adminClient.from('profiles').select('is_super_admin').eq('id', userId).maybeSingle(),
    adminClient.from('user_roles').select('role').eq('user_id', userId),
  ]);
  if (profileRes.error) throw new Error(profileRes.error.message);
  if (roleRes.error) throw new Error(roleRes.error.message);
  const roles = new Set((roleRes.data ?? []).map((row) => row.role));
  return {
    isSuperAdmin: profileRes.data?.is_super_admin === true,
    isAdmin: roles.has('admin'),
    isFinance: roles.has('finance'),
  };
}

async function requireMappingCaller(adminClient, actorUserId, requireAdmin) {
  if (!actorUserId) {
    throw Object.assign(new Error('Authenticated actor is required'), { status: 403 });
  }
  const caller = await resolveAccountTier(adminClient, actorUserId);
  if (requireAdmin && !caller.isSuperAdmin && !caller.isAdmin) {
    throw Object.assign(new Error('Only admin or Super Admin can manage Telegram actor privileges'), { status: 403 });
  }
  return caller;
}

async function checkMappingTarget(adminClient, isSelf, targetUserId) {
  if (!isSelf && targetUserId) {
    const target = await resolveAccountTier(adminClient, targetUserId);
    if (target.isSuperAdmin) {
      throw Object.assign(new Error('Only Super Admin can modify a Super Admin Telegram mapping'), { status: 403 });
    }
    if (target.isAdmin) {
      throw Object.assign(new Error('Only Super Admin can modify an admin Telegram mapping'), { status: 403 });
    }
  }
}

async function assertActorMappingAuthorized(adminClient, {
  actorUserId,
  targetUserId,
  grantExecutive = false,
  executiveDomains = [],
  requireAdmin = true,
}) {
  const caller = await requireMappingCaller(adminClient, actorUserId, requireAdmin);
  if (caller.isSuperAdmin) return;

  const isSelf = String(actorUserId) === String(targetUserId);
  if (isSelf && (grantExecutive || executiveDomains.includes('executive.finance.payroll'))) {
    throw Object.assign(new Error('Only Super Admin can self-grant executive Telegram access'), { status: 403 });
  }
  await checkMappingTarget(adminClient, isSelf, targetUserId);
}

function assertSelfLink(request, actorUserId) {
  if (!request.user_id || !actorUserId || String(request.user_id) !== String(actorUserId)) {
    throw Object.assign(new Error('A Telegram link code can only be created for your own Wasla account'), { status: 403 });
  }
}

async function createAuthorizedActorLink(adminClient, request, actorUserId) {
  assertSelfLink(request, actorUserId);
  const grantsExecutive = Array.isArray(request.roles) && request.roles.includes('executive');
  const domains = grantsExecutive ? validateExecutiveDomains(request.executive_domains) : [];
  if (grantsExecutive) {
    await assertActorMappingAuthorized(adminClient, {
      actorUserId,
      targetUserId: request.user_id,
      grantExecutive: grantsExecutive,
      executiveDomains: domains,
      requireAdmin: true,
    });
  }
  return createTelegramLinkChallenge(adminClient, {
    userId: request.user_id,
    roles: request.roles,
    executiveDomains: domains,
    createdBy: actorUserId,
  });
}

function validateActiveRoles(request) {
  if (request.is_active && !request.operations_enabled && !request.executive_enabled) {
    const error = new Error('An active mapping requires at least one role');
    error.status = 400;
    throw error;
  }
}

async function readExistingMapping(adminClient, request) {
  const existing = await adminClient.from('telegram_actor_mappings')
    .select('id, user_id, executive_enabled, executive_domains')
    .eq('id', request.mapping_id)
    .maybeSingle();
  if (existing.error) throw new Error(existing.error.message);
  if (!existing.data) throw Object.assign(new Error('Telegram actor mapping not found'), { status: 404 });
  return existing;
}

function mappingGrants(request, existing, domains) {
  const existingDomains = new Set(existing.data.executive_domains ?? []);
  const grantsNewExecutive = request.executive_enabled && !existing.data.executive_enabled;
  const grantsNewPayroll = domains.includes('executive.finance.payroll') && !existingDomains.has('executive.finance.payroll');
  return { grantsNewExecutive, grantsNewPayroll };
}

async function updateActorMapping(adminClient, request, actorUserId) {
  validateActiveRoles(request);
  const existing = await readExistingMapping(adminClient, request);

  const domains = request.executive_enabled ? validateExecutiveDomains(request.executive_domains) : [];
  const { grantsNewExecutive, grantsNewPayroll } = mappingGrants(request, existing, domains);

  await assertActorMappingAuthorized(adminClient, {
    actorUserId,
    targetUserId: existing.data.user_id,
    grantExecutive: grantsNewExecutive,
    executiveDomains: grantsNewPayroll ? ['executive.finance.payroll'] : [],
    requireAdmin: true,
  });

  const result = await adminClient.from('telegram_actor_mappings').update({
    operations_enabled: request.operations_enabled,
    executive_enabled: request.executive_enabled,
    executive_domains: domains,
    is_active: request.is_active,
    updated_at: new Date().toISOString(),
  }).eq('id', request.mapping_id)
    .select('id, user_id, operations_enabled, executive_enabled, executive_domains, is_active, verified_at').single();
  if (result.error) throw new Error(result.error.message);
  await writeTelegramAdminAudit(adminClient, {
    actorUserId,
    action: request.is_active ? 'telegram_actor_mapping_updated' : 'telegram_actor_mapping_revoked',
    tableName: 'telegram_actor_mappings',
    recordId: request.mapping_id,
    meta: { operations_enabled: request.operations_enabled, executive_enabled: request.executive_enabled, executive_domains: domains },
  });
  return result.data;
}

async function readAlertConfig(adminClient) {
  const result = await adminClient.from('telegram_operations_alert_config')
    .select('is_enabled, thresholds, updated_at').eq('id', true).single();
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

async function updateAlertConfig(adminClient, request, actorUserId) {
  const thresholds = [...new Set(request.thresholds)].sort((a, b) => b - a);
  const result = await adminClient.from('telegram_operations_alert_config').update({
    is_enabled: request.is_enabled, thresholds, updated_by: actorUserId, updated_at: new Date().toISOString(),
  }).eq('id', true).select('is_enabled, thresholds, updated_at').single();
  if (result.error) throw new Error(result.error.message);
  await writeTelegramAdminAudit(adminClient, {
    actorUserId,
    action: 'telegram_operations_alert_config_updated',
    tableName: 'telegram_operations_alert_config',
    recordId: 'singleton',
    meta: { is_enabled: request.is_enabled, thresholds },
  });
  return result.data;
}

/**
 * Dashboard runners of the control-center actions, keyed by action name. The
 * Telegram action table (admin/actions.js) is what decides which of these a
 * request may reach; this map only says how each one is run.
 */
export const CONTROL_CENTER_RUNNERS = {
  delivery_history: (adminClient, request, context) => readDeliveryHistory(adminClient, request, context),
  delivery_details: (adminClient, request, context) => readDeliveryDetails(adminClient, request, context),
  retry_delivery: (adminClient, request, context) => retryDelivery(adminClient, request, context),
  rider_simulator: (adminClient, request, context) => simulateRider(adminClient, {
    employeeId: request.employee_id,
    locale: request.locale,
    screen: request.screen,
    actorUserId: context?.actorUserId ?? null,
  }),
  send_test_to_me: (adminClient, request, context) => sendTestToMe(adminClient, request, context),
  actor_mapping_list: (adminClient) => listActorMappings(adminClient),
  actor_candidate_list: (adminClient) => listActorCandidates(adminClient),
  actor_link_create: (adminClient, request, context) => createAuthorizedActorLink(adminClient, request, context?.actorUserId),
  actor_mapping_update: (adminClient, request, context) => updateActorMapping(adminClient, request, context?.actorUserId),
  alert_config_get: (adminClient) => readAlertConfig(adminClient),
  alert_config_update: (adminClient, request, context) => updateAlertConfig(adminClient, request, context?.actorUserId),
};

export async function executeControlCenterAction(adminClient, request, context) {
  const runner = Object.hasOwn(CONTROL_CENTER_RUNNERS, request.action) ? CONTROL_CENTER_RUNNERS[request.action] : null;
  return runner ? runner(adminClient, request, context) : null;
}
