import {
  beginTelegramDeliveryAttempt,
  createTelegramDelivery,
  settleTelegramDeliveryAttempt,
} from './delivery.js';
import { callTelegramBotEnvelope } from './core/client.js';

const DAY_MS = 86_400_000;

function isoDay(value) {
  return Date.parse(`${value}T00:00:00.000Z`);
}

export function thresholdForDaysRemaining(daysRemaining, thresholds) {
  if (!Array.isArray(thresholds)) return null;
  if (daysRemaining < 0) return thresholds.includes(-1) ? 'expired' : null;
  return thresholds.includes(daysRemaining) ? String(daysRemaining) : null;
}

function addDateAlert(alerts, {
  subjectType, subjectId, subjectName, category, documentNameAr, documentNameEn,
  expiryDate, today, thresholds, cost = null,
}) {
  if (!expiryDate) return;
  const daysRemaining = Math.round((isoDay(expiryDate) - isoDay(today)) / DAY_MS);
  const threshold = thresholdForDaysRemaining(daysRemaining, thresholds);
  if (threshold === null) return;
  alerts.push({
    alertKey: `${subjectType}:${subjectId}:${category}:${expiryDate}:${threshold}`,
    subjectType,
    subjectId: String(subjectId),
    subjectName,
    category,
    documentNameAr,
    documentNameEn,
    expiryDate,
    daysRemaining,
    threshold,
    cost: cost !== null && cost !== undefined && Number.isFinite(Number(cost)) ? Number(cost) : null,
  });
}

export function buildOperationsExpiryAlerts({
  today, thresholds, employees = [], vehicles = [], platformAccounts = [],
}) {
  const alerts = [];
  for (const employee of employees) {
    addDateAlert(alerts, { subjectType: 'employee', subjectId: employee.id, subjectName: employee.name, category: 'residency', documentNameAr: 'الإقامة', documentNameEn: 'Residency', expiryDate: employee.residency_expiry, today, thresholds });
    addDateAlert(alerts, { subjectType: 'employee', subjectId: employee.id, subjectName: employee.name, category: 'driving_license', documentNameAr: 'رخصة القيادة', documentNameEn: 'Driving licence', expiryDate: employee.license_expiry, today, thresholds });
    addDateAlert(alerts, { subjectType: 'employee', subjectId: employee.id, subjectName: employee.name, category: 'health_insurance', documentNameAr: 'التأمين الصحي', documentNameEn: 'Health insurance', expiryDate: employee.health_insurance_expiry, today, thresholds });
  }
  for (const vehicle of vehicles) {
    const name = vehicle.plate_number_en || vehicle.plate_number || vehicle.id;
    addDateAlert(alerts, { subjectType: 'vehicle', subjectId: vehicle.id, subjectName: name, category: 'insurance', documentNameAr: 'تأمين المركبة', documentNameEn: 'Vehicle insurance', expiryDate: vehicle.insurance_expiry, today, thresholds });
    addDateAlert(alerts, { subjectType: 'vehicle', subjectId: vehicle.id, subjectName: name, category: 'registration', documentNameAr: 'استمارة المركبة', documentNameEn: 'Vehicle registration', expiryDate: vehicle.registration_expiry, today, thresholds });
    addDateAlert(alerts, { subjectType: 'vehicle', subjectId: vehicle.id, subjectName: name, category: 'authorization', documentNameAr: 'تفويض المركبة', documentNameEn: 'Vehicle authorization', expiryDate: vehicle.authorization_expiry, today, thresholds });
  }
  for (const account of platformAccounts) {
    addDateAlert(alerts, { subjectType: 'platform_account', subjectId: account.id, subjectName: account.account_username || account.id, category: 'iqama', documentNameAr: 'إقامة حساب المنصة', documentNameEn: 'Platform-account Iqama', expiryDate: account.iqama_expiry_date, today, thresholds, cost: account.iqama_cost });
  }
  return alerts;
}

export function formatOperationsAlert(alert, mode = 'ar') {
  const remainingAr = alert.daysRemaining < 0 ? `منتهي منذ ${Math.abs(alert.daysRemaining)} يوم` : `متبقي ${alert.daysRemaining} يوم`;
  const remainingEn = alert.daysRemaining < 0 ? `Expired ${Math.abs(alert.daysRemaining)} days ago` : `${alert.daysRemaining} days remaining`;
  const costAr = alert.cost === null ? 'التكلفة غير متاحة' : `التكلفة: ${alert.cost}`;
  const costEn = alert.cost === null ? 'Cost unavailable' : `Cost: ${alert.cost}`;
  const ar = [`تنبيه تشغيلي`, `الموظف/الأصل: ${alert.subjectName}`, `المستند: ${alert.documentNameAr}`, `تاريخ الانتهاء: ${alert.expiryDate}`, remainingAr, costAr].join('\n');
  const en = [`Operations alert`, `Employee/asset: ${alert.subjectName}`, `Document: ${alert.documentNameEn}`, `Expiry date: ${alert.expiryDate}`, remainingEn, costEn].join('\n');
  if (mode === 'en') return en;
  if (mode === 'bilingual') return `${ar}\n\n${en}`;
  return ar;
}

function riyadhToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

async function readAlertInputs(adminClient, today, thresholds) {
  const farthest = Math.max(...thresholds.filter((value) => value >= 0), 0);
  const horizon = new Date(isoDay(today) + farthest * DAY_MS).toISOString().slice(0, 10);
  const [employees, vehicles, accounts] = await Promise.all([
    adminClient.from('employees')
      .select('id, name, residency_expiry, license_expiry, health_insurance_expiry')
      .eq('status', 'active')
      .or(`residency_expiry.lte.${horizon},license_expiry.lte.${horizon},health_insurance_expiry.lte.${horizon}`),
    adminClient.from('vehicles')
      .select('id, plate_number, plate_number_en, insurance_expiry, registration_expiry, authorization_expiry')
      .or(`insurance_expiry.lte.${horizon},registration_expiry.lte.${horizon},authorization_expiry.lte.${horizon}`),
    adminClient.from('employee_apps')
      .select('id, account_username, iqama_expiry_date')
      .not('iqama_expiry_date', 'is', null).lte('iqama_expiry_date', horizon),
  ]);
  for (const result of [employees, vehicles, accounts]) if (result.error) throw new Error(result.error.message);
  return buildOperationsExpiryAlerts({
    today, thresholds, employees: employees.data, vehicles: vehicles.data, platformAccounts: accounts.data,
  });
}

export async function sendOperationsAlerts({ adminClient, settings, botToken, now = new Date() }) {
  if (!settings?.operations_group_id || !botToken || settings.enabled === false) {
    return { sent: 0, failed: 0, skipped: 0, reason: 'not_configured' };
  }
  const configResult = await adminClient.from('telegram_operations_alert_config')
    .select('is_enabled, thresholds').eq('id', true).maybeSingle();
  if (configResult.error) throw new Error(configResult.error.message);
  if (!configResult.data?.is_enabled) return { sent: 0, failed: 0, skipped: 0, reason: 'disabled' };

  const today = riyadhToday(now);
  const alerts = await readAlertInputs(adminClient, today, configResult.data.thresholds);
  const totals = { sent: 0, failed: 0, skipped: 0 };
  for (const alert of alerts) {
    const text = formatOperationsAlert(alert, settings.group_language_mode);
    const created = await createTelegramDelivery(adminClient, {
      botRole: 'operations', recipientType: 'operations_group', telegramChatId: settings.operations_group_id,
      category: `${alert.category}_expiry`, source: 'operations_alert',
      locale: settings.group_language_mode ?? 'ar', text,
      idempotencyKey: `operations-alert:${alert.alertKey}`,
      metadata: { subject_type: alert.subjectType, subject_id: alert.subjectId, expiry_date: alert.expiryDate, threshold: alert.threshold },
    });
    if (!created.created) { totals.skipped += 1; continue; }
    const reserved = await adminClient.from('telegram_alert_deliveries').insert({
      alert_key: alert.alertKey, alert_category: `${alert.category}_expiry`,
      subject_type: alert.subjectType, subject_id: alert.subjectId,
      threshold_key: alert.threshold, delivery_id: created.delivery.id,
    });
    if (reserved.error?.code === '23505') { totals.skipped += 1; continue; }
    if (reserved.error) throw new Error(reserved.error.message);

    const attempt = await beginTelegramDeliveryAttempt(adminClient, created.delivery.id);
    try {
      const envelope = await callTelegramBotEnvelope(botToken, 'sendMessage', {
        chat_id: String(settings.operations_group_id), text,
      });
      if (envelope?.ok !== true) throw new Error('telegram_rejected');
      await settleTelegramDeliveryAttempt(adminClient, created.delivery.id, attempt, {
        status: 'sent', telegramMessageId: envelope.result?.message_id,
      });
      totals.sent += 1;
    } catch (error) {
      await settleTelegramDeliveryAttempt(adminClient, created.delivery.id, attempt, {
        status: 'failed', errorCode: error?.message === 'telegram_rejected' ? 'telegram_rejected' : 'transport_error',
      });
      totals.failed += 1;
    }
  }
  return totals;
}
