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

export async function callTelegramBotEnvelope(botToken, method, payload, fetchImpl = fetch) {
  const response = await fetchTelegram(`${TELEGRAM_API_BASE}/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, fetchImpl);
  const envelope = await readTelegramResponse(response);
  return response.ok ? envelope : { ...envelope, ok: false };
}

export async function callTelegramBot(botToken, method, payload, fetchImpl = fetch) {
  const envelope = await callTelegramBotEnvelope(botToken, method, payload, fetchImpl);
  if (envelope?.ok !== true) {
    throw new TelegramWebhookError(envelope?.description || 'Telegram rejected the request', 502);
  }
  return envelope.result;
}
