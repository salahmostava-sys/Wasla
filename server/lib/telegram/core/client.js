import { riderKeyboard } from './riderMenu.js';

const TELEGRAM_API_BASE = 'https://api.telegram.org';
export const TELEGRAM_REQUEST_TIMEOUT_MS = 15_000;
export const TELEGRAM_DOCUMENT_TIMEOUT_MS = 30_000;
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
} = {}) {
  return fetchTelegram(`${TELEGRAM_API_BASE}/file/bot${botToken}/${filePath}`, {}, fetchImpl, timeoutMs);
}

/** getFile, then download the file, both under the bounded deadline. */
export async function downloadTelegramFile(botToken, fileId, {
  fetchImpl = fetch,
  timeoutMs = TELEGRAM_DOCUMENT_TIMEOUT_MS,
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
  const response = await fetchTelegramFile(botToken, filePath, { fetchImpl, timeoutMs });
  if (!response.ok) throw new TelegramWebhookError('Failed to download Telegram file', 502);
  return { bytes: new Uint8Array(await response.arrayBuffer()), filePath };
}
