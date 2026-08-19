/**
 * T3: private salary-slip delivery via the Rider Bot.
 *
 * The PDF is generated client-side exactly as it already is for print/export
 * (frontend/modules/salaries — jsPDF, no server-side render pipeline exists in
 * this repo). This module never calculates payroll; it only validates an
 * uploaded PDF, resolves the ONE recipient a slip may ever reach — the
 * employee's own private rider chat, resolved server-side from employee_id,
 * never from a client-supplied chat id — and sends it. See T3 sections 30-48.
 *
 * Delivery is claim-then-send, mirroring telegram_notification_logs' pattern in
 * telegram.js: a 'pending' row is inserted first (the unique index on
 * (employee_id, month_year) WHERE status IN ('pending','sent') is what makes a
 * double-fired send safe), then settled to 'sent' or 'failed'. A deliberate
 * resend (`force`) supersedes the prior row instead of being silently blocked.
 */

import { createRequire } from 'node:module';
import { telegramT } from '../telegram/core/i18n.js';
import { resolveTelegramLocale } from '../telegram/core/locale.js';
import {
  BATCH_SEND_CONCURRENCY,
  TelegramRequestError,
  isTelegramAudienceEligible,
  mapWithConcurrency,
  readTelegramAudienceRows,
  uniqueEmployeeIds,
} from './telegram.js';

const require = createRequire(import.meta.url);
const { logError, getErrorMessage } = require('../../../api/_lib.js');

const PAYROLL_SLIPS_BUCKET = 'payroll-slips';
const MAX_SLIP_BYTES = 5 * 1024 * 1024;
const PDF_MAGIC = Buffer.from('%PDF');

const slipStoragePath = (employeeId, monthYear) => `${employeeId}/${monthYear}.pdf`;

/** %PDF magic header + size cap. Never trusts a client's own "this is a PDF" claim. */
function assertValidPdfBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new TelegramRequestError('The uploaded file is empty', 400);
  }
  if (buffer.length > MAX_SLIP_BYTES) {
    throw new TelegramRequestError('The salary slip PDF exceeds the size limit', 400);
  }
  if (!buffer.subarray(0, 4).equals(PDF_MAGIC)) {
    throw new TelegramRequestError('The uploaded file is not a valid PDF', 400);
  }
}

/**
 * Stores one employee's slip PDF for one payroll month.
 *
 * The browser posts the PDF it already generated (frontend's existing
 * jsPDF/exportSlipToBlob pipeline) as base64; nothing is accepted as a bare
 * "trust me, this is a PDF" flag or a client-supplied storage path — the path
 * is always {employee_id}/{month_year}.pdf, decided here.
 */
async function uploadSalarySlip(adminClient, request) {
  const employeeId = request.employee_id;
  const monthYear = request.month_year;

  const { data: salaryRecord, error: salaryError } = await adminClient
    .from('salary_records')
    .select('id')
    .eq('employee_id', employeeId)
    .eq('month_year', monthYear)
    .maybeSingle();
  if (salaryError) throw new Error(salaryError.message);
  if (!salaryRecord) throw new TelegramRequestError('No salary record exists for this employee and month', 404);

  let buffer;
  try {
    buffer = Buffer.from(request.pdf_base64, 'base64');
  } catch {
    throw new TelegramRequestError('The uploaded file is not valid base64', 400);
  }
  assertValidPdfBuffer(buffer);

  const storagePath = slipStoragePath(employeeId, monthYear);
  const { error: uploadError } = await adminClient.storage
    .from(PAYROLL_SLIPS_BUCKET)
    .upload(storagePath, buffer, { contentType: 'application/pdf', upsert: true });
  if (uploadError) throw new Error(uploadError.message);

  return { employee_id: employeeId, month_year: monthYear, uploaded: true };
}

async function slipExists(adminClient, employeeId, monthYear) {
  const { data, error } = await adminClient.storage
    .from(PAYROLL_SLIPS_BUCKET)
    .list(employeeId, { search: `${monthYear}.pdf` });
  if (error) return false;
  return (data ?? []).some((file) => file.name === `${monthYear}.pdf`);
}

/**
 * Every candidate for a payroll month: every employee with a salary_records
 * row for it (the true "a slip could exist" population), plus any explicitly
 * requested employee that has none — so a wrong/ambiguous association is
 * reported as `slip_unavailable`, never silently dropped from the counts.
 */
async function readSlipCandidates(adminClient, monthYear, employeeIds) {
  let query = adminClient.from('salary_records').select('employee_id').eq('month_year', monthYear);
  if (employeeIds?.length) query = query.in('employee_id', employeeIds);
  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const salaryEmployeeIds = new Set((data ?? []).map((row) => row.employee_id));
  const candidateIds = [...salaryEmployeeIds];
  if (employeeIds?.length) {
    for (const id of employeeIds) if (!salaryEmployeeIds.has(id)) candidateIds.push(id);
  }
  if (candidateIds.length === 0) return [];

  const employees = await readTelegramAudienceRows(adminClient, candidateIds);
  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));

  return candidateIds.map((id) => ({
    employee: employeeById.get(id) ?? {
      id, name: null, telegram_chat_id: null, telegram_notifications_enabled: null,
      status: null, sponsorship_status: null, preferred_language: null,
    },
    hasSalaryRecord: salaryEmployeeIds.has(id),
  }));
}

