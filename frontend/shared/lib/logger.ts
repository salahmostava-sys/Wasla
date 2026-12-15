import * as Sentry from '@sentry/react';
import { sanitizeForLog, sanitizeObjectForLog, sanitizeError } from './security/sanitize';
import { isLikelyStaleChunkError, isLikelyStaleChunkReason } from './chunkLoadRecovery';

type LogLevel = 'error' | 'warn';
type LogMeta = {
  level: LogLevel;
  message: string;
  payload: unknown;
  ts: string;
  href: string;
  /** Vite mode: development | production */
  mode: string;
  /** Optional release label from VITE_APP_VERSION (CI/build). */
  release?: string;
};

const MONITORING_ENDPOINT = import.meta.env.VITE_MONITORING_ENDPOINT as string | undefined;
const APP_RELEASE = (import.meta.env.VITE_APP_VERSION as string | undefined)?.trim() || undefined;
let monitoringInstalled = false;

/**
 * Centralized error logger.
 * In production we avoid noisy console logs and forward events
 * to monitoring when VITE_MONITORING_ENDPOINT is configured.
 */
function emitLog(level: LogLevel, message: string, payload: unknown) {
  const safeMessage = sanitizeForLog(message);
  const safePayload = sanitizeObjectForLog(payload);
  
  if (level === 'error') {
    console.error(`[${level}] ${safeMessage}`, safePayload);
  } else {
    console.warn(`[${level}] ${safeMessage}`, safePayload);
  }
}

function sendToMonitoring(entry: LogMeta) {
  if (!MONITORING_ENDPOINT) return;
  try {
    const body = JSON.stringify(entry);
    const blob = new Blob([body], { type: 'application/json' });
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon(MONITORING_ENDPOINT, blob);
      return;
    }
    fetch(MONITORING_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Never throw from logging.
  }
}

function exceptionMessage(sanitizedError: unknown, safeMessage: string) {
  return typeof sanitizedError === 'object' && sanitizedError !== null && 'message' in sanitizedError
      ? String((sanitizedError as { message?: unknown }).message ?? safeMessage)
      : safeMessage;
}

function sanitizedException(error: unknown, message: string) {
  if (error instanceof Error && error.message === message) return error;
  const exception = new Error(message);
  if (error instanceof Error && error.name) exception.name = error.name;
  return exception;
}

function monitoringEntry(level: LogLevel, safeMessage: string, payload: unknown): LogMeta {
  return {
    level,
    message: safeMessage,
    payload: sanitizeObjectForLog(payload),
    ts: new Date().toISOString(),
    href: typeof globalThis.location?.href === 'string' ? globalThis.location.href : '',
    mode: import.meta.env.MODE,
    ...(APP_RELEASE ? { release: APP_RELEASE } : {}),
  };
}

function captureToSentry(
  level: LogLevel,
  safeMessage: string,
  error: unknown,
  sanitizedError: unknown,
  payload: unknown,
  sanitizedMeta: unknown,
) {
  const metaExtra = sanitizedMeta === undefined ? {} : { meta: sanitizedMeta };
  if (level === 'warn') {
    Sentry.captureMessage(safeMessage, {
      level: 'warning',
      extra: { payload, ...metaExtra },
    });
    return;
  }

  const safeException = sanitizedException(error, exceptionMessage(sanitizedError, safeMessage));
  Sentry.captureException(safeException, {
    extra: { message: safeMessage, payload, ...metaExtra },
  });
}

function sanitizeLogMeta(meta: unknown) {
  return meta === undefined ? undefined : sanitizeObjectForLog(meta);
}

function track(level: LogLevel, message: string, error?: unknown, options?: { meta?: unknown }) {
  if (isLikelyStaleChunkReason(error) || isLikelyStaleChunkError(message)) {
    return;
  }

  const safeMessage = sanitizeForLog(message);
  const sanitizedError = sanitizeError(error);
  const sanitizedMeta = sanitizeLogMeta(options?.meta);
  const payload = sanitizedMeta === undefined
    ? sanitizedError
    : { error: sanitizedError, meta: sanitizedMeta };

  captureToSentry(level, safeMessage, error, sanitizedError, payload, sanitizedMeta);

  sendToMonitoring(monitoringEntry(level, safeMessage, payload));

  if (!import.meta.env.PROD) {
    emitLog(level, safeMessage, payload);
  }
}

export const logger = {
  error: (message: string, error?: unknown, options?: { meta?: unknown }) => {
    track('error', message, error, options);
  },
  warn: (message: string, error?: unknown, options?: { meta?: unknown }) => {
    track('warn', message, error, options);
  },
};

/** Dev-friendly alias for `logger` that still forwards to monitoring in production (no extra console there). */
export function logError(message: string, error?: unknown, options?: { level?: LogLevel; meta?: unknown }) {
  const level: LogLevel = options?.level ?? 'error';
  if (level === 'warn') {
    logger.warn(message, error, { meta: options?.meta });
    return;
  }
  logger.error(message, error, { meta: options?.meta });
}

/** Run an async task without blocking; log failures instead of swallowing silently. */
export function runSafe(promise: Promise<unknown>, context: string): void {
  void promise.catch((error) => {
    logError(context, error, { level: 'warn' });
  });
}

export function installGlobalErrorMonitoring() {
  if (monitoringInstalled) return;
  monitoringInstalled = true;

  globalThis.addEventListener('error', (event) => {
    if (isLikelyStaleChunkReason(event.error) || isLikelyStaleChunkError(event.message)) return;
    const safeMessage = sanitizeForLog(event.error?.message ?? event.message);
    logger.error('[global] uncaught error', event.error ?? safeMessage, {
      meta: { 
        filename: sanitizeForLog(event.filename), 
        lineno: event.lineno, 
        colno: event.colno 
      },
    });
  });

  globalThis.addEventListener('unhandledrejection', (event) => {
    if (isLikelyStaleChunkReason(event.reason)) return;
    logger.error('[global] unhandled rejection', event.reason);
  });
}
