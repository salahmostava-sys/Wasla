/** Rider violation acknowledgement (the inline-button callback). */

import { telegramT } from '../core/i18n.js';
import { TELEGRAM_DEFAULT_LOCALE } from '../core/locale.js';
import { throwIfError } from './common.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

async function riderOwnsViolation(adminClient, employeeId, violationId) {
  const ownershipResponse = await adminClient
    .from('external_deductions')
    .select('id')
    .eq('id', violationId)
    .eq('employee_id', employeeId)
    .eq('type', 'fine')
    .maybeSingle();
  return Boolean(throwIfError(ownershipResponse));
}

async function recordViolationAcknowledgement(context, employeeId, violationId, messageId) {
  const acknowledgementResponse = await context.adminClient.from('telegram_violation_acknowledgements').insert({
    violation_id: violationId,
    employee_id: employeeId,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: messageId,
  });
  if (acknowledgementResponse.error && acknowledgementResponse.error.code !== '23505') {
    throw new Error(acknowledgementResponse.error.message);
  }
}

export async function acknowledgeRiderViolation(context, employee, callbackQuery) {
  const locale = context.locale ?? TELEGRAM_DEFAULT_LOCALE;
  // The callback payload is parsed, never translated. The id is what ownership is
  // checked against below, so it has to survive verbatim.
  const match = /^violation_ack:([0-9a-f-]+)$/iu.exec(callbackQuery.data ?? '');
  if (!match || !UUID_PATTERN.test(match[1])) return { ignored: true };
  const violationId = match[1];
  if (!await riderOwnsViolation(context.adminClient, employee.id, violationId)) {
    await context.callBot('answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: telegramT(locale, 'rider.violations.not_yours'),
      show_alert: true,
    });
    return { handled: true };
  }
  await recordViolationAcknowledgement(
    context, employee.id, violationId, callbackQuery.message?.message_id ?? null,
  );
  await context.callBot('answerCallbackQuery', {
    callback_query_id: callbackQuery.id,
    text: telegramT(locale, 'rider.violations.ack_recorded'),
  });
  return { handled: true };
}