function candidateBaseStatus(candidate) {
  const { employee, hasSalaryRecord } = candidate;
  if (!employee.telegram_chat_id) return 'not_linked';
  if (!hasSalaryRecord) return 'slip_unavailable';
  if (!isTelegramAudienceEligible(employee)) return 'not_eligible';
  return 'ready';
}

/** Reads exactly who would receive a slip and why others would not, without sending anything. */
async function previewSalarySlipSend(adminClient, request) {
  const monthYear = request.month_year;
  const employeeIds = Array.isArray(request.employee_ids) && request.employee_ids.length
    ? uniqueEmployeeIds(request.employee_ids)
    : null;

  const candidates = await readSlipCandidates(adminClient, monthYear, employeeIds);
  const { data: sentRows, error: sentError } = await adminClient
    .from('telegram_salary_slip_deliveries')
    .select('employee_id')
    .eq('month_year', monthYear)
    .in('status', ['pending', 'sent']);
  if (sentError) throw new Error(sentError.message);
  const alreadySentIds = new Set((sentRows ?? []).map((row) => row.employee_id));

  const rows = await mapWithConcurrency(candidates, BATCH_SEND_CONCURRENCY, async (candidate) => {
    const baseStatus = candidateBaseStatus(candidate);
    const slipAvailable = baseStatus === 'slip_unavailable'
      ? false
      : await slipExists(adminClient, candidate.employee.id, monthYear);
    const status = baseStatus === 'ready' && !slipAvailable
      ? 'slip_unavailable'
      : (baseStatus === 'ready' && alreadySentIds.has(candidate.employee.id) ? 'already_sent' : baseStatus);

    return {
      employee_id: candidate.employee.id,
      employee_name: candidate.employee.name,
      telegram_linked: Boolean(candidate.employee.telegram_chat_id),
      slip_available: slipAvailable,
      status,
    };
  });

  return {
    month_year: monthYear,
    requested: employeeIds?.length ?? rows.length,
    telegram_linked: rows.filter((row) => row.telegram_linked).length,
    slip_available: rows.filter((row) => row.slip_available).length,
    already_sent: rows.filter((row) => row.status === 'already_sent').length,
    ready: rows.filter((row) => row.status === 'ready').length,
    rows,
  };
}

/** Multipart upload straight to Telegram — the only file-send call in this codebase. */
async function sendTelegramDocument(botToken, chatId, buffer, filename, caption) {
  const formData = new FormData();
  formData.append('chat_id', String(chatId));
  formData.append('caption', caption);
  formData.append('document', new Blob([buffer], { type: 'application/pdf' }), filename);

  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, { method: 'POST', body: formData });
  } catch (error) {
    if (error instanceof TypeError) throw new TelegramRequestError('Telegram service is unavailable', 502);
    throw error;
  }
  const payload = await response.json();
  return { ok: response.ok && payload.ok === true, description: payload.description, messageId: payload.result?.message_id };
}

async function supersedeSlipSend(adminClient, employeeId, monthYear) {
  const { error } = await adminClient
    .from('telegram_salary_slip_deliveries')
    .update({ status: 'superseded' })
    .eq('employee_id', employeeId)
    .eq('month_year', monthYear)
    .in('status', ['pending', 'sent']);
  if (error) throw new Error(error.message);
}

async function claimSlipSend(adminClient, employeeId, monthYear, storagePath, force, sentBy) {
  if (force) await supersedeSlipSend(adminClient, employeeId, monthYear);

  const { data, error } = await adminClient
    .from('telegram_salary_slip_deliveries')
    .insert({
      employee_id: employeeId, month_year: monthYear, storage_path: storagePath, status: 'pending', sent_by: sentBy ?? null,
    })
    .select('id')
    .single();
  if (error) {
    if (error.code === '23505') return null; // Already sent/pending, and not a forced resend.
    throw new Error(error.message);
  }
  return data.id;
}

async function settleSlipSend(adminClient, claimId, status, { telegramMessageId = null, errorCode = null } = {}) {
  const { error } = await adminClient
    .from('telegram_salary_slip_deliveries')
    .update({
      status,
      telegram_message_id: telegramMessageId,
      error_code: errorCode,
      sent_at: status === 'sent' ? new Date().toISOString() : null,
    })
    .eq('id', claimId);
  if (error) throw new Error(error.message);
}

