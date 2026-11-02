/** Proactive rider alerts: document expiry and unacknowledged violations. */

import { telegramT } from '../core/i18n.js';
import { resolveTelegramLocale } from '../core/locale.js';
import { riyadhToday as riyadhDate } from '../core/time.js';
import { addDays, daysUntil, expiryLine, formatDate, formatNumber, throwIfError } from './common.js';

function dueSoon(isoDate, today) {
  if (!isoDate) return false;
  const remaining = daysUntil(isoDate, today);
  return remaining >= -30 && remaining <= 30;
}

async function reserveAlert(context, employee, messageType, text) {
  const reservationResponse = await context.adminClient.from('telegram_notification_logs').insert({
    employee_id: employee.id,
    chat_id: String(employee.telegram_chat_id),
    message_type: messageType,
    message_text: text,
    status: 'pending',
    channel: 'telegram',
    notification_date: context.today,
  }).select('id').maybeSingle();
  if (reservationResponse.error?.code === '23505') return null;
  return throwIfError(reservationResponse)?.id ?? null;
}

async function finishAlert(adminClient, logId, status, errorMessage = null) {
  if (!logId) return;
  const completionResponse = await adminClient.from('telegram_notification_logs').update({
    status,
    error_message: errorMessage,
  }).eq('id', logId);
  throwIfError(completionResponse);
}

function employeeDocumentLines(employee, vehicle, today, locale) {
  const candidates = [
    ['rider.doc.residency', employee.residency_expiry],
    ['rider.doc.license', employee.license_expiry],
    ['rider.doc.health_insurance', employee.health_insurance_expiry],
    ['rider.doc.vehicle_registration_named', vehicle?.registration_expiry],
    ['rider.doc.vehicle_insurance_named', vehicle?.insurance_expiry],
    ['rider.doc.vehicle_authorization_named', vehicle?.authorization_expiry],
  ];
  return candidates
    .filter(([, date]) => dueSoon(date, today))
    .map(([labelKey, date]) => expiryLine(labelKey, date, today, locale));
}

function proactiveViolationMessage(violations, locale) {
  const lines = [telegramT(locale, 'rider.alert.violations_title')];
  const currency = telegramT(locale, 'rider.value.currency_sar');
  const buttons = [];
  violations.slice(0, 5).forEach((violation, index) => {
    lines.push('', telegramT(locale, 'rider.violations.entry', {
      index: index + 1,
      amount: formatNumber(violation.amount, 2),
      currency,
      date: formatDate(violation.incident_date, locale),
    }));
    if (violation.note) lines.push(violation.note.slice(0, 200));
    buttons.push([{
      text: telegramT(locale, 'rider.violations.ack_button', { index: index + 1 }),
      callback_data: `violation_ack:${violation.id}`,
    }]);
  });
  return { text: lines.join('\n'), replyMarkup: { inline_keyboard: buttons } };
}

async function sendReservedAlert(context, employee, messageType, message) {
  let logId;
  try {
    logId = await reserveAlert(context, employee, messageType, message.text);
  } catch {
    // A reservation failure (other than the expected duplicate, which
    // returns null above) must not reject this worker's promise — that
    // would abort the whole Promise.all batch in deliverRiderAlerts and
    // discard the outcomes of every other in-flight job.
    return 'failed';
  }
  if (!logId) return 'skipped';
  try {
    await context.sendMessage(employee.telegram_chat_id, message.text, { replyMarkup: message.replyMarkup });
    await finishAlert(context.adminClient, logId, 'sent');
    return 'sent';
  } catch (error) {
    await finishAlert(context.adminClient, logId, 'failed', error instanceof Error ? error.message.slice(0, 500) : 'Unknown error');
    return 'failed';
  }
}

async function alertRecipients(adminClient) {
  const recipientsResponse = await adminClient
    .from('employees')
    .select('id, name, telegram_chat_id, telegram_notifications_enabled, preferred_language, residency_expiry, license_expiry, health_insurance_expiry')
    .eq('status', 'active')
    .not('telegram_chat_id', 'is', null)
    .limit(2000);
  return (throwIfError(recipientsResponse) ?? [])
    .filter(({ telegram_notifications_enabled: enabled }) => enabled !== false);
}

async function assignedVehiclesByEmployee(adminClient, employeeIds) {
  const assignmentsResponse = await adminClient
    .from('vehicle_assignments')
    .select('employee_id, vehicles(id, registration_expiry, insurance_expiry, authorization_expiry)')
    .in('employee_id', employeeIds)
    .is('returned_at', null)
    .is('end_date', null);
  const assignments = throwIfError(assignmentsResponse) ?? [];
  return new Map(assignments.map((assignment) => [assignment.employee_id, assignment.vehicles]));
}

