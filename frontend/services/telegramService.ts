import { callServerFunction } from '@services/serverFunction';

export interface TelegramSettings {
  bot_token: string;
  bot_token_configured: boolean;
  admin_group_id: string | number | null;
  admin_personal_chat_id?: string | number | null;
  rider_message_template: string;
  enabled: boolean;
}

export interface TelegramBotInspectionResult {
  id: number | string;
  username: string;
  first_name: string;
  type: string;
  description: string | null;
  active: boolean;
}

/**
 * Most riders one batch request may carry. Must match the `.max()` on
 * employee_ids in server/lib/requestValidation.js — exceeding it is a 400, so the
 * caller checks first and asks the operator to narrow the grid instead.
 */
export const RIDER_BATCH_MAX = 2000;

export interface RiderBatchParams {
  employeeIds: string[];
  /**
   * The day the message is about, as YYYY-MM-DD. Keys one-per-day and fills {DATE}.
   * A day with nothing recorded reports zero — the month total, target and
   * remaining lines still carry real figures.
   */
  notificationDate: string;
  /** Supersedes an existing send for that day. Admin-triggered corrections only. */
  force?: boolean;
}

export type RiderDailyPreviewStatus = 'ready' | 'already_sent' | RiderSkipReason;

export interface RiderDailyPreviewRow {
  employee_id: string;
  employee_name: string;
  daily_orders: number;
  month_total: number;
  target_orders: number;
  remaining_orders: number;
  status: RiderDailyPreviewStatus;
}

export interface RiderDailyPreviewResult {
  date: string;
  requested: number;
  /** Ids that matched no employee row at all. */
  unknown: number;
  /** Eligible recipients that have not already received this business day. */
  ready: number;
  already_sent: number;
  /** Ready recipients whose selected-day count is zero. */
  zero_orders: number;
  can_send: boolean;
  configuration_issue: 'bot_not_configured' | 'notifications_disabled' | null;
  rows: RiderDailyPreviewRow[];
}

/** Outcome counts for one batch run. The server derives every order figure itself. */
/** Why a rider was held back. The server decides these; the UI only names them. */
export type RiderSkipReason =
  | 'not_linked'
  | 'notifications_disabled'
  | 'inactive'
  | 'sponsorship_excluded'
  | 'warehouse_role'
  | 'no_target'
  /** The row carried no recognisable reason — surfaced rather than dropped. */
  | 'unknown_reason';

export interface RiderBatchResult {
  date: string;
  requested: number;
  /** Ids that matched no employee row at all. */
  unknown: number;
  sent: number;
  already_sent: number;
  failed: number;
  /** One representative reason when failed > 0, so the UI need not send anyone to the logs. */
  failure_reason: string | null;
  /** Delivered as plain text because Telegram refused the template's formatting. */
  unformatted: number;
  /** { reason: count } for every rider held back. Empty when none were. */
  skipped: Partial<Record<RiderSkipReason, number>>;
}

export interface SendResult {
  success: boolean;
  messageId?: number;
  /** Set when this rider already had a daily message for that date; nothing was re-sent. */
  alreadySent?: boolean;
  error?: string;
}

export type TelegramDeliveryStatus = 'queued' | 'sending' | 'sent' | 'failed' | 'cancelled' | 'skipped';
export interface TelegramDeliveryRow {
  id: string;
  bot_role: TelegramBotRole;
  recipient_type: 'rider' | 'operations_group' | 'wasla_user';
  employee_id: string | null;
  message_category: string;
  delivery_source: string;
  locale: 'ar' | 'en' | 'bilingual';
  safe_preview_text: string;
  telegram_message_id: number | null;
  status: TelegramDeliveryStatus;
  attempt_count: number;
  last_error_code: string | null;
  created_at: string;
}
export interface TelegramDeliveryHistory { rows: TelegramDeliveryRow[]; page: number; page_size: number; total: number }
export interface TelegramDeliveryAttempt { attempt_no: number; status: string; telegram_message_id: number | null; error_code: string | null; started_at: string; completed_at: string | null }
export interface RiderSimulation {
  simulated: true; read_only: true; locale: 'ar' | 'en'; screen: string; text: string;
  employee: { id: string; name: string; status: string }; data_as_of: string | null;
}
export interface TelegramActorMapping {
  id: string; user_name: string; telegram_user_id: string; operations_enabled: boolean;
  executive_enabled: boolean; executive_domains: string[]; is_active: boolean; verified_at: string;
}

