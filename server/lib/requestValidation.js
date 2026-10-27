import { z } from 'zod';
import bodyLimits from '../../api/_requestBodyLimits.js';

// zod 4 `.uuid()` enforces RFC 4122 version/variant bits; `guid()` keeps the zod 3 shape check.
const uuidSchema = z.guid();
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const roleSchema = z.enum(['admin', 'hr', 'finance', 'operations', 'viewer']);
const passwordSchema = z.string().min(8).max(128)
  .refine((value) => value.trim().length >= 8, { message: 'Password must contain at least 8 non-space characters' });
const emailSchema = z.string().trim().email().max(254).transform((value) => value.toLowerCase());
const nameSchema = z.string().trim().min(1).max(150);
const noteSchema = z.string().trim().max(500).nullable().optional();
const paymentMethodSchema = z.enum(['cash', 'bank']).default('cash');

const salaryEmployeeSchema = z.object({
  mode: z.literal('employee'),
  month_year: monthSchema,
  employee_id: uuidSchema,
  payment_method: paymentMethodSchema,
  manual_deduction: z.coerce.number().finite().min(0).max(1_000_000).default(0),
  manual_deduction_note: noteSchema,
}).strict();

const salaryMonthSchema = z.object({
  mode: z.literal('month'),
  month_year: monthSchema,
  payment_method: paymentMethodSchema,
}).strict();

const salaryPreviewSchema = z.object({
  mode: z.literal('month_preview'),
  month_year: monthSchema,
}).strict();

const salaryRequestSchema = z.discriminatedUnion('mode', [
  salaryEmployeeSchema,
  salaryMonthSchema,
  salaryPreviewSchema,
]);

const adminRequestSchemas = {
  create_user: z.object({
    action: z.literal('create_user'),
    email: emailSchema,
    password: passwordSchema,
    name: nameSchema,
    role: roleSchema.default('viewer'),
  }).strict(),
  update_user: z.object({
    action: z.literal('update_user'),
    user_id: uuidSchema,
    email: emailSchema.optional(),
    password: z.union([passwordSchema, z.literal('')]).optional(),
    name: nameSchema.optional(),
    role: roleSchema.optional(),
    is_active: z.boolean().optional(),
  }).strict().refine(
    ({ email, password, name, role, is_active }) => (
      email !== undefined
      || password !== undefined
      || name !== undefined
      || role !== undefined
      || is_active !== undefined
    ),
    { message: 'At least one user field is required' },
  ),
  delete_user: z.object({ action: z.literal('delete_user'), user_id: uuidSchema }).strict(),
  revoke_session: z.object({ action: z.literal('revoke_session'), user_id: uuidSchema }).strict(),
  update_password: z.object({
    action: z.literal('update_password'),
    user_id: uuidSchema,
    password: passwordSchema,
  }).strict(),
};

/**
 * Client-supplied chat messages.
 *
 * `role` deliberately excludes 'system' and 'tool':
 *  - a client-supplied 'system' message is appended AFTER the server's own system
 *    prompt in aiChatHandler, and a later system message generally carries more
 *    weight — letting the caller override "never invent numbers or data", which
 *    is exactly the instruction that keeps a finance assistant honest (LLM01).
 *  - a client-supplied 'tool' message lets the caller fabricate tool RESULTS, so
 *    the model builds an answer on invented figures and presents them as real.
 *
 * `.strict()` (not `.passthrough()`) because groqChatHandler forwards `messages`
 * verbatim to the Groq API; passthrough let arbitrary keys — tool_calls,
 * function_call, name — ride along into an outbound third-party request.
 */
const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(32_000),
}).strict();

const messagesSchema = z.array(chatMessageSchema).min(1).max(100);

const allowedGroqModels = [
  'llama-3.1-8b-instant',
  ...(process.env.GROQ_MODEL ? [process.env.GROQ_MODEL] : []),
];