async function sendSlipToEmployee(adminClient, settings, employee, monthYear, { sentBy, force }) {
  const storagePath = slipStoragePath(employee.id, monthYear);
  const claimId = await claimSlipSend(adminClient, employee.id, monthYear, storagePath, force, sentBy);
  if (claimId === null) return { outcome: 'already_sent', employee_id: employee.id };

  try {
    const { data: fileBlob, error: downloadError } = await adminClient.storage
      .from(PAYROLL_SLIPS_BUCKET)
      .download(storagePath);
    if (downloadError || !fileBlob) {
      await settleSlipSend(adminClient, claimId, 'failed', { errorCode: 'slip_unavailable' });
      return { outcome: 'failed', employee_id: employee.id, error_code: 'slip_unavailable' };
    }

    const buffer = Buffer.from(await fileBlob.arrayBuffer());
    try {
      assertValidPdfBuffer(buffer);
    } catch {
      await settleSlipSend(adminClient, claimId, 'failed', { errorCode: 'invalid_pdf' });
      return { outcome: 'failed', employee_id: employee.id, error_code: 'invalid_pdf' };
    }

    const locale = resolveTelegramLocale({ employeePreferredLanguage: employee.preferred_language });
    const caption = telegramT(locale, 'rider.salary_slip.caption', { name: employee.name, month: monthYear });
    const result = await sendTelegramDocument(settings.bot_token, employee.telegram_chat_id, buffer, `${monthYear}.pdf`, caption);

    if (!result.ok) {
      await settleSlipSend(adminClient, claimId, 'failed', { errorCode: 'telegram_rejected' });
      logError('Salary slip Telegram send rejected', { employee_id: employee.id, month_year: monthYear });
      return { outcome: 'failed', employee_id: employee.id, error_code: 'telegram_rejected' };
    }

    await settleSlipSend(adminClient, claimId, 'sent', { telegramMessageId: result.messageId });
    return { outcome: 'sent', employee_id: employee.id };
  } catch (error) {
    await settleSlipSend(adminClient, claimId, 'failed', { errorCode: 'unknown_error' }).catch(() => {});
    logError('Salary slip send error', { employee_id: employee.id, month_year: monthYear, error: getErrorMessage(error) });
    return { outcome: 'failed', employee_id: employee.id, error_code: 'unknown_error' };
  }
}

/**
 * Sends to single/selected/all-eligible employees for one payroll month.
 *
 * Every candidate ends in sent, already_sent, failed or skipped — the counts
 * always add up to how many were requested, so nothing can silently vanish
 * from the report the way a naive "just count successes" tally would hide it.
 */
async function batchSendSalarySlips(adminClient, settings, request, context) {
  if (!settings?.bot_token) throw new TelegramRequestError('Telegram bot token is not configured', 503);
  if (!settings.enabled) throw new TelegramRequestError('Telegram notifications are disabled', 409);

  const monthYear = request.month_year;
  const employeeIds = Array.isArray(request.employee_ids) && request.employee_ids.length
    ? uniqueEmployeeIds(request.employee_ids)
    : null;
  const force = request.force === true;

  const candidates = await readSlipCandidates(adminClient, monthYear, employeeIds);
  const outcomes = await mapWithConcurrency(candidates, BATCH_SEND_CONCURRENCY, async (candidate) => {
    const { employee, hasSalaryRecord } = candidate;
    if (!employee.telegram_chat_id) return { outcome: 'skipped', reason: 'not_linked', employee_id: employee.id };
    if (!hasSalaryRecord) return { outcome: 'skipped', reason: 'slip_unavailable', employee_id: employee.id };
    if (!isTelegramAudienceEligible(employee)) return { outcome: 'skipped', reason: 'not_eligible', employee_id: employee.id };
    if (!await slipExists(adminClient, employee.id, monthYear)) {
      return { outcome: 'skipped', reason: 'slip_unavailable', employee_id: employee.id };
    }
    return sendSlipToEmployee(adminClient, settings, employee, monthYear, { sentBy: context.actorUserId, force });
  });

  return {
    month_year: monthYear,
    requested: employeeIds?.length ?? candidates.length,
    sent: outcomes.filter((outcome) => outcome.outcome === 'sent').length,
    already_sent: outcomes.filter((outcome) => outcome.outcome === 'already_sent').length,
    failed: outcomes.filter((outcome) => outcome.outcome === 'failed').length,
    skipped: outcomes.filter((outcome) => outcome.outcome === 'skipped').length,
    results: outcomes,
  };
}

async function readDeliveryLog(adminClient, request) {
  let query = adminClient
    .from('telegram_salary_slip_deliveries')
    .select('id, employee_id, month_year, status, telegram_message_id, error_code, sent_by, sent_at, created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  if (request.employee_id) query = query.eq('employee_id', request.employee_id);
  if (request.month_year) query = query.eq('month_year', request.month_year);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function executeTelegramSalarySlipAction(adminClient, settings, request, context) {
  if (request.action === 'salary_slip_upload') return uploadSalarySlip(adminClient, request);
  if (request.action === 'salary_slip_send_preview') return previewSalarySlipSend(adminClient, request);
  if (request.action === 'salary_slip_send_batch') return batchSendSalarySlips(adminClient, settings, request, context);
  if (request.action === 'salary_slip_delivery_log') return readDeliveryLog(adminClient, request);
  throw new TelegramRequestError('Unknown salary slip action', 400);
}