export interface RiderMenuActivationResult {
  success: boolean;
  webhook_url: string;
  commands: string[];
}

export interface TelegramAudienceRow {
  employee_id: string;
  employee_name: string;
  employee_status: string;
  telegram_username: string | null;
  notifications_enabled: boolean;
  first_used_at: string | null;
  last_used_at: string | null;
  usage_count: number;
  last_action: string | null;
  eligible: boolean;
}

export interface TelegramAudienceResult {
  linked: number;
  eligible: number;
  used: number;
  used_last_30_days: number;
  rows: TelegramAudienceRow[];
}

export interface TelegramBroadcastFailure {
  employee_id: string;
  employee_name: string;
  error: string;
}

export interface TelegramBroadcastResult {
  requested: number;
  sent: number;
  failed: number;
  unformatted: number;
  skipped: {
    unknown: number;
    not_linked: number;
    notifications_disabled: number;
    inactive: number;
  };
  failures: TelegramBroadcastFailure[];
}

type PublicTelegramSettings = Omit<TelegramSettings, 'bot_token'>;

export const DEFAULT_RIDER_TEMPLATE = `📦 *تحديث الطلبات — يوم {DATE}*
تم تسجيل *{DAILY_ORDERS} طلب* في حسابك.
📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*
🎯 التارجت: *{TARGET} طلب*
⏳ المتبقي للوصول للتارجت: *{REMAINING} طلب*`;

function editableTelegramSettings(settings: PublicTelegramSettings): TelegramSettings {
  return {
    bot_token: '',
    bot_token_configured: settings.bot_token_configured,
    admin_group_id: settings.admin_group_id,
    admin_personal_chat_id: settings.admin_personal_chat_id ?? '',
    rider_message_template: settings.rider_message_template,
    enabled: settings.enabled,
  };
}

export async function getTelegramSettings(): Promise<TelegramSettings> {
  const settings = await callServerFunction<PublicTelegramSettings>('telegram', {
    action: 'get_settings',
  });
  return editableTelegramSettings(settings);
}

/**
 * Saves the general settings. Never carries a bot token: a new token goes through
 * {@link saveTelegramBotToken} (`save_bot_token`), the write-only action built for it.
 */
export async function updateTelegramSettings(
  settings: Omit<TelegramSettings, 'bot_token'>,
): Promise<TelegramSettings> {
  const request: Record<string, unknown> = {
    action: 'update_settings',
    admin_group_id: settings.admin_group_id === '' ? null : settings.admin_group_id,
    admin_personal_chat_id: settings.admin_personal_chat_id === '' ? null : settings.admin_personal_chat_id,
    rider_message_template: settings.rider_message_template,
    enabled: settings.enabled,
  };

  const savedSettings = await callServerFunction<PublicTelegramSettings>('telegram', request);
  return editableTelegramSettings(savedSettings);
}

export function inspectTelegramBot(botUsername: string): Promise<TelegramBotInspectionResult> {
  return callServerFunction<TelegramBotInspectionResult>('telegram', {
    action: 'inspect_telegram_bot',
    bot_username: botUsername,
  });
}

export function formatRiderMessage(
  template: string,
  params: {
    employeeName: string;
    dateStr: string;
    dailyOrders: number;
    monthTotal: number;
    target: number;
    remaining: number;
  },
): string {
  return template
    .replace(/\{EMPLOYEE_NAME\}/g, params.employeeName)
    .replace(/\{DATE\}/g, params.dateStr)
    .replace(/\{DAILY_ORDERS\}/g, params.dailyOrders.toLocaleString('en-US'))
    .replace(/\{MONTH_TOTAL\}/g, params.monthTotal.toLocaleString('en-US'))
    .replace(/\{TARGET\}/g, params.target.toLocaleString('en-US'))
    .replace(/\{REMAINING\}/g, params.remaining.toLocaleString('en-US'));
}

export function sendTelegramTestToMe(
  messageType: 'rider_menu' | 'generic' | 'campaign_preview' | 'operations_alert' | 'executive_summary' = 'generic',
  locale: 'ar' | 'en' = 'ar',
): Promise<SendResult> {
  return callServerFunction<SendResult>('telegram', {
    action: 'send_test_to_me',
    message_type: messageType,
    locale,
  });
}

export function getTelegramDeliveryHistory(filters: {
  bot_role?: TelegramBotRole; status?: TelegramDeliveryStatus; category?: string; employee_id?: string;
  campaign_id?: string; salary_slip_delivery_id?: string; locale?: 'ar' | 'en' | 'bilingual';
  from?: string; to?: string; page?: number; page_size?: number;
} = {}): Promise<TelegramDeliveryHistory> {
  return callServerFunction<TelegramDeliveryHistory>('telegram', { action: 'delivery_history', ...filters });
}