const groqRequestSchema = z.object({
  messages: messagesSchema,
  model: z.enum(allowedGroqModels).optional(),
  temperature: z.number().finite().min(0).max(2).optional(),
  max_tokens: z.number().int().min(1).max(4096).optional(),
}).strict();

const aiChatRequestSchema = z.object({ messages: messagesSchema }).strict();

const analyticsPathSchema = z.enum([
  '/predict-salary',
  '/best-employee',
  '/analyze',
  '/predict-orders',
  '/best-driver',
  '/top-platform',
  '/smart-alerts',
  '/detect-anomalies',
]);

const analyticsRequestSchema = z.object({
  path: analyticsPathSchema,
  payload: z.record(z.unknown()).refine(
    (payload) => JSON.stringify(payload).length <= 1_000_000,
    { message: 'Analytics payload is too large' },
  ),
}).strict();

const telegramChatIdSchema = z.union([
  z.number().int().safe(),
  z.string().trim().regex(/^-?\d{1,19}$/),
])
  .transform(String)
  .refine((chatId) => {
    const numericChatId = BigInt(chatId);
    return numericChatId >= -9_223_372_036_854_775_808n
      && numericChatId <= 9_223_372_036_854_775_807n;
  }, 'Telegram chat id is outside the supported range');

const isoDateOnlySchema = z.string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'expected a real calendar date');

const riderDailyRequestShape = {
  // Which riders to inspect or message. The order figures are NOT accepted from
  // the client — the server derives them from daily_orders so the preview and
  // delivered message cannot be forged or drift from the database.
  // Keep in sync with RIDER_BATCH_MAX in frontend/services/telegramService.ts.
  employee_ids: z.array(uuidSchema).min(1).max(2_000),
  // The business day the figures describe, and the {DATE} shown in the message.
  // Distinct from created_at, which is the send instant.
  notification_date: isoDateOnlySchema,
};

const violationNoticeRequestShape = {
  // Which riders to notify. The fines themselves are NOT accepted from the client
  // — the server reads every unpaid fine for these riders itself, so the notice
  // can never disagree with the payroll figures or be forged by a caller.
  employee_ids: z.array(uuidSchema).min(1).max(2_000),
  // Optional line the operator adds to this send only. It is shown to the rider
  // and stored on the delivery log; it never overwrites the payslip note.
  note: z.string().trim().max(500).optional(),
};

const telegramRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('get_settings') }).strict(),
  z.object({ action: z.literal('get_audience') }).strict(),
  z.object({ action: z.literal('configure_rider_menu') }).strict(),
  // Read-only status for the three bot roles. Takes no parameters at all: the
  // caller cannot narrow it to one role, and cannot name a token or a chat to
  // describe. Everything it reports is derived from server-side configuration.
  z.object({ action: z.literal('get_bot_roles') }).strict(),
  // Role only. There is deliberately no token field — a connection test that
  // accepted a credential from the browser would be a token-validation oracle for
  // anyone who reached this endpoint, so the server uses its own stored credential
  // and this schema is what makes that unbypassable.
  z.object({
    action: z.literal('test_bot_connection'),
    role: z.enum(['rider', 'operations', 'executive']),
  }).strict(),
  // The group's message language. Constrained to the three values the T1 CHECK
  // constraint permits, so an unsupported mode is a 400 here rather than a
  // constraint violation surfaced as a 500.
  z.object({
    action: z.literal('update_group_language_mode'),
    group_language_mode: z.enum(['ar', 'en', 'bilingual']),
  }).strict(),
  // Read-only webhook status for one role, from the stored credential. No URL is
  // accepted, so this can never be turned into a way to register a webhook.
  z.object({
    action: z.literal('read_webhook_status'),
    role: z.enum(['rider', 'operations', 'executive']),
  }).strict(),
  // Validating a token the operator has typed but not saved.
  //
  // This is the one action that accepts a credential, so the bounds matter. `min(20)`
  // rejects an obvious paste error before it reaches Telegram and `max(200)` bounds what
  // an attacker can push through the parser. The value is validated and discarded — it is
  // never persisted by THIS action, which is why saving is a separate one: a single
  // combined endpoint would make "just check this" and "store this forever" one click.
  z.object({
    action: z.literal('test_bot_token'),
    role: z.enum(['rider', 'operations', 'executive']),
    bot_token: z.string().trim().min(20).max(200),
  }).strict(),
  // Storing a token. Write-only by construction: there is no companion read action, and
  // the response is a safe descriptor.
  z.object({
    action: z.literal('save_bot_token'),
    role: z.enum(['rider', 'operations', 'executive']),
    bot_token: z.string().trim().min(20).max(200),
  }).strict(),
  // The approved operations group. Nullable so a group can be cleared, which is the only
  // way to undo a mistaken id.
  z.object({
    action: z.literal('update_operations_group'),
    operations_group_id: telegramChatIdSchema.nullable(),
  }).strict(),
  z.object({
    action: z.literal('inspect_telegram_bot'),
    bot_username: z.string().trim().min(1).max(64),
  }).strict(),
  z.object({
    action: z.literal('update_settings'),
    bot_token: z.string().trim().min(20).max(200).optional(),
    admin_group_id: telegramChatIdSchema.nullable(),
    admin_personal_chat_id: telegramChatIdSchema.nullable().optional(),
    rider_message_template: z.string().min(1).max(4096),
    enabled: z.boolean(),
  }).strict(),
  z.object({
    action: z.literal('send_test_to_me'),
    message_type: z.enum(['rider_menu', 'generic', 'campaign_preview', 'operations_alert', 'executive_summary']),
    locale: z.enum(['ar', 'en']).default('ar'),
  }).strict(),
  z.object({
    action: z.literal('delivery_history'),
    bot_role: z.enum(['rider', 'operations', 'executive']).optional(),
    status: z.enum(['queued', 'sending', 'sent', 'failed', 'cancelled', 'skipped']).optional(),
    category: z.string().trim().min(1).max(80).optional(),
    employee_id: uuidSchema.optional(),
    campaign_id: uuidSchema.optional(),
    salary_slip_delivery_id: uuidSchema.optional(),
    locale: z.enum(['ar', 'en', 'bilingual']).optional(),
    from: isoDateOnlySchema.optional(),
    to: isoDateOnlySchema.optional(),
    page: z.number().int().min(1).max(10_000).default(1),
    page_size: z.number().int().min(1).max(100).default(25),
  }).strict(),
  z.object({ action: z.literal('delivery_details'), delivery_id: uuidSchema }).strict(),
  z.object({ action: z.literal('retry_delivery'), delivery_id: uuidSchema }).strict(),
  z.object({
    action: z.literal('rider_simulator'),
    employee_id: uuidSchema,
    locale: z.enum(['ar', 'en']).optional(),
    screen: z.enum([
      'menu', 'orders_latest', 'orders_month', 'orders_target', 'profile', 'attendance',
      'vehicle', 'documents', 'violations', 'performance', 'review', 'ranking',
      'my_requests', 'request_update', 'check_in', 'check_out', 'fault', 'attendance_fix',
      'iban', 'name_change', 'phone_change', 'language_change', 'document_update_id',
      'document_update_iqama', 'document_update_license', 'document_update_personal',
      'salary_slip_resend', 'campaign_response',
    ]).default('menu'),
  }).strict(),
  z.object({ action: z.literal('actor_mapping_list') }).strict(),
  z.object({ action: z.literal('actor_candidate_list') }).strict(),
  z.object({
    action: z.literal('actor_link_create'),
    user_id: uuidSchema,
    roles: z.array(z.enum(['operations', 'executive'])).min(1).max(2),
    executive_domains: z.array(z.enum([
      'executive.workforce', 'executive.operations', 'executive.fleet',
      'executive.compliance', 'executive.requests', 'executive.summary',
      'executive.finance', 'executive.finance.payroll',
    ])).max(8).default([]),
  }).strict(),
  z.object({
    action: z.literal('actor_mapping_update'),
    mapping_id: uuidSchema,
    operations_enabled: z.boolean(),
    executive_enabled: z.boolean(),
    executive_domains: z.array(z.enum([
      'executive.workforce', 'executive.operations', 'executive.fleet',
      'executive.compliance', 'executive.requests', 'executive.summary',
      'executive.finance', 'executive.finance.payroll',
    ])).max(8),
    is_active: z.boolean(),
  }).strict(),
  z.object({ action: z.literal('alert_config_get') }).strict(),
  z.object({
    action: z.literal('alert_config_update'),
    is_enabled: z.boolean(),
    thresholds: z.array(z.number().refine(value => [120, 90, 60, 45, 30, 21, 15, 14, 7, 3, 1, 0, -1].includes(value))).min(1).max(10),
  }).strict(),
  z.object({
    action: z.literal('employee_test'),
    employee_id: uuidSchema,
  }).strict(),
  z.object({
    action: z.literal('broadcast'),
    // Leave employee_ids out to target every eligible linked employee. Supplying
    // ids powers the same screen's optional selection mode without a second API.
    employee_ids: z.array(uuidSchema).min(1).max(2_000).optional(),
    // Reserve room for a long employee name after {EMPLOYEE_NAME} is expanded;
    // Telegram's final message limit is 4,096 characters.
    text: z.string().trim().min(1).max(3_900)
      .refine((value) => value.includes('{EMPLOYEE_NAME}'), {
        message: 'broadcast text must include {EMPLOYEE_NAME}',
      }),
  }).strict(),
  z.object({
    action: z.literal('rider_daily_preview'),
    ...riderDailyRequestShape,
  }).strict(),
  z.object({
    action: z.literal('rider_daily_batch'),
    ...riderDailyRequestShape,
    // Admin-triggered correction: supersedes an existing send for that day.
    force: z.boolean().optional(),
  }).strict(),
  z.object({
    action: z.literal('violation_notice_preview'),
    ...violationNoticeRequestShape,
  }).strict(),
  z.object({
    action: z.literal('violation_notice_batch'),
    ...violationNoticeRequestShape,
    // Admin-triggered correction: supersedes today's notice for that rider.
    force: z.boolean().optional(),
  }).strict(),
  z.object({ action: z.literal('get_telegram_dashboard_stats') }).strict(),
  z.object({
    action: z.literal('get_rider_requests'),
    status: z.enum(['all', 'pending', 'resolved', 'rejected', 'cancelled']).optional(),
  }).strict(),
  z.object({
    action: z.literal('resolve_rider_request'),
    request_id: uuidSchema,
    decision: z.enum(['approve', 'reject']),
  }).strict(),
  // Deliberately a request id, not a file id. A raw file_id from the browser is
  // unauthorizable — there is nothing to check it against — so the photo action
  // names the request whose photo is wanted and the server reads the file id
  // from that row.
  z.object({
    action: z.literal('get_request_photo'),
    request_id: uuidSchema,
  }).strict(),
  // ── T3: data-update campaigns ────────────────────────────────────────────
  z.object({ action: z.literal('campaign_list') }).strict(),
  z.object({
    action: z.literal('campaign_create'),
    title: z.string().trim().min(1).max(200),
    // Allowlists re-validated server-side in telegramCampaigns.js against the
    // exact same sets — this schema only bounds shape/length, not membership.
    requested_fields: z.array(z.string()).max(10).optional(),
    requested_documents: z.array(z.string()).max(10).optional(),
    target_mode: z.enum(['all', 'selected']),
    employee_ids: z.array(uuidSchema).min(1).max(2_000).optional(),
  }).strict(),
  z.object({
    action: z.literal('campaign_send'),
    campaign_id: uuidSchema,
  }).strict(),
  z.object({
    action: z.literal('campaign_progress'),
    campaign_id: uuidSchema,
  }).strict(),
  // ── T3: private salary-slip delivery ─────────────────────────────────────
  z.object({
    action: z.literal('salary_slip_upload'),
    employee_id: uuidSchema,
    month_year: monthSchema,
    pdf_base64: z.string().min(1).max(bodyLimits.MAX_SLIP_BASE64_LENGTH),
  }).strict(),
  z.object({
    action: z.literal('salary_slip_payroll_status'),
    month_year: monthSchema,
    employee_ids: z.array(uuidSchema).min(1).max(2_000).optional(),
  }).strict(),
  z.object({
    action: z.literal('salary_slip_send_preview'),
    month_year: monthSchema,
    employee_ids: z.array(uuidSchema).min(1).max(2_000).optional(),
  }).strict(),
  z.object({
    action: z.literal('salary_slip_send_batch'),
    month_year: monthSchema,
    employee_ids: z.array(uuidSchema).min(1).max(2_000).optional(),
  }).strict(),
  z.object({
    action: z.literal('salary_slip_resend'),
    employee_id: uuidSchema,
    month_year: monthSchema,
  }).strict(),
  z.object({
    action: z.literal('salary_slip_delivery_log'),
    employee_id: uuidSchema.optional(),
    month_year: monthSchema.optional(),
  }).strict(),
]);

