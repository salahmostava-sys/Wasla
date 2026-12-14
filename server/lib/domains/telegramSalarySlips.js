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
 * resend uses a dedicated action whose database claim atomically supersedes the
 * prior success and inserts the new pending claim.
 */

import { createRequire } from 'node:module';
import { telegramT } from '../telegram/core/i18n.js';
import { resolveTelegramLocale } from '../telegram/core/locale.js';
import {
  ambiguousTelegramServerError,
  fetchTelegram,
  isAmbiguousTelegramError,
  readTelegramResponse,
  TELEGRAM_DOCUMENT_TIMEOUT_MS,
} from '../telegram/core/client.js';
import { writeTelegramAdminAudit } from '../telegram/audit.js';
import {
  BATCH_SEND_CONCURRENCY,
  chunkEmployeeIds,
  isTelegramAudienceEligible,
  mapWithConcurrency,
  readTelegramAudienceRows,
  uniqueEmployeeIds,
} from '../telegram/outbound/audience.js';
import { TelegramRequestError } from '../telegram/outbound/requestError.js';

const require = createRequire(import.meta.url);
const { logError, getErrorMessage } = require('../../../api/_lib.js');
const { MAX_SLIP_BYTES } = require('../../../api/_requestBodyLimits.js');

const PAYROLL_SLIPS_BUCKET = 'payroll-slips';
const PDF_MAGIC = Buffer.from('%PDF');

const slipStoragePath = (employeeId, monthYear) => `${employeeId}/${monthYear}.pdf`;

function isPrivateRiderChatId(value) {
  try {
    return BigInt(String(value)) > 0n;
  } catch {
    return false;
  }
}

/** %PDF magic header + size cap. Never trusts a client's own "this is a PDF" claim. */
function assertValidPdfBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new TelegramRequestError('The uploaded file is empty', 400);
  }
  if (buffer.length > MAX_SLIP_BYTES) {
    throw new TelegramRequestError('The salary slip PDF exceeds the 3 MiB size limit', 400);
  }
  if (!buffer.subarray(0, 4).equals(PDF_MAGIC)) {
    throw new TelegramRequestError('The uploaded file is not a valid PDF', 400);
  }
}

/**
 * Stores one employee's slip PDF for one payroll month.
 *
 * The browser posts the PDF it already generated (frontend's existing
 * jsPDF/generateSalarySlipBlob pipeline) as base64; nothing is accepted as a bare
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
  if (error) throw new Error(error.message);
  return (data ?? []).some((file) => file.name === `${monthYear}.pdf`);
}

function salaryPageRows(page) {
  return page.data ?? [];
}

async function loadSalaryChunk(adminClient, monthYear, chunk, data, pageSize, maxPages) {
  for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
    const start = pageIndex * pageSize;
    let query = adminClient.from('salary_records').select('employee_id').eq('month_year', monthYear);
    if (chunk) query = query.in('employee_id', chunk);
    const page = await query.order('employee_id').range(start, start + pageSize - 1);
    if (page.error) throw new Error(page.error.message);
    const rows = salaryPageRows(page);
    data.push(...rows);
    if (rows.length < pageSize) break;
  }
}

async function salaryIdsForSlips(adminClient, monthYear, employeeIds) {
  const data = [];
  const chunks = employeeIds?.length ? chunkEmployeeIds(employeeIds) : [null];
  for (const chunk of chunks) {
    await loadSalaryChunk(adminClient, monthYear, chunk, data, 1_000, 50);
  }
  return new Set(data.map(row => row.employee_id));
}

/**
 * Every candidate for a payroll month: every employee with a salary_records
 * row for it (the true "a slip could exist" population), plus any explicitly
 * requested employee that has none — so a wrong/ambiguous association is
 * reported as `slip_unavailable`, never silently dropped from the counts.
 */
async function readSlipCandidates(adminClient, monthYear, employeeIds) {
  const salaryEmployeeIds = await salaryIdsForSlips(adminClient, monthYear, employeeIds);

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
  if (!isPrivateRiderChatId(employee.telegram_chat_id)) return 'not_linked';
  if (!hasSalaryRecord) return 'slip_unavailable';
  if (!isTelegramAudienceEligible(employee)) return 'not_eligible';
  return 'ready';
}