export function getTelegramDeliveryDetails(deliveryId: string): Promise<{ delivery: TelegramDeliveryRow; attempts: TelegramDeliveryAttempt[] }> {
  return callServerFunction('telegram', { action: 'delivery_details', delivery_id: deliveryId });
}

export function retryTelegramDelivery(deliveryId: string): Promise<SendResult> {
  return callServerFunction<SendResult>('telegram', { action: 'retry_delivery', delivery_id: deliveryId });
}

export function simulateTelegramRider(params: {
  employeeId: string; locale?: 'ar' | 'en'; screen?: string;
}): Promise<RiderSimulation> {
  return callServerFunction<RiderSimulation>('telegram', {
    action: 'rider_simulator', employee_id: params.employeeId,
    ...(params.locale ? { locale: params.locale } : {}), screen: params.screen ?? 'menu',
  });
}

export function getTelegramActorMappings(): Promise<{ rows: TelegramActorMapping[] }> {
  return callServerFunction<{ rows: TelegramActorMapping[] }>('telegram', { action: 'actor_mapping_list' });
}

export function getTelegramActorCandidates(): Promise<{ rows: Array<{ id: string; name: string }> }> {
  return callServerFunction('telegram', { action: 'actor_candidate_list' });
}

export function createTelegramActorLink(params: {
  userId: string; roles: Array<'operations' | 'executive'>; executiveDomains?: string[];
}): Promise<{ code: string; expires_at: string }> {
  return callServerFunction<{ code: string; expires_at: string }>('telegram', {
    action: 'actor_link_create', user_id: params.userId, roles: params.roles,
    executive_domains: params.executiveDomains ?? [],
  });
}

export function updateTelegramActorMapping(mapping: TelegramActorMapping): Promise<TelegramActorMapping> {
  return callServerFunction<TelegramActorMapping>('telegram', {
    action: 'actor_mapping_update', mapping_id: mapping.id,
    operations_enabled: mapping.operations_enabled, executive_enabled: mapping.executive_enabled,
    executive_domains: mapping.executive_domains, is_active: mapping.is_active,
  });
}

export function getTelegramAlertConfig(): Promise<{ is_enabled: boolean; thresholds: number[]; updated_at: string }> {
  return callServerFunction<{ is_enabled: boolean; thresholds: number[]; updated_at: string }>('telegram', { action: 'alert_config_get' });
}

export function updateTelegramAlertConfig(isEnabled: boolean, thresholds: number[]) {
  return callServerFunction('telegram', { action: 'alert_config_update', is_enabled: isEnabled, thresholds });
}

export function sendEmployeeTelegramTest(employeeId: string): Promise<SendResult> {
  return callServerFunction<SendResult>('telegram', {
    action: 'employee_test',
    employee_id: employeeId,
  });
}

export function configureTelegramRiderMenu(): Promise<RiderMenuActivationResult> {
  return callServerFunction<RiderMenuActivationResult>('telegram', {
    action: 'configure_rider_menu',
  });
}

export function getTelegramAudience(): Promise<TelegramAudienceResult> {
  return callServerFunction<TelegramAudienceResult>('telegram', {
    action: 'get_audience',
  });
}

export function sendTelegramBroadcast(params: {
  text: string;
  employeeIds?: string[];
}): Promise<TelegramBroadcastResult> {
  return callServerFunction<TelegramBroadcastResult>('telegram', {
    action: 'broadcast',
    text: params.text,
    ...(params.employeeIds ? { employee_ids: params.employeeIds } : {}),
  });
}

/**
 * Sends the daily message to the given riders in one request.
 *
 * Only the recipients and the day are sent. The server reads the order figures
 * from the database itself, so the message can never disagree with the data or be
 * forged by a caller.
 */
export function sendRiderDailyBatch(params: RiderBatchParams): Promise<RiderBatchResult> {
  return callServerFunction<RiderBatchResult>('telegram', {
    action: 'rider_daily_batch',
    employee_ids: params.employeeIds,
    notification_date: params.notificationDate,
    ...(params.force ? { force: true } : {}),
  });
}

