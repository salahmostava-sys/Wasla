import * as Sentry from "@sentry/react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/index.css";
import { ErrorBoundary } from "@shared/components/ErrorBoundary";
import { installGlobalErrorMonitoring, logError } from "@shared/lib/logger";
import { isLikelyStaleChunkReason, reloadOnceForStaleChunk } from "@shared/lib/chunkLoadRecovery";
import i18n from '@app/i18n';
import { preloadBootChunks } from "@app/routeChunks";

// ── Environment validation ────────────────────────────────────────────────────
// Fail fast with a clear message instead of cryptic Supabase/auth errors later.
const REQUIRED_ENV_VARS = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
] as const;

const missingEnv = REQUIRED_ENV_VARS.filter(
  (key) => !import.meta.env[key],
);

if (missingEnv.length > 0) {
  const list = missingEnv.map((k) => `  • ${k}`).join('\n');
  throw new Error(
    `[startup] Missing required environment variables:\n${list}\n\n` +
    'Copy .env.example to .env.local and fill in the values.',
  );
}

if (import.meta.env.VITE_SENTRY_DSN) {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    ...(import.meta.env.VITE_SENTRY_RELEASE ? { release: import.meta.env.VITE_SENTRY_RELEASE } : {}),
    sendDefaultPii: false,
    integrations: [
      Sentry.browserTracingIntegration(),
    ],
    tracesSampleRate: import.meta.env.PROD ? 0.1 : 0,
    environment: import.meta.env.MODE,
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1,
    beforeSend(event, hint) {
      const error = hint?.originalException;
      if (error && isLikelyStaleChunkReason(error)) {
        return null;
      }
      return event;
    },
  });

  // Replay is substantially larger than error/performance monitoring. Loading it
  // after init keeps startup below the production budget while preserving replay;
  // waiting for an idle moment (at most 2s) keeps the download off the first-render path
  // while still covering early boot errors.
  const loadReplay = () => {
    void Sentry.lazyLoadIntegration('replayIntegration')
      .then((createReplay) => {
        Sentry.addIntegration(createReplay({
          maskAllText: true,
          maskAllInputs: true,
          blockAllMedia: true,
        }));
      })
      .catch((error: unknown) => {
        logError('Failed to load Sentry Replay', error, { level: 'warn' });
      });
  };
  if (typeof globalThis.requestIdleCallback === 'function') {
    globalThis.requestIdleCallback(loadReplay, { timeout: 2000 });
  } else {
    globalThis.setTimeout(loadReplay, 2000);
  }
}

const SentryFallback = () => (
  <div dir={i18n.dir()} className="min-h-dvh w-full bg-background px-4">
    <div className="mx-auto flex min-h-dvh w-full max-w-xl items-center justify-center">
      <div className="w-full rounded-2xl border border-border bg-card p-6 text-center shadow-card">
        <p className="text-base font-semibold text-foreground">
          {i18n.t('unexpectedError')}
        </p>
        <button
          type="button"
          onClick={() => globalThis.location.reload()}
          className="mt-5 inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
        >
          {i18n.t('refresh')}
        </button>
      </div>
    </div>
  </div>
);

globalThis.addEventListener("vite:preloadError", () => {
  reloadOnceForStaleChunk();
});

globalThis.addEventListener("unhandledrejection", (event) => {
  if (isLikelyStaleChunkReason(event.reason)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    reloadOnceForStaleChunk();
  }
});

globalThis.addEventListener(
  "error",
  (event) => {
    const msg = event.message || "";
    if (msg && isLikelyStaleChunkReason(msg)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      reloadOnceForStaleChunk();
    }
  },
  true,
);

installGlobalErrorMonitoring();

// Fetch the layout and the current page's code alongside the auth/permission requests
// instead of after them (the guards render nothing until those resolve).
preloadBootChunks(globalThis.location.pathname);

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error('Root element not found');
}

createRoot(rootElement).render(
  <ErrorBoundary>
    <Sentry.ErrorBoundary fallback={<SentryFallback />}>
      <App />
    </Sentry.ErrorBoundary>
  </ErrorBoundary>
);
