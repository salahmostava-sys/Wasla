/** Proactive rider alerts: document expiry and unacknowledged violations. */

import { telegramT } from '../core/i18n.js';
import { resolveTelegramLocale } from '../core/locale.js';
import { riyadhToday as riyadhDate } from '../core/time.js';
import { deliverOnce } from '../outbound/notificationLog.js';
import { BATCH_SEND_CONCURRENCY, chunkEmployeeIds, mapWithConcurrency } from '../outbound/audience.js';
import { addDays, daysUntil, expiryLine, formatDate, formatNumber, throwIfError } from './common.js';

function dueSoon(isoDate, today) {
  if (!isoDate) return false;
  const remaining = daysUntil(isoDate, today);
  return remaining >= -30 && remaining <= 30;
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
  try {
    const { outcome } = await deliverOnce(context.adminClient, {
      claimKey: {
        employeeId: employee.id,
        chatId: employee.telegram_chat_id,
        messageType,
        text: message.text,
        notificationDate: context.today,
      },
      send: () => context.sendMessage(employee.telegram_chat_id, message.text, { replyMarkup: message.replyMarkup }),
    });
    // An ambiguous send keeps its claim in the ledger (no resend); the summary
    // counts it as failed because delivery was not confirmed.
    return outcome === 'ambiguous' ? 'failed' : outcome;
  } catch {
    // A ledger failure (anything other than the expected already-claimed case,
    // which deliverOnce reports as 'skipped') must not reject this worker's
    // promise — that would abort the whole Promise.all batch in
    // deliverRiderAlerts and discard the outcomes of every other in-flight job.
    return 'failed';
  }
}

const RIDER_ALERT_PAGE_SIZE = 1000;
const RIDER_ALERT_MAX_PAGES = 10;

async function readRecipientPage(adminClient, from) {
  let query = adminClient
    .from('employees')
    .select('id, name, telegram_chat_id, telegram_notifications_enabled, sponsorship_status, preferred_language, residency_expiry, license_expiry, health_insurance_expiry')
    .eq('status', 'active')
    .not('telegram_chat_id', 'is', null);
  if (typeof query.order === 'function') query = query.order('id');
  const response = typeof query.range === 'function'
    ? await query.range(from, from + RIDER_ALERT_PAGE_SIZE - 1)
    : await query.limit(2000);
  const chunk = throwIfError(response) ?? [];
  return { chunk, query };
}

async function alertRecipients(adminClient) {
  const allRows = [];
  for (let page = 0; page < RIDER_ALERT_MAX_PAGES; page++) {
    const from = page * RIDER_ALERT_PAGE_SIZE;
    const { chunk, query } = await readRecipientPage(adminClient, from);
    allRows.push(...chunk);
    if (typeof query.range !== 'function' || chunk.length < RIDER_ALERT_PAGE_SIZE) break;
  }
  return allRows.filter(({ telegram_notifications_enabled: enabled, sponsorship_status: sponsorship }) => (
    enabled !== false && sponsorship !== 'terminated' && sponsorship !== 'absconded'
  ));
}

async function assignedVehiclesByEmployee(adminClient, employeeIds) {
  const chunks = chunkEmployeeIds(employeeIds);
  const pages = await mapWithConcurrency(chunks, BATCH_SEND_CONCURRENCY, async (chunk) => {
    const response = await adminClient
      .from('vehicle_assignments')
      .select('employee_id, vehicles(id, registration_expiry, insurance_expiry, authorization_expiry)')
      .in('employee_id', chunk)
      .is('returned_at', null)
      .is('end_date', null);
    return throwIfError(response) ?? [];
  });
  return new Map(pages.flat().map((assignment) => [assignment.employee_id, assignment.vehicles]));
}

async function recentViolations(adminClient, employeeIds, today) {
  const recentFrom = `${addDays(today, -30)}T00:00:00.000Z`;
  const chunks = chunkEmployeeIds(employeeIds);
  const pages = await mapWithConcurrency(chunks, BATCH_SEND_CONCURRENCY, async (chunk) => {
    const response = await adminClient
      .from('external_deductions')
      .select('id, employee_id, amount, incident_date, note, created_at')
      .in('employee_id', chunk)
      .eq('type', 'fine')
      .gte('created_at', recentFrom)
      .order('created_at', { ascending: false })
      .limit(1000);
    return throwIfError(response) ?? [];
  });
  return pages.flat().sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
}

async function acknowledgedViolationIds(adminClient, violationIds) {
  if (!violationIds.length) return new Set();
  const chunks = chunkEmployeeIds(violationIds);
  const pages = await mapWithConcurrency(chunks, BATCH_SEND_CONCURRENCY, async (chunk) => {
    const response = await adminClient
      .from('telegram_violation_acknowledgements')
      .select('violation_id')
      .in('violation_id', chunk);
    return throwIfError(response) ?? [];
  });
  return new Set(pages.flat().map(({ violation_id: id }) => id));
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
  await mapWithConcurrency(pendingAlerts, BATCH_SEND_CONCURRENCY, async (job) => {
    const outcome = await sendReservedAlert(
      options, job.employee, job.alert.type, job.alert.message,
    );
    deliveryTotals[outcome] += 1;
  });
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
