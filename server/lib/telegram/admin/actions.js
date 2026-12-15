/**
 * The dashboard's Telegram actions, one table, one entry per action:
 *
 *   schema      payload validation (taken from admin/schemas.js, which
 *               requestValidation also builds its union from)
 *   permission  who may call it:
 *                 { module, field }       a single user_permissions row
 *                 { requestScoped }       allowed when the caller holds `field` on
 *                                         any module that maps to request types;
 *                                         the handler then filters per request
 *                 { selfAuthorizing }     the runner authorizes by itself
 *               `payrollRole: true` additionally requires an admin/finance role.
 *   run         the runner, called with { adminClient, settings, request, context, local }
 *
 * `local` carries the handlers that still live in domains/telegram.js. They are
 * injected by executeTelegramAction rather than imported, because that module
 * imports this one.
 *
 * An action that is not in this table is rejected before anything runs.
 */
import { readTelegramAudience } from '../outbound/audience.js';
import { TelegramRequestError } from '../outbound/requestError.js';
import { sendTelegramDelivery } from '../outbound/notificationLog.js';
import { CONTROL_CENTER_RUNNERS } from '../controlCenter.js';
import { callTelegramBot, TelegramWebhookError } from '../core/client.js';
import { configureTelegramRiderMenu, resolveTelegramWebhookOrigin } from '../../telegramWebhook.js';
import { reviewRiderRequest } from '../requests/review.js';
import { executeTelegramCampaignAction } from '../../domains/telegramCampaigns.js';
import { executeTelegramSalarySlipAction } from '../../domains/telegramSalarySlips.js';
import { TELEGRAM_ACTION_SCHEMAS } from './schemas.js';

const view = (module) => ({ module, field: 'can_view' });
const edit = (module) => ({ module, field: 'can_edit' });
const controlCenter = (action) => ({ adminClient, request, context }) =>
  CONTROL_CENTER_RUNNERS[action](adminClient, request, context);
const campaign = ({ adminClient, settings, request, context }) =>
  executeTelegramCampaignAction(adminClient, settings, request, context);
const salarySlip = ({ adminClient, settings, request, context }) =>
  executeTelegramSalarySlipAction(adminClient, settings, request, context);

