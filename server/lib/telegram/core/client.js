const TELEGRAM_API_BASE = 'https://api.telegram.org';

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

export async function callTelegramBotEnvelope(botToken, method, payload, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(`${TELEGRAM_API_BASE}/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    if (error instanceof TypeError) throw new TelegramWebhookError('Telegram service is unavailable', 502);
    throw error;
  }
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