async function recentViolations(adminClient, employeeIds, today) {
  const recentFrom = `${addDays(today, -30)}T00:00:00.000Z`;
  const violationsResponse = await adminClient
    .from('external_deductions')
    .select('id, employee_id, amount, incident_date, note, created_at')
    .in('employee_id', employeeIds)
    .eq('type', 'fine')
    .gte('created_at', recentFrom)
    .order('created_at', { ascending: false })
    .limit(5000);
  return throwIfError(violationsResponse) ?? [];
}

async function acknowledgedViolationIds(adminClient, violationIds) {
  if (!violationIds.length) return new Set();
  const acknowledgementsResponse = await adminClient
    .from('telegram_violation_acknowledgements')
    .select('violation_id')
    .in('violation_id', violationIds);
  return new Set((throwIfError(acknowledgementsResponse) ?? []).map(({ violation_id: id }) => id));
}

async function unacknowledgedViolationsByEmployee(adminClient, employeeIds, today) {
  const violations = await recentViolations(adminClient, employeeIds, today);
  const violationIds = violations.map(({ id }) => id);
  const acknowledged = await acknowledgedViolationIds(adminClient, violationIds);
  const violationsByEmployee = new Map();
  violations.filter(({ id }) => !acknowledged.has(id)).forEach((violation) => {
    const rows = violationsByEmployee.get(violation.employee_id) ?? [];
    rows.push(violation);
    violationsByEmployee.set(violation.employee_id, rows);
  });
  return violationsByEmployee;
}

function alertMessagesForEmployee(employee, vehicle, violations, today, locale) {
  const messages = [];
  const documentLines = employeeDocumentLines(employee, vehicle, today, locale);
  if (documentLines.length) {
    messages.push({
      type: 'document_expiry',
      message: {
        text: [
          telegramT(locale, 'rider.alert.documents_title'),
          ...documentLines,
          '',
          telegramT(locale, 'rider.alert.documents_footer'),
        ].join('\n'),
      },
    });
  }
  if (violations.length) {
    messages.push({
      type: 'unacknowledged_violations',
      message: proactiveViolationMessage(violations, locale),
    });
  }
  return messages;
}

function pendingRiderAlerts(employees, vehicleByEmployee, violationsByEmployee, today) {
  const pendingAlerts = [];
  for (const employee of employees) {
    // An outbound alert has no inbound message, so there is no Telegram `language_code`
    // to read — the employee's recorded preference is the only signal, and Arabic is the
    // fallback. Resolved per employee so one batch can send both languages.
    const locale = resolveTelegramLocale({
      employeePreferredLanguage: employee.preferred_language,
    });
    const messages = alertMessagesForEmployee(
      employee,
      vehicleByEmployee.get(employee.id),
      violationsByEmployee.get(employee.id) ?? [],
      today,
      locale,
    );
    messages.forEach((alert) => pendingAlerts.push({ employee, alert }));
  }
  return pendingAlerts;
}

async function deliverRiderAlerts(options, pendingAlerts) {
  const deliveryTotals = { sent: 0, skipped: 0, failed: 0 };
  let nextAlert = 0;
  const workerCount = Math.min(5, pendingAlerts.length);
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (nextAlert < pendingAlerts.length) {
      const job = pendingAlerts[nextAlert];
      nextAlert += 1;
      const outcome = await sendReservedAlert(
        options, job.employee, job.alert.type, job.alert.message,
      );
      deliveryTotals[outcome] += 1;
    }
  }));
  return deliveryTotals;
}

export async function sendProactiveRiderAlerts(options) {
  const today = options.today ?? riyadhDate();
  const employees = await alertRecipients(options.adminClient);
  if (!employees.length) return { recipients: 0, sent: 0, skipped: 0, failed: 0 };
  const employeeIds = employees.map(({ id }) => id);
  const [vehicleByEmployee, violationsByEmployee] = await Promise.all([
    assignedVehiclesByEmployee(options.adminClient, employeeIds),
    unacknowledgedViolationsByEmployee(options.adminClient, employeeIds, today),
  ]);
  const pendingAlerts = pendingRiderAlerts(employees, vehicleByEmployee, violationsByEmployee, today);
  const deliveryTotals = await deliverRiderAlerts({ ...options, today }, pendingAlerts);
  return { recipients: employees.length, ...deliveryTotals };
}
