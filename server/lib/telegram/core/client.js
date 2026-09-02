const TELEGRAM_API_BASE = 'https://api.telegram.org';
export const TELEGRAM_REQUEST_TIMEOUT_MS = 15_000;
export const TELEGRAM_DOCUMENT_TIMEOUT_MS = 30_000;

export class TelegramWebhookError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'TelegramWebhookError';
    this.status = status;
  }
}

async function readTelegramResponse(response) {
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new TelegramWebhookError('Telegram returned an invalid response', 502);
    }
    throw error;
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
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut || error?.name === 'AbortError') {
      throw new TelegramWebhookError('Telegram request timed out', 504);
    }
    if (error instanceof TypeError) {
      throw new TelegramWebhookError('Telegram service is unavailable', 502);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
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
