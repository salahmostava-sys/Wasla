/** Resolving a rider request: promoting submitted documents and the transactional RPC. */

import { telegramT } from '../core/i18n.js';
import {
  callTelegramBotEnvelope,
  detectAllowedDocumentMime,
  fetchTelegramFile,
  readBoundedResponseBytes,
  sendTelegramMessage,
} from '../core/client.js';
import { resolveTelegramLocale } from '../core/locale.js';
import { hasEffectiveWaslaPermission, resolveTelegramActor } from '../actors.js';
import { DOCUMENT_REQUEST_COLUMNS, REQUEST_TYPES_BY_MODULE, RIDER_REQUEST_TYPES } from './catalog.js';

const DOCUMENT_MIME_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

function documentExtensionFor(mimeType, telegramFilePath) {
  if (mimeType && DOCUMENT_MIME_EXTENSIONS[mimeType]) return DOCUMENT_MIME_EXTENSIONS[mimeType];
  const fromPath = /\.([a-zA-Z0-9]+)$/u.exec(telegramFilePath ?? '')?.[1];
  return fromPath ? fromPath.toLowerCase() : 'jpg';
}

/**
 * Downloads a rider-submitted document from Telegram and uploads it into the
 * canonical `employee-documents` bucket, returning the resulting storage path.
 *
 * Runs BEFORE resolve_telegram_rider_request: Postgres cannot call the Telegram
 * or Storage APIs, so the RPC only ever receives a path already sitting in the
 * bucket, never a client-declared one. Mirrors getRiderRequestPhoto's download
 * (bot token stays server-side) but writes the bytes to Storage instead of
 * returning them.
 */
const MAX_RIDER_DOCUMENT_BYTES = 10 * 1024 * 1024;

function validateRiderFile(fileResponse) {
  if (!fileResponse?.ok || !fileResponse?.result?.file_path) {
    throw new Error('Telegram document file not found or expired');
  }
  if (typeof fileResponse.result.file_size === 'number' && fileResponse.result.file_size > MAX_RIDER_DOCUMENT_BYTES) {
    throw new Error('Telegram document exceeds maximum allowed size');
  }
}

function resolveRiderMime(bytes, request) {
  const detectedMime = detectAllowedDocumentMime(bytes);
  const resolvedMime = detectedMime ?? request.telegram_document_mime_type;
  if (!resolvedMime || !DOCUMENT_MIME_EXTENSIONS[resolvedMime]) {
    throw new Error('Unsupported rider document file type');
  }
  return resolvedMime;
}

async function promoteRiderDocument(adminClient, request, {
  botToken, callBot, fetchImpl,
}) {
  const fileResponse = await callBot(botToken, 'getFile', { file_id: request.telegram_photo_file_id }, fetchImpl);
  validateRiderFile(fileResponse);

  const fileFetchResponse = await fetchTelegramFile(botToken, fileResponse.result.file_path, { fetchImpl });
  if (!fileFetchResponse.ok) throw new Error('Telegram document could not be downloaded');

  const bytes = await readBoundedResponseBytes(fileFetchResponse, MAX_RIDER_DOCUMENT_BYTES);
  const resolvedMime = resolveRiderMime(bytes, request);

  const buffer = Buffer.from(bytes);
  const extension = documentExtensionFor(resolvedMime, fileResponse.result.file_path);
  const slot = request.request_type.replace('document_update_', '');
  const storagePath = `${request.employee_id}/${slot}-telegram-${Date.now()}.${extension}`;

  const { error: uploadError } = await adminClient.storage
    .from('employee-documents')
    .upload(storagePath, buffer, {
      contentType: resolvedMime,
      upsert: true,
    });
  if (uploadError) throw new Error(uploadError.message);

  return storagePath;
}

async function readRiderRequest(adminClient, requestId) {
  const { data: request, error: readError } = await adminClient
    .from('telegram_rider_requests')
    .select('*, employees(id, name, telegram_chat_id, preferred_language)')
    .eq('id', requestId)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  return request;
}

function canPromoteRequest(request, decision, safeAllowedTypes) {
  if (!request || decision !== 'approve') return false;
  if (request.status && request.status !== 'pending') return false;
  return isAllowedDocument(request.request_type, safeAllowedTypes);
}

function isAllowedDocument(type, safeAllowedTypes) {
  return Boolean(DOCUMENT_REQUEST_COLUMNS[type] && safeAllowedTypes.includes(type));
}

async function promoteIfAllowed(adminClient, request, decision, safeAllowedTypes, { botToken, callBotOverride, fetchImpl }) {
  if (!canPromoteRequest(request, decision, safeAllowedTypes)) return null;
  if (!botToken) throw new Error('Cannot approve a document update without a configured bot token');
  const callBot = callBotOverride ?? callTelegramBotEnvelope;
  return await promoteRiderDocument(adminClient, request, { botToken, callBot, fetchImpl });
}

