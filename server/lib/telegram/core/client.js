import { riderKeyboard } from './riderMenu.js';

const TELEGRAM_API_BASE = 'https://api.telegram.org';
export const TELEGRAM_REQUEST_TIMEOUT_MS = 15_000;
export const TELEGRAM_DOCUMENT_TIMEOUT_MS = 30_000;
export const TELEGRAM_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const TELEGRAM_DELIVERY_OUTCOME = Object.freeze({
  CONFIRMED_FAILURE: 'confirmed_failure',
  AMBIGUOUS: 'ambiguous',
});

export class TelegramWebhookError extends Error {
  constructor(message, status, { deliveryOutcome = TELEGRAM_DELIVERY_OUTCOME.CONFIRMED_FAILURE } = {}) {
    super(message);
    this.name = 'TelegramWebhookError';
    this.status = status;
    this.deliveryOutcome = deliveryOutcome;
  }
}

export function isAmbiguousTelegramError(error) {
  return error instanceof TelegramWebhookError
    && error.deliveryOutcome === TELEGRAM_DELIVERY_OUTCOME.AMBIGUOUS;
}

export async function readTelegramResponse(response) {
  try {
    return await response.json();
  } catch {
    throw new TelegramWebhookError('Telegram returned an invalid response', 502, {
      deliveryOutcome: TELEGRAM_DELIVERY_OUTCOME.AMBIGUOUS,
    });
  }
}

/** Fetch Telegram with a bounded deadline; message-producing calls are not retried. */
export async function fetchTelegram(
  url,
  init = {},
  fetchImpl = fetch,
  timeoutMs = TELEGRAM_REQUEST_TIMEOUT_MS,
) {
  const controller = new AbortController();
  const callerSignal = init.signal;
  const abortFromCaller = () => controller.abort(callerSignal?.reason);
  if (callerSignal?.aborted) abortFromCaller();
  else callerSignal?.addEventListener('abort', abortFromCaller, { once: true });
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut || error?.name === 'AbortError') {
      throw new TelegramWebhookError('Telegram request timed out', 504, {
        deliveryOutcome: TELEGRAM_DELIVERY_OUTCOME.AMBIGUOUS,
      });
    }
    if (error instanceof TypeError) {
      throw new TelegramWebhookError('Telegram service is unavailable', 502, {
        deliveryOutcome: TELEGRAM_DELIVERY_OUTCOME.AMBIGUOUS,
      });
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    callerSignal?.removeEventListener('abort', abortFromCaller);
  }
}