/** Reads the exact figures and eligibility the server would use, without sending. */
export function previewRiderDailyBatch(
  params: Omit<RiderBatchParams, 'force'>,
): Promise<RiderDailyPreviewResult> {
  return callServerFunction<RiderDailyPreviewResult>('telegram', {
    action: 'rider_daily_preview',
    employee_ids: params.employeeIds,
    notification_date: params.notificationDate,
  });
}

/** Why a rider will not receive the unpaid-violations notice, or that they will. */
export type ViolationNoticeStatus =
  | 'ready'
  | 'already_sent'
  | 'no_unpaid_violations'
  | 'not_linked'
  | 'notifications_disabled'
  | 'inactive';

export interface ViolationNoticeRow {
  employee_id: string;
  employee_name: string;
  /** Every unpaid fine on the rider's account, not only the rows currently filtered. */
  unpaid_count: number;
  unpaid_total: number;
  status: ViolationNoticeStatus;
}

export interface ViolationNoticeParams {
  employeeIds: string[];
  /** Extra line shown to the rider in this send only. Never written to the payslip note. */
  note?: string;
  /** Supersedes a notice already sent today. Admin-triggered corrections only. */
  force?: boolean;
}

export interface ViolationNoticePreviewResult {
  /** The Riyadh business day the notice is keyed to; one notice per rider per day. */
  date: string;
  requested: number;
  /** Ids that matched no employee row at all. */
  unknown: number;
  ready: number;
  already_sent: number;
  no_unpaid_violations: number;
  /** Riyals owed across the riders that would actually be notified. */
  total_amount: number;
  can_send: boolean;
  configuration_issue: 'bot_not_configured' | 'notifications_disabled' | null;
  rows: ViolationNoticeRow[];
}

export interface ViolationNoticeBatchResult {
  date: string;
  requested: number;
  unknown: number;
  sent: number;
  already_sent: number;
  failed: number;
  failure_reason: string | null;
  unformatted: number;
  /** { reason: count } for every rider held back. Empty when none were. */
  skipped: Partial<Record<Exclude<ViolationNoticeStatus, 'ready' | 'already_sent'>, number>>;
}

/**
 * Reads exactly who would be notified and about which unpaid fines, without sending.
 *
 * Only the recipients are sent. The server reads the fines, amounts and notes from
 * the database itself, so the notice can never disagree with the payroll figures
 * those same rows drive, and cannot be forged by a caller.
 */
export function previewViolationNotices(
  params: Omit<ViolationNoticeParams, 'force' | 'note'>,
): Promise<ViolationNoticePreviewResult> {
  return callServerFunction<ViolationNoticePreviewResult>('telegram', {
    action: 'violation_notice_preview',
    employee_ids: params.employeeIds,
  });
}

/** Sends each rider their own unpaid fines, with the notes, in one request. */
export function sendViolationNotices(
  params: ViolationNoticeParams,
): Promise<ViolationNoticeBatchResult> {
  return callServerFunction<ViolationNoticeBatchResult>('telegram', {
    action: 'violation_notice_batch',
    employee_ids: params.employeeIds,
    ...(params.note ? { note: params.note } : {}),
    ...(params.force ? { force: true } : {}),
  });
}

export interface TelegramDashboardStats {
  bot_enabled: boolean;
  bot_configured: boolean;
  admin_group_configured: boolean;
  total_active_employees: number;
  linked_telegram_employees: number;
  pending_rider_requests: number;
  monthly_notifications_sent: number;
}

export interface TelegramRiderRequestItem {
  id: string;
  employee_id: string;
  vehicle_id: string | null;
  request_type:
    | 'attendance_correction'
    | 'vehicle_fault'
    | 'iban_update'
    | 'check_in'
    | 'check_out'
    | 'name_change'
    | 'phone_change'
    | 'language_change'
    | 'document_update_id'
    | 'document_update_iqama'
    | 'document_update_license'
    | 'document_update_personal';
  status: 'pending' | 'resolved' | 'rejected' | 'cancelled';
  requested_date: string | null;
  description: string;
  new_iban: string | null;
  /** Set only on a `name_change` request. */
  proposed_name?: string | null;
  /** Set only on a `phone_change` request. */
  proposed_phone?: string | null;
  /** Set only on a `language_change` request. */
  proposed_language?: 'ar' | 'en' | null;
  telegram_chat_id: string;
  telegram_message_id: number;
  telegram_photo_file_id: string | null;
  /** Set alongside `telegram_photo_file_id` on the four `document_update_*` types. */
  telegram_document_mime_type?: string | null;
  /** Set when this request was raised by a rider responding to a T3 profile campaign. */
  campaign_id?: string | null;
  resolution_note: string | null;
  created_at: string;
  employees?: {
    name: string;
    phone_number: string | null;
    telegram_username: string | null;
  } | null;
  vehicles?: {
    plate_number: string;
    plate_number_en: string | null;
  } | null;
}