async function readDeliveryRows(adminClient, monthYear, employeeIds, statuses) {
  const rows = [];
  const pageSize = 1_000;
  const chunks = employeeIds?.length
    ? Array.from({ length: Math.ceil(employeeIds.length / 200) }, (_, index) => employeeIds.slice(index * 200, (index + 1) * 200))
    : [null];
  for (const employeeChunk of chunks) {
    for (let start = 0; ; start += pageSize) {
      let query = adminClient
        .from('telegram_salary_slip_deliveries')
        .select('employee_id, status')
        .eq('month_year', monthYear)
        .in('status', statuses);
      if (employeeChunk) query = query.in('employee_id', employeeChunk);
      const { data, error } = await query.order('id').range(start, start + pageSize - 1);
      if (error) throw new Error(error.message);
      rows.push(...(data ?? []));
      if ((data ?? []).length < pageSize) break;
    }
  }
  return rows;
}

async function readDeliveryStates(adminClient, monthYear, employeeIds = null) {
  const [activeRows, failedRows] = await Promise.all([
    readDeliveryRows(adminClient, monthYear, employeeIds, ['pending', 'sent']),
    readDeliveryRows(adminClient, monthYear, employeeIds, ['failed']),
  ]);
  const activeSentIds = new Set();
  const successfulSentIds = new Set();
  const pendingIds = new Set();
  for (const row of activeRows) {
    if (row.status === 'pending' || row.status === 'sent') activeSentIds.add(row.employee_id);
    if (row.status === 'pending') pendingIds.add(row.employee_id);
    if (row.status === 'sent') successfulSentIds.add(row.employee_id);
  }
  return {
    activeSentIds,
    pendingIds,
    successfulSentIds,
    failedIds: new Set(failedRows.map((row) => row.employee_id)),
  };
}

function payrollDeliveryStatus(candidate, deliveryStates) {
  const employeeId = candidate.employee.id;
  if (!isPrivateRiderChatId(candidate.employee.telegram_chat_id)) return 'not_linked';
  if (deliveryStates.successfulSentIds.has(employeeId)) return 'sent';
  if (deliveryStates.pendingIds.has(employeeId)) return 'sending';
  if (deliveryStates.failedIds.has(employeeId)) return 'failed';
  return 'not_sent';
}

/** Lightweight row-level status for the Payroll table; it never reads PDF bytes or salary figures. */
async function readPayrollDeliveryStatuses(adminClient, request) {
  const employeeIds = Array.isArray(request.employee_ids) && request.employee_ids.length
    ? uniqueEmployeeIds(request.employee_ids)
    : null;
  const candidates = await readSlipCandidates(adminClient, request.month_year, employeeIds);
  const deliveryStates = await readDeliveryStates(
    adminClient,
    request.month_year,
    candidates.map((candidate) => candidate.employee.id),
  );
  return {
    month_year: request.month_year,
    rows: candidates.map((candidate) => ({
      employee_id: candidate.employee.id,
      delivery_status: payrollDeliveryStatus(candidate, deliveryStates),
    })),
  };
}

/** Reads exactly who would receive a slip and why others would not, without sending anything. */
async function previewSalarySlipSend(adminClient, request) {
  const monthYear = request.month_year;
  const employeeIds = Array.isArray(request.employee_ids) && request.employee_ids.length
    ? uniqueEmployeeIds(request.employee_ids)
    : null;

  const candidates = await readSlipCandidates(adminClient, monthYear, employeeIds);
  const deliveryStates = await readDeliveryStates(
    adminClient,
    monthYear,
    candidates.map((candidate) => candidate.employee.id),
  );

  const rows = await mapWithConcurrency(candidates, BATCH_SEND_CONCURRENCY, async (candidate) => {
    const baseStatus = candidateBaseStatus(candidate);
    const slipAvailable = baseStatus === 'slip_unavailable'
      ? false
      : await slipExists(adminClient, candidate.employee.id, monthYear);
    const status = baseStatus === 'ready' && deliveryStates.activeSentIds.has(candidate.employee.id)
      ? 'already_sent'
      : (baseStatus === 'ready' && !slipAvailable ? 'slip_unavailable' : baseStatus);

    return {
      employee_id: candidate.employee.id,
      employee_name: candidate.employee.name,
      telegram_linked: isPrivateRiderChatId(candidate.employee.telegram_chat_id),
      slip_available: slipAvailable,
      failed_previously: deliveryStates.failedIds.has(candidate.employee.id),
      delivery_status: payrollDeliveryStatus(candidate, deliveryStates),
      status,
    };
  });

  const eligibleRiders = candidates.filter((candidate) => (
    candidate.hasSalaryRecord
    && candidate.employee.telegram_notifications_enabled !== false
    && !['inactive', 'ended'].includes(candidate.employee.status)
    && !['absconded', 'terminated'].includes(candidate.employee.sponsorship_status)
  )).length;
  const linkedRiders = rows.filter((row) => row.telegram_linked).length;
  const pdfReady = rows.filter((row) => row.slip_available).length;
  const willSendNow = rows.filter((row) => row.status === 'ready').length;
  return {
    month_year: monthYear,
    requested: employeeIds?.length ?? rows.length,
    eligible_riders: eligibleRiders,
    linked_riders: linkedRiders,
    missing_telegram_link: rows.length - linkedRiders,
    pdf_ready: pdfReady,
    pdf_missing: rows.length - pdfReady,
    already_sent: rows.filter((row) => row.status === 'already_sent').length,
    failed_previously: rows.filter((row) => row.failed_previously).length,
    will_send_now: willSendNow,
    // T3 compatibility aliases; new Payroll UI uses the explicit names above.
    telegram_linked: linkedRiders,
    slip_available: pdfReady,
    ready: willSendNow,
    rows,
  };
}

