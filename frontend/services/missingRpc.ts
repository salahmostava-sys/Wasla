import { logError } from '@shared/lib/logger';

let fallbackWarned = false;

/**
 * True when a PostgREST/Postgres error means the RPC itself is not deployed:
 * PGRST202 (not in PostgREST's schema cache) or 42883 (undefined function).
 * Services use it to fall back to their table reads while a migration is pending.
 * PGRST202 is also returned when a deployed function's parameters don't match the
 * call, so the first fallback per session is logged to keep that case visible.
 */
export function isMissingRpcError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  const missing = code === 'PGRST202'
    || code === '42883'
    || (typeof message === 'string' && message.includes('Could not find the function'));
  if (missing && !fallbackWarned) {
    fallbackWarned = true;
    logError('[missingRpc] RPC unavailable; using the table-read fallback', error, { level: 'warn' });
  }
  return missing;
}