export function getTelegramDashboardStats(): Promise<TelegramDashboardStats> {
  return callServerFunction<TelegramDashboardStats>('telegram', {
    action: 'get_telegram_dashboard_stats',
  });
}

export function getTelegramRiderRequests(status: 'all' | 'pending' | 'resolved' | 'rejected' = 'all'): Promise<TelegramRiderRequestItem[]> {
  return callServerFunction<TelegramRiderRequestItem[]>('telegram', {
    action: 'get_rider_requests',
    status,
  });
}

export function resolveTelegramRiderRequest(requestId: string, decision: 'approve' | 'reject'): Promise<{ success: boolean; status: string }> {
  return callServerFunction<{ success: boolean; status: string }>('telegram', {
    action: 'resolve_rider_request',
    request_id: requestId,
    decision,
  });
}

/**
 * Fetches a rider request's photo (or document) as an inline data URI.
 *
 * Takes the REQUEST id, never a Telegram file id: the server authorizes against
 * the stored request and returns the file bytes as a data URI. The bot token stays
 * on the server — an earlier version returned a raw
 * `https://api.telegram.org/file/bot<TOKEN>/…` URL, which handed every viewer
 * full control of the bot.
 *
 * Works for any request carrying `telegram_photo_file_id`, not only images: the
 * four T3 `document_update_*` types can attach a PDF instead of a photo, in which
 * case `content_type` comes back as `application/pdf` and `data_url` is a PDF data
 * URI rather than an image one — the caller decides how to render it.
 */
export function getTelegramRequestPhoto(
  requestId: string,
): Promise<{ ok: boolean; content_type: string; data_url: string }> {
  return callServerFunction<{ ok: boolean; content_type: string; data_url: string }>('telegram', {
    action: 'get_request_photo',
    request_id: requestId,
  });
}

// ── Telegram bot roles (management surface) ──────────────────────────────────

/** The three Telegram experiences. Mirrors server/lib/telegram/core/botRoles.js. */
export type TelegramBotRole = 'rider' | 'operations' | 'executive';

/**
 * Configuration state for one role.
 *
 * `configured` is not `connected`, and the type keeps them apart on purpose: this
 * value is derived from configuration alone, and only {@link testTelegramBotConnection}
 * involves Telegram.
 */
export type TelegramRoleStatus = 'not_configured' | 'configuration_incomplete' | 'configured';

/** What a role is still waiting on. The UI owns the wording for each. */
export type TelegramRoleRequirement = 'bot_token' | 'operations_group' | 'executive_actor_mapping';

/** Group message language. Exactly the values the T1 CHECK constraint permits. */
export type TelegramGroupLanguageMode = 'ar' | 'en' | 'bilingual';

/**
 * Everything the browser is allowed to know about one bot.
 *
 * Note what is absent and cannot be added by accident: there is no token field, no
 * webhook secret, no masked or partial credential, and no token length. `token_source`
 * names where the credential lives, never what it is.
 */
export interface TelegramBotRoleDescriptor {
  role: TelegramBotRole;
  configured: boolean;
  status: TelegramRoleStatus;
  missing_requirements: TelegramRoleRequirement[];
  token_source: 'env' | 'settings' | null;
  /** True while one rider bot is still covering the operations group as well. */
  legacy_combined_surfaces: boolean;
  /**
   * Whether this deployment has anywhere to store this role's token yet.
   *
   * False for operations and executive until the multi-bot migration is applied. The
   * setup form disables saving rather than letting an operator type a credential into a
   * write that cannot succeed.
   */
  can_save_token: boolean;
  /**
   * Whether the token comes from a server environment variable.
   *
   * When true, a value saved into the database would be stored and then ignored, because
   * the server resolves the environment first. The form says so rather than appearing to
   * work.
   */
  token_managed_by_env: boolean;
}