/** Multipart upload straight to Telegram — the only salary-slip file-send call in this codebase. */
async function sendTelegramDocument(botToken, chatId, buffer, filename, caption) {
  if (!isPrivateRiderChatId(chatId)) {
    throw new TelegramRequestError('Salary slips require a private rider chat', 409);
  }
  const formData = new FormData();
  formData.append('chat_id', String(chatId));
  formData.append('caption', caption);
  formData.append('document', new Blob([buffer], { type: 'application/pdf' }), filename);

  const response = await fetchTelegram(
    `https://api.telegram.org/bot${botToken}/sendDocument`,
    { method: 'POST', body: formData },
    fetch,
    TELEGRAM_DOCUMENT_TIMEOUT_MS,
  );
  const payload = await readTelegramResponse(response);
  // A 5xx may still have delivered the slip: ambiguous, never a confirmed failure
  // that frees the claim for a duplicate send.
  const ambiguous = ambiguousTelegramServerError(response, payload);
  if (ambiguous) throw ambiguous;
  return { ok: response.ok && payload.ok === true, description: payload.description, messageId: payload.result?.message_id };
}

async function claimSlipSend(adminClient, employeeId, monthYear, storagePath, force, sentBy) {
  const { data, error } = await adminClient.rpc('claim_telegram_salary_slip_delivery', {
    p_employee_id: employeeId,
    p_month_year: monthYear,
    p_storage_path: storagePath,
    p_sent_by: sentBy ?? null,
    p_resend: force,
  });
  if (error) {
    if (error.code === '23505') return null; // Already sent/pending, and not a forced resend.
    throw new Error(error.message);
  }
  return data;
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

  let telegramAccepted = false;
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

    telegramAccepted = true;
    await settleSlipSend(adminClient, claimId, 'sent', { telegramMessageId: result.messageId });
    return { outcome: 'sent', employee_id: employee.id };
  } catch (error) {
    if (isAmbiguousTelegramError(error)) {
      // A lost response cannot prove Telegram rejected the upload. Keeping this
      // claim pending preserves the unique duplicate barrier until an operator
      // reviews the delivery; the explicit resend action also refuses pending.
      try {
        await settleSlipSend(adminClient, claimId, 'pending', { errorCode: 'delivery_state_unknown' });
      } catch (settlementError) {
        logError('Salary slip ambiguous-state settlement error', {
          employee_id: employee.id,
          month_year: monthYear,
          error: getErrorMessage(settlementError),
        });
      }
      logError('Salary slip delivery outcome is ambiguous', {
        employee_id: employee.id,
        month_year: monthYear,
      });
      return { outcome: 'failed', employee_id: employee.id, error_code: 'delivery_state_unknown' };
    }
    let deliveryStateUnknown = telegramAccepted;
    if (!telegramAccepted) {
      try {
        await settleSlipSend(adminClient, claimId, 'failed', { errorCode: 'unknown_error' });
      } catch (settlementError) {
        deliveryStateUnknown = true;
        logError('Salary slip failed-send settlement error', {
          employee_id: employee.id,
          month_year: monthYear,
          error: getErrorMessage(settlementError),
        });
      }
    }
    logError('Salary slip send error', { employee_id: employee.id, month_year: monthYear, error: getErrorMessage(error) });
    return {
      outcome: 'failed',
      employee_id: employee.id,
      error_code: deliveryStateUnknown ? 'delivery_state_unknown' : 'unknown_error',
    };
  }
}

