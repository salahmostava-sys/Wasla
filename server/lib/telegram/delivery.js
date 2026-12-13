import { redactDeep, redactTokens } from './core/redact.js';

const MAX_PREVIEW_LENGTH = 500;
export const SALARY_CATEGORIES = new Set(['salary_slip', 'payroll', 'payroll_summary']);
const RETRYABLE_SOURCES = new Set(['test', 'operations_alert', 'executive_summary', 'generic']);

function bounded(value, max = MAX_PREVIEW_LENGTH) {
  const text = String(value ?? '').trim();
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

export function sanitizeTelegramPreview({ category, text, documentType, metadata = {} }) {
  if (SALARY_CATEGORIES.has(category) || documentType === 'salary_slip') {
    const period = bounded(metadata.period ?? metadata.month_year ?? '');
    return period ? `Salary slip — ${period}` : 'Salary slip';
  }
  return bounded(redactTokens(String(text ?? '')));
}

export function buildTelegramDeliveryRow(input) {
  if (!input?.botRole || !input?.recipientType || !input?.category || !input?.source) {
    throw new TypeError('Telegram delivery requires role, recipient, category, and source');
  }
  if (!input.idempotencyKey) throw new TypeError('Telegram delivery requires an idempotency key');

  return {
    bot_role: input.botRole,
    recipient_type: input.recipientType,
    telegram_chat_id: input.telegramChatId === null || input.telegramChatId === undefined
      ? null
      : String(input.telegramChatId),
    employee_id: input.employeeId ?? null,
    campaign_id: input.campaignId ?? null,
    salary_slip_delivery_id: input.salarySlipDeliveryId ?? null,
    request_id: input.requestId ?? null,
    message_category: input.category,
    delivery_source: input.source,
    locale: input.locale ?? 'ar',
    safe_preview_text: sanitizeTelegramPreview({
      category: input.category,
      text: input.text,
      documentType: input.documentType,
      metadata: input.metadata,
    }),
    document_type: input.documentType ?? null,
    status: input.status ?? 'queued',
    attempt_count: input.attemptCount ?? 0,
    idempotency_key: input.idempotencyKey,
    metadata: redactDeep(input.metadata ?? {}),
  };
}

export function isTelegramDeliveryRetrySafe(delivery) {
  return delivery?.status === 'failed'
    && RETRYABLE_SOURCES.has(delivery.delivery_source)
    && !SALARY_CATEGORIES.has(delivery.message_category)
    && delivery.message_category !== 'callback';
}

export async function createTelegramDelivery(adminClient, input) {
  const row = buildTelegramDeliveryRow(input);
  const { data, error } = await adminClient
    .from('telegram_delivery_log')
    .insert(row)
    .select('*')
    .single();
  if (!error) return { delivery: data, created: true };
  if (error.code !== '23505') throw new Error(error.message);

  const existing = await adminClient
    .from('telegram_delivery_log')
    .select('*')
    .eq('idempotency_key', row.idempotency_key)
    .maybeSingle();
  if (existing.error) throw new Error(existing.error.message);
  return { delivery: existing.data, created: false };
}

export async function beginTelegramDeliveryAttempt(adminClient, deliveryId) {
  const { data, error } = await adminClient.rpc('begin_telegram_delivery_attempt', {
    p_delivery_id: deliveryId,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function settleTelegramDeliveryAttempt(adminClient, deliveryId, attemptNo, result) {
  const { data, error } = await adminClient.rpc('settle_telegram_delivery_attempt', {
    p_delivery_id: deliveryId,
    p_attempt_no: attemptNo,
    p_status: result.status,
    p_telegram_message_id: result.telegramMessageId ?? null,
    p_error_code: result.errorCode ?? null,
  });
  if (error) throw new Error(error.message);
  return data;
}