export interface TelegramBotRolesResult {
  /**
   * False when the multi-bot migration has not been applied to this database.
   *
   * The distinction matters: the new columns then read as their defaults, so
   * "not configured" would be indistinguishable from a genuinely empty column. The UI
   * renders a separate state for it rather than guessing.
   */
  multi_bot_columns_available: boolean;
  service_enabled: boolean;
  roles: TelegramBotRoleDescriptor[];
  operations_group: {
    configured: boolean;
    /** Whether authorization would currently fall back to the legacy admin group. */
    inherits_legacy_admin_group: boolean;
  };
  group_language: {
    /** null when nobody has chosen one, which is different from choosing the default. */
    configured_mode: TelegramGroupLanguageMode | null;
    effective_mode: TelegramGroupLanguageMode;
    default_mode: TelegramGroupLanguageMode;
    available_modes: TelegramGroupLanguageMode[];
  };
  executive: {
    actor_mapping_configured: boolean;
  };
}

export type TelegramConnectionStatus = 'ok' | 'not_configured' | 'unauthorized' | 'unreachable';

export interface TelegramConnectionResult {
  role: TelegramBotRole;
  status: TelegramConnectionStatus;
  /** The bot's own public @name, when Telegram answered. Safe to display. */
  username: string | null;
}

export function getTelegramBotRoles(): Promise<TelegramBotRolesResult> {
  return callServerFunction<TelegramBotRolesResult>('telegram', {
    action: 'get_bot_roles',
  });
}

/**
 * Asks the server to check one role's credential against Telegram.
 *
 * Deliberately takes only a role. The credential is the one the server already holds,
 * so this cannot be used to validate a token supplied from the browser — which would
 * make an admin screen into a token oracle for anyone who reached it.
 */
export function testTelegramBotConnection(role: TelegramBotRole): Promise<TelegramConnectionResult> {
  return callServerFunction<TelegramConnectionResult>('telegram', {
    action: 'test_bot_connection',
    role,
  });
}

export function updateTelegramGroupLanguageMode(
  mode: TelegramGroupLanguageMode,
): Promise<{ group_language_mode: TelegramGroupLanguageMode | null }> {
  return callServerFunction<{ group_language_mode: TelegramGroupLanguageMode | null }>('telegram', {
    action: 'update_group_language_mode',
    group_language_mode: mode,
  });
}

// ── Bot setup (T2b) ──────────────────────────────────────────────────────────

/**
 * The outcome of checking a token the operator typed but has not saved.
 *
 * `malformed` is decided locally on the server without contacting Telegram, so an
 * obvious paste error costs nothing. The other three come from a `getMe` round trip.
 */
export type TelegramTokenTestStatus = 'ok' | 'malformed' | 'unauthorized' | 'unreachable';

export interface TelegramTokenTestResult {
  status: TelegramTokenTestStatus;
  /** The bot's own public @name, when Telegram answered. Never derived from the token. */
  username: string | null;
  /** The bot's display name, so the operator can confirm which bot they pasted. */
  display_name: string | null;
}

export type TelegramWebhookStatus = 'configured' | 'not_configured' | 'unknown';

export interface TelegramWebhookResult {
  status: TelegramWebhookStatus;
  /** Updates Telegram is holding because it cannot deliver them, when known. */
  pending_updates: number | null;
}

/**
 * Checks a token without storing it.
 *
 * The token travels one way. Nothing derived from it comes back — see
 * {@link TelegramTokenTestResult}, which has no field that could carry one.
 */
export function testTelegramBotToken(
  role: TelegramBotRole,
  botToken: string,
): Promise<TelegramTokenTestResult> {
  return callServerFunction<TelegramTokenTestResult>('telegram', {
    action: 'test_bot_token',
    role,
    bot_token: botToken,
  });
}

/**
 * Stores a token for one role.
 *
 * Returns the same safe status the management screen reads, which is the point: no
 * response shape in this module can carry a credential back, so a caller cannot
 * accidentally render one. The column is chosen server-side from the role.
 */
export function saveTelegramBotToken(
  role: TelegramBotRole,
  botToken: string,
): Promise<TelegramBotRolesResult> {
  return callServerFunction<TelegramBotRolesResult>('telegram', {
    action: 'save_bot_token',
    role,
    bot_token: botToken,
  });
}

/** Read-only. There is no parameter for a URL, so this cannot register a webhook. */
export function readTelegramWebhookStatus(role: TelegramBotRole): Promise<TelegramWebhookResult> {
  return callServerFunction<TelegramWebhookResult>('telegram', {
    action: 'read_webhook_status',
    role,
  });
}

/** Sets or clears the approved operations group. */
export function updateTelegramOperationsGroup(
  operationsGroupId: string | null,
): Promise<TelegramBotRolesResult> {
  return callServerFunction<TelegramBotRolesResult>('telegram', {
    action: 'update_operations_group',
    operations_group_id: operationsGroupId === '' ? null : operationsGroupId,
  });
}