async function handleResolutionFailure(error, outcome, cleanupPromotedDocument) {
  if (error) {
    await cleanupPromotedDocument();
    // WS011 is the RPC's "type not in allowed set". Surfaced as a refusal rather
    // than a crash so the caller can report it, but never as a success.
    if (error.code === 'WS011') return { success: false, reason: 'forbidden_request_type' };
    throw new Error(error.message);
  }
  if (outcome?.applied !== true) {
    await cleanupPromotedDocument();
    if (outcome?.outcome === 'already_resolved') {
      return { success: false, reason: 'already_resolved', status: outcome.current_status };
    }
    return { success: false, reason: 'not_found' };
  }
  return null;
}

async function notifyRiderOfDecision(request, outcome, riderChatId, botToken, fetchImpl) {
  if (riderChatId && botToken) {
    const noticeLocale = resolveTelegramLocale({ employeePreferredLanguage: request?.employees?.preferred_language });
    const noticeKey = outcome.current_status === 'resolved'
      ? 'rider.notice.request_approved'
      : 'rider.notice.request_rejected';
    try {
      await sendTelegramMessage(botToken, riderChatId, telegramT(noticeLocale, noticeKey), { fetchImpl });
    } catch {
      // The decision is already applied; a notification failure must not undo it.
    }
  }
}

/**
 * Resolves one rider request through the transactional RPC.
 *
 * Everything that used to happen here as separate statements — read, check
 * pending, write attendance or IBAN, mark resolved — now happens inside
 * resolve_telegram_rider_request under a row lock. Two things that were broken
 * are fixed by that move rather than by anything in this file:
 *
 *  - a crash between the attendance write and the status update left attendance
 *    recorded against a still-pending request, so approving again wrote it twice;
 *  - two administrators approving simultaneously both read status = 'pending'
 *    and both applied the effect.
 *
 * `allowedTypes` is the caller's authorized request types. It is passed into the
 * transaction and checked against the row's real request_type under lock, so an
 * attendance-scoped caller cannot resolve an iban_update by guessing its id.
 * Callers that omit it get the attendance/settings-free default of nothing,
 * which fails closed.
 *
 * `botToken` drives two T3 additions, both best-effort towards the rider but
 * mandatory for the document case:
 *  - a document_update_* approval MUST promote the file before the RPC runs —
 *    without a token there is nothing to call Telegram with, so this throws
 *    rather than marking the request resolved with no file actually moved;
 *  - every resolution (old types included) then notifies the rider, in their
 *    own language, replacing the admin-group callback path's previous
 *    hardcoded-Arabic notice. A failure here is swallowed: the decision has
 *    already been applied and must not be undone by a delivery hiccup.
 */
export async function resolveRiderRequest(adminClient, {
  requestId,
  decision,
  allowedTypes,
  resolvedBy = null,
  resolvedByAdminName,
  botToken = null,
  callBot: callBotOverride,
  fetchImpl,
}) {
  const request = await readRiderRequest(adminClient, requestId);

  const safeAllowedTypes = Array.isArray(allowedTypes) ? allowedTypes : [];
  const promotedDocumentPath = await promoteIfAllowed(adminClient, request, decision, safeAllowedTypes, { botToken, callBotOverride, fetchImpl });

  const cleanupPromotedDocument = async () => {
    if (!promotedDocumentPath || !adminClient.storage?.from) return;
    try {
      await adminClient.storage.from('employee-documents').remove([promotedDocumentPath]);
    } catch {
      // Best-effort cleanup of orphaned storage artifact.
    }
  };

  const { data, error } = await adminClient.rpc('resolve_telegram_rider_request', {
    p_request_id: requestId,
    p_decision: decision,
    p_allowed_types: safeAllowedTypes,
    p_resolved_by: resolvedBy,
    p_resolved_by_label: resolvedByAdminName ?? null,
    p_resolution_note: null,
    p_promoted_document_path: promotedDocumentPath,
  });

  const outcome = Array.isArray(data) ? data[0] : data;
  const failure = await handleResolutionFailure(error, outcome, cleanupPromotedDocument);
  if (failure) return failure;
  return finishResolution(request, outcome, botToken, fetchImpl);
}

async function finishResolution(request, outcome, botToken, fetchImpl) {
  const riderChatId = request?.telegram_chat_id || request?.employees?.telegram_chat_id;
  await notifyRiderOfDecision(request, outcome, riderChatId, botToken, fetchImpl);

  return {
    success: true,
    status: outcome.current_status,
    request,
    employeeName: request?.employees?.name ?? 'المندوب',
    riderChatId,
  };
}

/**
 * The request types `userId` holds `field` (can_view to open the queue, can_edit to
 * resolve) on: the union of the owning modules, by the effective permission rule.
 */
export async function readRequestTypesByPermission(adminClient, userId, field = 'can_edit') {
  const allowed = new Set();
  for (const [module, types] of Object.entries(REQUEST_TYPES_BY_MODULE)) {
    // settings owns every type, so a settings editor needs no further lookups.
    if (allowed.size === RIDER_REQUEST_TYPES.length) break;
    if (await hasEffectiveWaslaPermission(adminClient, userId, { key: module, field })) {
      for (const type of types) allowed.add(type);
    }
  }
  return [...allowed];
}