const telegramWebhookChatSchema = z.object({
  id: z.number().int().safe(),
  type: z.enum(['private', 'group', 'supergroup', 'channel']),
}).passthrough();

const telegramWebhookMessageSchema = z.object({
  message_id: z.number().int().nonnegative(),
  chat: telegramWebhookChatSchema,
  text: z.string().max(4096).optional(),
  caption: z.string().max(1024).optional(),
  photo: z.array(z.object({
    file_id: z.string().min(1).max(512),
    file_unique_id: z.string().max(512).optional(),
  }).passthrough()).max(20).optional(),
  document: z.object({
    file_id: z.string().min(1).max(512),
    file_unique_id: z.string().max(512).optional(),
    file_name: z.string().max(512).optional(),
    mime_type: z.string().max(256).optional(),
    file_size: z.number().int().nonnegative().optional(),
  }).passthrough().optional(),
}).passthrough();

const telegramWebhookUpdateSchema = z.object({
  update_id: z.number().int().nonnegative(),
  message: telegramWebhookMessageSchema.optional(),
  callback_query: z.object({
    id: z.string().min(1).max(256),
    data: z.string().max(64).optional(),
    message: telegramWebhookMessageSchema.optional(),
  }).passthrough().optional(),
}).passthrough().refine(
  ({ message, callback_query: callbackQuery }) => Boolean(message || callbackQuery),
  { message: 'expected a message or callback query' },
);

function formatValidationError(error) {
  const issue = error.issues[0];
  const field = issue?.path?.length ? issue.path.join('.') : 'request';
  return `Invalid ${field}: ${issue?.message ?? 'invalid value'}`;
}

function validate(schema, input) {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, value: parsed.data };
  return { ok: false, error: formatValidationError(parsed.error) };
}

export const validateSalaryRequest = (input) => validate(salaryRequestSchema, input);

export function validateAdminRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Invalid request: expected an object' };
  }
  const action = input.action || (input.password ? 'update_password' : undefined);
  const schema = adminRequestSchemas[action];
  if (!schema) return { ok: false, error: 'Invalid action: unsupported action' };
  return validate(schema, { ...input, action });
}

export const validateGroqRequest = (input) => validate(groqRequestSchema, input);
export const validateAiChatRequest = (input) => validate(aiChatRequestSchema, input);
export const validateAiAnalyticsRequest = (input) => validate(analyticsRequestSchema, input);
export const validateTelegramRequest = (input) => validate(telegramRequestSchema, input);
export const validateTelegramWebhookUpdate = (input) => validate(telegramWebhookUpdateSchema, input);