// ── Profile & document-renewal campaigns (T3) ────────────────────────────────

/** One field the campaign asks the rider to confirm or replace. Server rejects any other value. */
export type TelegramCampaignRequestedField = 'name' | 'phone' | 'language' | 'iban';

/** One document the campaign asks the rider to re-upload. Server rejects any other value. */
export type TelegramCampaignRequestedDocument = 'id' | 'iqama' | 'license' | 'personal';

export type TelegramCampaignTargetMode = 'all' | 'selected';

export type TelegramCampaignStatus = 'draft' | 'sending' | 'completed' | 'cancelled';

export interface TelegramCampaign {
  id: string;
  title: string;
  requested_fields: TelegramCampaignRequestedField[];
  requested_documents: TelegramCampaignRequestedDocument[];
  target_mode: TelegramCampaignTargetMode;
  status: TelegramCampaignStatus;
  created_by: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface TelegramCampaignCreateResult {
  campaign: TelegramCampaign;
  targeted: number;
  eligible: number;
}

export interface TelegramCampaignSendResult {
  campaign_id: string;
  sent: number;
  failed: number;
  skipped: number;
}

/**
 * Delivery/response tallies for one campaign.
 *
 * Both `delivery` and `responses` only carry keys for statuses that actually
 * occurred — a status with nobody in it is simply absent, not zero. Callers
 * must read a missing key as 0 rather than assuming every key is present.
 */
export interface TelegramCampaignProgress {
  campaign: TelegramCampaign;
  targeted: number;
  delivery: Partial<Record<'pending' | 'sent' | 'failed' | 'skipped', number>>;
  responded: number;
  responses: Partial<Record<'pending' | 'resolved' | 'rejected', number>>;
}

export function getTelegramCampaigns(): Promise<TelegramCampaign[]> {
  return callServerFunction<TelegramCampaign[]>('telegram', {
    action: 'campaign_list',
  });
}

/** `employeeIds` is required by the server when `targetMode` is `'selected'`. */
export function createTelegramCampaign(params: {
  title: string;
  requestedFields?: TelegramCampaignRequestedField[];
  requestedDocuments?: TelegramCampaignRequestedDocument[];
  targetMode: TelegramCampaignTargetMode;
  employeeIds?: string[];
}): Promise<TelegramCampaignCreateResult> {
  return callServerFunction<TelegramCampaignCreateResult>('telegram', {
    action: 'campaign_create',
    title: params.title,
    ...(params.requestedFields ? { requested_fields: params.requestedFields } : {}),
    ...(params.requestedDocuments ? { requested_documents: params.requestedDocuments } : {}),
    target_mode: params.targetMode,
    ...(params.employeeIds ? { employee_ids: params.employeeIds } : {}),
  });
}

/** Dispatches a `draft` campaign to every targeted rider. Not reversible once sent. */
export function sendTelegramCampaign(campaignId: string): Promise<TelegramCampaignSendResult> {
  return callServerFunction<TelegramCampaignSendResult>('telegram', {
    action: 'campaign_send',
    campaign_id: campaignId,
  });
}

export function getTelegramCampaignProgress(campaignId: string): Promise<TelegramCampaignProgress> {
  return callServerFunction<TelegramCampaignProgress>('telegram', {
    action: 'campaign_progress',
    campaign_id: campaignId,
  });
}

// ── Salary slips via Telegram (T3) ───────────────────────────────────────────

/**
 * Uploads one employee's salary-slip PDF for a given month into the private
 * `payroll-slips` bucket.
 *
 * There is no direct client-to-Storage path for this bucket on purpose: it
 * carries no client RLS policies at all, because salary slips are
 * privacy-critical. The PDF is base64-encoded here and sent through this
 * server action instead, so the server can authorize the write itself before
 * anything touches Storage. See `storageService.ts` for the bucket entry and
 * the same warning.
 */
export async function uploadSalarySlip(params: {
  employeeId: string;
  monthYear: string;
  pdfBase64: string;
}): Promise<{ employee_id: string; month_year: string; uploaded: true }> {
  if (params.pdfBase64.length > 4 * 1024 * 1024) {
    throw new Error('The salary slip PDF exceeds the 3 MiB size limit');
  }
  return callServerFunction('telegram', {
    action: 'salary_slip_upload',
    employee_id: params.employeeId,
    month_year: params.monthYear,
    pdf_base64: params.pdfBase64,
  });
}

export type SalarySlipPreviewStatus =
  | 'ready'
  | 'already_sent'
  | 'not_linked'
  | 'slip_unavailable'
  | 'not_eligible';

export interface SalarySlipPreviewRow {
  employee_id: string;
  employee_name: string;
  telegram_linked: boolean;
  slip_available: boolean;
  failed_previously: boolean;
  delivery_status: SalarySlipPayrollDeliveryStatus;
  status: SalarySlipPreviewStatus;
}

export interface SalarySlipPreviewResult {
  month_year: string;
  requested: number;
  eligible_riders: number;
  linked_riders: number;
  missing_telegram_link: number;
  pdf_ready: number;
  pdf_missing: number;
  telegram_linked: number;
  slip_available: number;
  already_sent: number;
  failed_previously: number;
  will_send_now: number;
  ready: number;
  rows: SalarySlipPreviewRow[];
}

export type SalarySlipPayrollDeliveryStatus = 'not_linked' | 'not_sent' | 'sending' | 'sent' | 'failed';

export interface SalarySlipPayrollStatusResult {
  month_year: string;
  rows: Array<{ employee_id: string; delivery_status: SalarySlipPayrollDeliveryStatus }>;
}

/** Lightweight row-level status for the active Payroll month. */
export function getSalarySlipPayrollStatus(params: {
  monthYear: string;
  employeeIds?: string[];
}): Promise<SalarySlipPayrollStatusResult> {
  return callServerFunction<SalarySlipPayrollStatusResult>('telegram', {
    action: 'salary_slip_payroll_status',
    month_year: params.monthYear,
    ...(params.employeeIds ? { employee_ids: params.employeeIds } : {}),
  });
}

/** Omit `employeeIds` to preview every employee eligible for that month. */
export function previewSalarySlipSend(params: {
  monthYear: string;
  employeeIds?: string[];
}): Promise<SalarySlipPreviewResult> {
  return callServerFunction<SalarySlipPreviewResult>('telegram', {
    action: 'salary_slip_send_preview',
    month_year: params.monthYear,
    ...(params.employeeIds ? { employee_ids: params.employeeIds } : {}),
  });
}

export type SalarySlipSendOutcome = 'sent' | 'already_sent' | 'failed' | 'skipped';

export interface SalarySlipSendResultRow {
  outcome: SalarySlipSendOutcome;
  employee_id: string;
  reason?: string;
  error_code?: string;
}

export interface SalarySlipBatchResult {
  month_year: string;
  requested: number;
  sent: number;
  already_sent: number;
  failed: number;
  skipped: number;
  results: SalarySlipSendResultRow[];
}

/**
 * Sends the slip already uploaded for each employee in scope.
 *
 * Duplicate successful deliveries are blocked. Deliberate resend has its own
 * API below and is never represented as a bulk-send flag.
 */
export function sendSalarySlipBatch(params: {
  monthYear: string;
  employeeIds?: string[];
}): Promise<SalarySlipBatchResult> {
  return callServerFunction<SalarySlipBatchResult>('telegram', {
    action: 'salary_slip_send_batch',
    month_year: params.monthYear,
    ...(params.employeeIds ? { employee_ids: params.employeeIds } : {}),
  });
}

/** Dedicated, explicitly confirmed resend for one previously sent salary slip. */
export function resendSalarySlip(params: {
  monthYear: string;
  employeeId: string;
}): Promise<SalarySlipBatchResult> {
  return callServerFunction<SalarySlipBatchResult>('telegram', {
    action: 'salary_slip_resend',
    month_year: params.monthYear,
    employee_id: params.employeeId,
  });
}

export type SalarySlipDeliveryStatus = 'pending' | 'sent' | 'failed' | 'superseded';

export interface SalarySlipDeliveryLogRow {
  id: string;
  employee_id: string;
  month_year: string;
  status: SalarySlipDeliveryStatus;
  telegram_message_id: number | null;
  error_code: string | null;
  sent_by: string | null;
  sent_at: string | null;
  created_at: string;
}

/** Omit both params for the full log; either can narrow it. */
export function getSalarySlipDeliveryLog(params?: {
  employeeId?: string;
  monthYear?: string;
}): Promise<SalarySlipDeliveryLogRow[]> {
  return callServerFunction<SalarySlipDeliveryLogRow[]>('telegram', {
    action: 'salary_slip_delivery_log',
    ...(params?.employeeId ? { employee_id: params.employeeId } : {}),
    ...(params?.monthYear ? { month_year: params.monthYear } : {}),
  });
}