/** The Wasla user id behind the reviewer, or null when they are not an active, linked user. */
async function resolveReviewerUserId(adminClient, reviewer, requireOperationsLink) {
  if (reviewer?.kind === 'dashboard') return reviewer.userId || null;
  if (reviewer?.kind !== 'telegram') return null;
  const telegramUserId = reviewer.telegramUserId;
  if (telegramUserId === null || telegramUserId === undefined || String(telegramUserId).trim() === '') return null;
  // Being in the admin group is a Telegram fact, not a Wasla authorization: the
  // presser must map (verified, active) to an active Wasla user. The shared admin
  // group additionally requires the link to carry the operations role.
  const actor = await resolveTelegramActor(adminClient, telegramUserId, requireOperationsLink ? { role: 'operations' } : {});
  return actor?.userId && actor.isActive === true ? actor.userId : null;
}

/**
 * Best-effort removal of the approve/reject buttons from the admin-group notice.
 * A failure here never fails or undoes the decision, which is already applied.
 */
async function clearNoticeButtons(transport, notice) {
  const base = { chat_id: notice.chatId, message_id: notice.messageId, reply_markup: { inline_keyboard: [] } };
  try {
    // Plain text, no parse_mode: the text Telegram hands back has its markup already
    // stripped and quotes rider input, and @usernames broke legacy Markdown.
    if (notice.caption && transport?.editMessageCaption) {
      await transport.editMessageCaption({ ...base, caption: notice.caption + (notice.decisionNote ?? '') });
    } else if (notice.text && transport?.editMessageText) {
      await transport.editMessageText({ ...base, text: notice.text + (notice.decisionNote ?? '') });
    } else if (transport?.editMessageReplyMarkup) {
      await transport.editMessageReplyMarkup(base);
    }
  } catch {
    // Decision already applied.
  }
}

/**
 * The one rider-request review, used by the Telegram callback buttons AND the
 * dashboard action. Returns `{ status, reason?, currentStatus?, result? }` where
 * status is 'approved' | 'rejected' | 'forbidden' | 'not_found' | 'already_resolved'
 * (`result` is the raw resolveRiderRequest outcome for adapters that must echo it).
 *
 * ONE authorization rule for both reviewer kinds. `reviewer` is
 * `{ kind: 'telegram', telegramUserId }` (mapped through the verified actor link) or
 * `{ kind: 'dashboard', userId }`. The user must hold the EFFECTIVE can_edit
 * permission (inactive profile denies; Super Admin allows; an explicit
 * user_permissions row is authoritative, deny included; a missing row denies)
 * on a module that owns the request's TYPE (REQUEST_TYPES_BY_MODULE), and the type
 * must be in RIDER_REQUEST_TYPES. Forbidden reasons: 'no_permission' (no module)
 * and 'forbidden_request_type' (not owned by the reviewer's modules).
 *
 * `notice` ({ chatId, messageId, caption?, text?, decisionNote? }) is the admin-group
 * message carrying the buttons. When present, the buttons are removed after a
 * decision through `transport` (editMessageReplyMarkup, or editMessageCaption /
 * editMessageText when the notice carries its original body), best-effort. Only the
 * Telegram callback path knows it (from the callback query). The dashboard passes
 * none because no stored reference to the group notice exists, so after a dashboard
 * decision the group message keeps live buttons (issue #68, open).
 */
export async function reviewRiderRequest(adminClient, {
  reviewer,
  requestId,
  decision,
  transport,
  notice = null,
  requireOperationsLink = true,
  resolvedByLabel = null,
  botToken = null,
  fetchImpl,
  resolve = resolveRiderRequest,
}) {
  const userId = await resolveReviewerUserId(adminClient, reviewer, requireOperationsLink);
  const allowedTypes = userId ? await readRequestTypesByPermission(adminClient, userId, 'can_edit') : [];
  if (allowedTypes.length === 0) return { status: 'forbidden', reason: 'no_permission' };

  const { data: stored, error: readError } = await adminClient
    .from('telegram_rider_requests')
    .select('id, request_type')
    .eq('id', requestId)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!stored) return { status: 'not_found' };
  if (!RIDER_REQUEST_TYPES.includes(stored.request_type) || !allowedTypes.includes(stored.request_type)) {
    return { status: 'forbidden', reason: 'forbidden_request_type' };
  }

  const result = await resolve(adminClient, {
    requestId,
    decision,
    allowedTypes,
    resolvedBy: userId,
    resolvedByAdminName: resolvedByLabel ?? undefined,
    botToken,
    fetchImpl,
  });

  if (!result.success) {
    if (result.reason === 'already_resolved') {
      return { status: 'already_resolved', currentStatus: result.status, result };
    }
    if (result.reason === 'forbidden_request_type') {
      return { status: 'forbidden', reason: 'forbidden_request_type', result };
    }
    return { status: 'not_found', result };
  }

  if (notice) await clearNoticeButtons(transport, notice);
  return { status: decision === 'approve' ? 'approved' : 'rejected', result };
}