async function inspectTelegramBot({ settings, request }) {
  if (!settings?.bot_token) {
    throw new TelegramRequestError('Telegram bot token is not configured', 503);
  }
  const cleanTarget = (request.bot_username || '').replace(/^@/u, '').trim();
  if (!cleanTarget) throw new TelegramRequestError('Bot username is required', 400);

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

async function resolveRiderRequest({ adminClient, settings, request, context }) {
  const review = await reviewRiderRequest(adminClient, {
    reviewer: { kind: 'dashboard', userId: context.actorUserId },
    requestId: request.request_id,
    decision: request.decision,
    resolvedByLabel: 'لوحة التحكم',
    botToken: settings?.bot_token,
    // No `notice`: the dashboard has no stored reference to the admin-group
    // message, so its buttons are not removed here (issue #68 stays open).
  });
  if (review.reason === 'no_permission') {
    throw new TelegramRequestError('You do not have permission to use this Telegram action', 403);
  }
  // The dashboard client reads resolveRiderRequest's own shape.
  return review.result ?? { success: false, reason: review.status === 'forbidden' ? 'forbidden_request_type' : 'not_found' };
}

const ENTRIES = {
  get_settings: {
    permission: view('settings'),
    run: ({ settings, local }) => local.publicTelegramSettings(settings),
  },
  get_audience: {
    permission: view('settings'),
    run: ({ adminClient, context }) => readTelegramAudience(adminClient, {
      includeRows: context?.canViewEmployees !== false,
    }),
  },
  get_bot_roles: {
    permission: view('settings'),
    run: ({ adminClient, context, local }) => local.readTelegramBotRoles(adminClient, context),
  },
  // can_edit rather than can_view: it reaches out to Telegram with a stored
  // credential. Read-only towards Wasla, but still an action somebody performs.
  test_bot_connection: {
    permission: edit('settings'),
    run: ({ request, context, local }) => local.testTelegramBotRole(request, context),
  },
  read_webhook_status: {
    permission: edit('settings'),
    run: ({ request, context, local }) => local.readTelegramWebhook(request, context),
  },
  update_group_language_mode: {
    permission: edit('settings'),
    run: ({ adminClient, settings, request, context, local }) =>
      local.updateTelegramGroupLanguageMode(adminClient, settings, request, context),
  },
  // Setup actions. All can_edit: handling a bot credential, even only to validate
  // it, is a change to how the platform is configured, and a viewer must not
  // reach it. Button visibility in the browser is not what enforces this; this
  // table is.
  test_bot_token: {
    permission: edit('settings'),
    run: ({ request, local }) => local.testTelegramBotToken(request),
  },
  save_bot_token: {
    permission: edit('settings'),
    run: ({ adminClient, settings, request, context, local }) =>
      local.saveTelegramBotToken(adminClient, settings, request, context),
  },
  update_operations_group: {
    permission: edit('settings'),
    run: ({ adminClient, settings, request, context, local }) =>
      local.updateTelegramOperationsGroup(adminClient, settings, request, context),
  },
  configure_rider_menu: {
    permission: edit('settings'),
    run: ({ settings }) => configureTelegramRiderMenu({
      settings,
      webhookOrigin: resolveTelegramWebhookOrigin(),
    }),
  },
  update_settings: {
    permission: edit('settings'),
    run: ({ adminClient, settings, request, local }) =>
      local.updateTelegramSettings(adminClient, settings, request),
  },
  send_test_to_me: { permission: edit('settings'), run: controlCenter('send_test_to_me') },
  delivery_history: { permission: view('settings'), run: controlCenter('delivery_history') },
  delivery_details: { permission: view('settings'), run: controlCenter('delivery_details') },
  retry_delivery: { permission: edit('settings'), run: controlCenter('retry_delivery') },
  rider_simulator: { permission: view('settings'), run: controlCenter('rider_simulator') },
  actor_mapping_list: { permission: view('settings'), run: controlCenter('actor_mapping_list') },
  actor_candidate_list: { permission: view('settings'), run: controlCenter('actor_candidate_list') },
  actor_link_create: { permission: edit('settings'), run: controlCenter('actor_link_create') },
  actor_mapping_update: { permission: edit('settings'), run: controlCenter('actor_mapping_update') },
  alert_config_get: { permission: view('settings'), run: controlCenter('alert_config_get') },
  alert_config_update: { permission: edit('settings'), run: controlCenter('alert_config_update') },
  broadcast: {
    permission: edit('settings'),
    run: ({ adminClient, settings, request, local }) =>
      local.executeTelegramBroadcast(adminClient, settings, request),
  },
  employee_test: {
    permission: edit('employees'),
    run: ({ adminClient, settings, request }) => sendTelegramDelivery(adminClient, settings, request),
  },
  rider_daily_preview: {
    permission: edit('orders'),
    run: ({ adminClient, settings, request, local }) =>
      local.executeRiderDailyPreview(adminClient, settings, request),
  },
  rider_daily_batch: {
    permission: edit('orders'),
    run: ({ adminClient, settings, request, local }) =>
      local.executeRiderDailyBatch(adminClient, settings, request),
  },
  violation_notice_preview: {
    permission: view('violation_resolver'),
    run: ({ adminClient, settings, request, local }) =>
      local.executeViolationNoticePreview(adminClient, settings, request),
  },
  violation_notice_batch: {
    permission: edit('violation_resolver'),
    run: ({ adminClient, settings, request, local }) =>
      local.executeViolationNoticeBatch(adminClient, settings, request),
  },
  get_telegram_dashboard_stats: {
    permission: view('settings'),
    run: ({ adminClient, settings, local }) => local.getTelegramDashboardStats(adminClient, settings),
  },
  inspect_telegram_bot: { permission: edit('settings'), run: inspectTelegramBot },
  // The two request-scoped reads: passing the gate only proves the caller may
  // reach the action at all. WHICH requests they may see is decided per row by
  // the handler, against the stored request_type.
  get_rider_requests: {
    permission: { requestScoped: 'can_view' },
    run: ({ adminClient, request, context, local }) =>
      local.getRiderRequests(adminClient, request.status, context.allowedRequestTypes),
  },
  get_request_photo: {
    permission: { requestScoped: 'can_view' },
    run: ({ adminClient, settings, request, context, local }) =>
      local.getRiderRequestPhoto(adminClient, settings, request.request_id, context.allowedRequestTypes),
  },
  // Authorized by reviewRiderRequest itself (effective permission per request
  // type, the same rule as the Telegram buttons).
  resolve_rider_request: {
    permission: { selfAuthorizing: true },
    run: resolveRiderRequest,
  },
  // Data-update campaigns: same module as everything else Telegram-admin, same
  // view/edit split.
  campaign_list: { permission: view('settings'), run: campaign },
  campaign_create: { permission: edit('settings'), run: campaign },
  campaign_send: { permission: edit('settings'), run: campaign },
  campaign_progress: { permission: view('settings'), run: campaign },
  // Payroll is the operational sender. Telegram Control Center is only the
  // monitoring/history surface, so these use Payroll permissions and are
  // additionally role-gated by `payrollRole`.
  salary_slip_payroll_status: { permission: view('salaries'), payrollRole: true, run: salarySlip },
  salary_slip_send_preview: { permission: view('salaries'), payrollRole: true, run: salarySlip },
  salary_slip_send_batch: { permission: edit('salaries'), payrollRole: true, run: salarySlip },
  salary_slip_resend: { permission: edit('salaries'), payrollRole: true, run: salarySlip },
  salary_slip_upload: { permission: edit('salaries'), payrollRole: true, run: salarySlip },
  salary_slip_delivery_log: { permission: view('salaries'), payrollRole: true, run: salarySlip },
};

export const TELEGRAM_ACTIONS = Object.fromEntries(
  Object.entries(ENTRIES).map(([action, entry]) => [
    action,
    { ...entry, schema: TELEGRAM_ACTION_SCHEMAS[action] },
  ]),
);

/** Own-property lookup, so `__proto__` and `constructor` are never actions. */
export function findTelegramAction(action) {
  return Object.hasOwn(TELEGRAM_ACTIONS, action) ? TELEGRAM_ACTIONS[action] : undefined;
}
