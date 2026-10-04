/**
 * Shared handler business logic for API routes.
 *
 * Each exported function is a plain async `(req, res) => void` handler that
 * contains **only** business logic (no CORS / method-check — the caller is
 * responsible for that).
 *
 * • `server/index.js` imports these directly (ESM).
 * • `api/*.js` import via `createRequire` (CJS bridge).
 *
 * This module is a re-export barrel; the implementations live under
 * `./domains/`, one file per bounded context. Keep it that way: a handler added
 * here directly re-creates the 1,400-line module this replaced.
 */

export { salaryEngineHandler } from './domains/salary.js';
export { dataGatewayHandler } from './domains/dataGateway.js';
export {
  executeTelegramBroadcast,
  readTelegramAudience,
  telegramHandler,
} from './domains/telegram.js';
export { adminUpdateUserHandler } from './domains/admin.js';
export { aiAnalyticsHandler, aiChatHandler, groqChatHandler } from './domains/ai.js';
export { telegramOperationsAlertsHandler, telegramRiderAlertsHandler, telegramWebhookHandler } from './telegramWebhook.js';