async function postTelegramBot(botToken, method, payload, fetchImpl) {
  const response = await fetchTelegram(`${TELEGRAM_API_BASE}/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, fetchImpl);
  const envelope = await readTelegramResponse(response);
  return { response, envelope: response.ok ? envelope : { ...envelope, ok: false } };
}

export async function callTelegramBotEnvelope(botToken, method, payload, fetchImpl = fetch) {
  return (await postTelegramBot(botToken, method, payload, fetchImpl)).envelope;
}

/**
 * The one rule for a reply that is not a success: an HTTP 5xx means Telegram failed
 * while handling the call, so the message may still have gone out. That is not a
 * confirmed rejection and must never be resent blindly. Returns the ambiguous error
 * for such a reply and null otherwise; 4xx (including 429) stay confirmed failures,
 * which the caller classifies itself.
 */
export function ambiguousTelegramServerError(response, envelope) {
  if (response.ok && envelope?.ok === true) return null;
  if (!(response.status >= 500)) return null;
  return new TelegramWebhookError(envelope?.description || 'Telegram rejected the request', 502, {
    deliveryOutcome: TELEGRAM_DELIVERY_OUTCOME.AMBIGUOUS,
  });
}

export async function callTelegramBot(botToken, method, payload, fetchImpl = fetch) {
  const { response, envelope } = await postTelegramBot(botToken, method, payload, fetchImpl);
  if (envelope?.ok !== true) {
    throw ambiguousTelegramServerError(response, envelope)
      ?? new TelegramWebhookError(envelope?.description || 'Telegram rejected the request', 502);
  }
  return envelope.result;
}

/**
 * Sends one message.
 *
 * No `parse_mode`, and that is load-bearing rather than an omission: these messages
 * interpolate rider- and operator-controlled values — names, violation notes, vehicle
 * data — and with no parse mode there is no markup for any of them to break out of.
 * Turning Markdown on would mean escaping every interpolated value at every call site.
 *
 * `options.keyboard` asks for the rider reply keyboard. It takes the locale so the
 * keyboard is drawn in the rider's language; `options.locale` defaults to Arabic, which
 * is the behaviour every caller had before locales existed.
 */
export async function sendTelegramMessage(botToken, chatId, text, options = {}) {
  return callTelegramBot(botToken, 'sendMessage', {
    chat_id: chatId,
    text,
    ...(options.replyMarkup
      ? { reply_markup: options.replyMarkup }
      : options.keyboard ? { reply_markup: riderKeyboard(options.locale) } : {}),
  }, options.fetchImpl);
}

/**
 * Fetches the bytes endpoint for a Telegram file path under the bounded deadline.
 * Returns the raw Response so a caller can keep its own status mapping. The URL holds
 * the bot token, but fetchTelegram never puts it in a thrown message.
 */
export function fetchTelegramFile(botToken, filePath, {
  fetchImpl = fetch,
  timeoutMs = TELEGRAM_DOCUMENT_TIMEOUT_MS,
  signal,
} = {}) {
  return fetchTelegram(`${TELEGRAM_API_BASE}/file/bot${botToken}/${filePath}`, signal ? { signal } : {}, fetchImpl, timeoutMs);
}

/** Read a fetch Response body up to `maxBytes`, aborting if exceeded. */
export async function readBoundedResponseBytes(response, maxBytes = TELEGRAM_MAX_FILE_BYTES, { signal } = {}) {
  const declared = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new TelegramWebhookError('Telegram file exceeds maximum allowed size', 413);
  }
  if (!response.body || typeof response.body.getReader !== 'function') {
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > maxBytes) {
      throw new TelegramWebhookError('Telegram file exceeds maximum allowed size', 413);
    }
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  // A reader-locked stream cannot be cancelled through response.body, so a
  // deadline must cancel the reader itself to release the connection.
  const cancelOnAbort = () => { void reader.cancel?.().catch(() => {}); };
  if (signal?.aborted) cancelOnAbort();
  else signal?.addEventListener('abort', cancelOnAbort, { once: true });
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        throw new TelegramWebhookError('Telegram file exceeds maximum allowed size', 413);
      }
      chunks.push(Buffer.from(value));
    }
    return new Uint8Array(Buffer.concat(chunks, total));
  } finally {
    signal?.removeEventListener('abort', cancelOnAbort);
    await reader.cancel?.().catch(() => {});
  }
}

/** Validates file magic bytes and returns canonical MIME type (or null if unsupported). */
export function detectAllowedDocumentMime(bytes) {
  if (!bytes || bytes.byteLength < 4) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (bytes.byteLength >= 8
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (bytes.byteLength >= 12
    && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return 'image/webp';
  }
  // PDF: %PDF-
  if (bytes.byteLength >= 5
    && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) {
    return 'application/pdf';
  }
  return null;
}

/** getFile, then download the file, both under the bounded deadline and byte cap. */
export async function downloadTelegramFile(botToken, fileId, {
  fetchImpl = fetch,
  timeoutMs = TELEGRAM_DOCUMENT_TIMEOUT_MS,
  maxBytes = 20 * 1024 * 1024,
} = {}) {
  const getFileResponse = await fetchTelegram(`${TELEGRAM_API_BASE}/bot${botToken}/getFile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_id: fileId }),
  }, fetchImpl, timeoutMs);
  const envelope = await readTelegramResponse(getFileResponse);
  if (!getFileResponse.ok || envelope?.ok !== true) {
    throw new TelegramWebhookError(envelope?.description || 'Telegram rejected the request', 502);
  }
  const filePath = envelope.result?.file_path;
  if (!filePath || typeof filePath !== 'string') {
    throw new TelegramWebhookError('Telegram file path is unavailable', 404);
  }
  if (typeof envelope.result?.file_size === 'number' && envelope.result.file_size > maxBytes) {
    throw new TelegramWebhookError('Telegram file exceeds maximum allowed size', 413);
  }
  // fetchTelegram's deadline ends once headers arrive, so a slow body would be
  // unbounded. This second deadline covers the whole download including the body.
  const controller = new AbortController();
  let timedOut = false;
  let rejectOnTimeout;
  const timedOutPromise = new Promise((_, reject) => { rejectOnTimeout = reject; });
  timedOutPromise.catch(() => {});
  const deadline = setTimeout(() => {
    timedOut = true;
    controller.abort();
    rejectOnTimeout(new TelegramWebhookError('Telegram request timed out', 504, {
      deliveryOutcome: TELEGRAM_DELIVERY_OUTCOME.AMBIGUOUS,
    }));
  }, timeoutMs);
  let response;
  try {
    response = await Promise.race([
      fetchTelegramFile(botToken, filePath, { fetchImpl, timeoutMs, signal: controller.signal }),
      timedOutPromise,
    ]);
    if (!response.ok) throw new TelegramWebhookError('Failed to download Telegram file', 502);
    const bytes = await Promise.race([readBoundedResponseBytes(response, maxBytes, { signal: controller.signal }), timedOutPromise]);
    return { bytes, filePath };
  } catch (error) {
    if (timedOut) {
      throw new TelegramWebhookError('Telegram request timed out', 504, {
        deliveryOutcome: TELEGRAM_DELIVERY_OUTCOME.AMBIGUOUS,
      });
    }
    throw error;
  } finally {
    clearTimeout(deadline);
  }
}