/**
 * Sends to single/selected/all-eligible employees for one payroll month.
 *
 * Every candidate ends in sent, already_sent, failed or skipped — the counts
 * always add up to how many were requested, so nothing can silently vanish
 * from the report the way a naive "just count successes" tally would hide it.
 */
async function sendSalarySlipCandidates(adminClient, settings, monthYear, candidates, context, { force = false } = {}) {
  if (!settings?.bot_token) throw new TelegramRequestError('Telegram bot token is not configured', 503);
  if (!settings.enabled) throw new TelegramRequestError('Telegram notifications are disabled', 409);
  return mapWithConcurrency(candidates, BATCH_SEND_CONCURRENCY, async (candidate) => {
    const { employee, hasSalaryRecord } = candidate;
    if (!isPrivateRiderChatId(employee.telegram_chat_id)) {
      return { outcome: 'skipped', reason: 'not_linked', employee_id: employee.id };
    }
    if (!hasSalaryRecord) return { outcome: 'skipped', reason: 'slip_unavailable', employee_id: employee.id };
    if (!isTelegramAudienceEligible(employee)) return { outcome: 'skipped', reason: 'not_eligible', employee_id: employee.id };
    return sendSlipToEmployee(adminClient, settings, employee, monthYear, { sentBy: context?.actorUserId, force });
  });
}

async function batchSendSalarySlips(adminClient, settings, request, context) {
  const monthYear = request.month_year;
  const employeeIds = Array.isArray(request.employee_ids) && request.employee_ids.length
    ? uniqueEmployeeIds(request.employee_ids)
    : null;
  const candidates = await readSlipCandidates(adminClient, monthYear, employeeIds);
  const outcomes = await sendSalarySlipCandidates(adminClient, settings, monthYear, candidates, context);

  const summary = {
    month_year: monthYear,
    requested: employeeIds?.length ?? candidates.length,
    sent: outcomes.filter((outcome) => outcome.outcome === 'sent').length,
    already_sent: outcomes.filter((outcome) => outcome.outcome === 'already_sent').length,
    failed: outcomes.filter((outcome) => outcome.outcome === 'failed').length,
    skipped: outcomes.filter((outcome) => outcome.outcome === 'skipped').length,
    results: outcomes,
  };
  await writeTelegramAdminAudit(adminClient, {
    actorUserId: context.actorUserId,
    action: 'telegram_salary_slip_batch_completed',
    tableName: 'telegram_salary_slip_deliveries',
    meta: {
      period: monthYear,
      requested: summary.requested,
      sent: summary.sent,
      failed: summary.failed,
      skipped: summary.skipped,
      already_sent: summary.already_sent,
    },
  });
  return summary;
}

async function resendSalarySlip(adminClient, settings, request, context) {
  const candidates = await readSlipCandidates(adminClient, request.month_year, [request.employee_id]);
  const candidate = candidates[0];
  if (!candidate) throw new TelegramRequestError('Salary-slip recipient was not found', 404);
  const deliveryStates = await readDeliveryStates(adminClient, request.month_year, [request.employee_id]);
  if (!deliveryStates.successfulSentIds.has(request.employee_id)) {
    throw new TelegramRequestError('No successful salary-slip delivery exists to resend', 409);
  }
  await writeTelegramAdminAudit(adminClient, {
    actorUserId: context.actorUserId,
    action: 'telegram_salary_slip_resend_invoked',
    tableName: 'telegram_salary_slip_deliveries',
    meta: { period: request.month_year, employee_id: request.employee_id },
  });
  const outcomes = await sendSalarySlipCandidates(
    adminClient,
    settings,
    request.month_year,
    [candidate],
    context,
    { force: true },
  );
  return {
    month_year: request.month_year,
    requested: 1,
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
  if (request.action === 'salary_slip_payroll_status') return readPayrollDeliveryStatuses(adminClient, request);
  if (request.action === 'salary_slip_send_preview') return previewSalarySlipSend(adminClient, request);
  if (request.action === 'salary_slip_send_batch') return batchSendSalarySlips(adminClient, settings, request, context);
  if (request.action === 'salary_slip_resend') return resendSalarySlip(adminClient, settings, request, context);
  if (request.action === 'salary_slip_delivery_log') return readDeliveryLog(adminClient, request);
  throw new TelegramRequestError('Unknown salary slip action', 400);
}
