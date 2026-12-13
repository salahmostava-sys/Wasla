import './lib/loadEnv.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import compression from 'compression';
import { trustedProxyHops } from './lib/trustedProxy.js';
import { createRequire } from 'node:module';
import {
  salaryEngineHandler,
  dataGatewayHandler,
  adminUpdateUserHandler,
  groqChatHandler,
  aiChatHandler,
  aiAnalyticsHandler,
  telegramHandler,
  telegramOperationsAlertsHandler,
  telegramRiderAlertsHandler,
  telegramWebhookHandler,
} from './lib/handlers.js';

const app = express();
app.set('trust proxy', trustedProxyHops(process.env.TRUSTED_PROXY_HOPS));
const require = createRequire(import.meta.url);
const { enforceEarlyRequest } = require('../api/_lib.js');
const { getRequestBodyLimit } = require('../api/_requestBodyLimits.js');
const {
  ALLOWED_REQUEST_HEADERS,
  EXPOSED_RESPONSE_HEADERS,
  buildAllowedOrigins,
  evaluateOrigin,
} = require('../api/_originPolicy.js');
app.disable('x-powered-by'); // Fix: javascript:S5689 - Disable Express version disclosure
const PORT = process.env.SERVER_PORT || 3001;

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const AI_INTERNAL_KEY = process.env.AI_INTERNAL_KEY;

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// CORS: the trust rule (allowlist, same-origin, headers) is api/_originPolicy.js,
// shared with the Vercel functions. Enforcement differs on purpose: here an
// untrusted origin just gets no CORS headers (see _originPolicy.js for why).
const ALLOWED_ORIGINS = buildAllowedOrigins(process.env, { devDefaults: true });

app.use(cors((req, callback) => {
  const { decision } = evaluateOrigin(req, { allowedOrigins: ALLOWED_ORIGINS, isProduction: IS_PRODUCTION });
  callback(null, {
    // `true` reflects the request Origin; `false` omits the CORS headers so the
    // browser blocks the response. FIX #10: never callback(new Error(...)) — that
    // made Express emit a 500 with a stack trace.
    origin: decision === 'allow' || decision === 'no-origin',
    credentials: true,
    allowedHeaders: [...ALLOWED_REQUEST_HEADERS],
    exposedHeaders: [...EXPOSED_RESPONSE_HEADERS],
  });
}));
// FIX #11: helmet sets secure HTTP headers: X-Frame-Options, X-Content-Type-Options,
// Referrer-Policy, Strict-Transport-Security, and basic CSP.
// This protects against clickjacking, MIME-sniffing, and XSS reflected attacks.
app.use(helmet());
app.use(compression());

// Reject local floods before parsing bodies or consulting the shared limiter.
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
}));
app.use('/api', async (req, res, next) => {
  if (await enforceEarlyRequest(req, res)) next();
});
const jsonParsersByLimit = new Map();
function getJsonParser(limit) {
  let parser = jsonParsersByLimit.get(limit);
  if (!parser) {
    parser = express.json({ limit });
    jsonParsersByLimit.set(limit, parser);
  }
  return parser;
}
app.use((req, res, next) => getJsonParser(getRequestBodyLimit(req.path))(req, res, next));

// ── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// ── Authentication Middleware ────────────────────────────────────────────────
app.use('/api/*splat', (req, res, next) => {
  if (req.path === '/api/telegram-webhook' || req.path === '/api/telegram-rider-alerts' || req.path === '/api/telegram-operations-alerts') return next();
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];
  if (!authHeader) {
    return res.status(401).json({ error: 'No authorization header provided' });
  }
  next();
});

// Paths mirror the deployed shims exactly: api/<name>.js is served at /api/<name>
// by Vercel. They previously carried an extra /functions segment, which kept local
// dev green while every call 405'd in production. api/functionShims.test.js now
// fails if these drift apart again.

// ── Salary Engine (replaces salary-engine edge function) ─────────────────────
app.post('/api/salary-engine', salaryEngineHandler);
app.get('/api/data', dataGatewayHandler);
app.post('/api/data', dataGatewayHandler);
app.head('/api/data', dataGatewayHandler);
app.patch('/api/data', dataGatewayHandler);
app.put('/api/data', dataGatewayHandler);
app.delete('/api/data', dataGatewayHandler);

// ── Admin Update User (replaces admin-update-user edge function) ──────────────
app.post('/api/admin-update-user', adminUpdateUserHandler);

// ── Groq Chat (replaces groq-chat edge function) — larger body for AI payloads ──
app.post('/api/groq-chat', groqChatHandler);

// ── AI Chat (replaces ai-chat edge function) — larger body for AI payloads ──────
app.post('/api/ai-chat', aiChatHandler);

app.post('/api/ai-analytics', aiAnalyticsHandler);

app.post('/api/telegram', telegramHandler);

app.post('/api/telegram-webhook', telegramWebhookHandler);
app.get('/api/telegram-rider-alerts', telegramRiderAlertsHandler);
app.get('/api/telegram-operations-alerts', telegramOperationsAlertsHandler);

// ── Error Handling ────────────────────────────────────────────────────────────

app.use(async (err, req, res, _next) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large.' });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON request body.' });
  }
  console.error('[server] Unhandled Error:', err);
  return res.status(500).json({ error: 'Internal server error occurred.' });
});

// ── Startup checks ────────────────────────────────────────────────────────────
if (IS_PRODUCTION && ALLOWED_ORIGINS.size === 0) {
  console.error('[server] FATAL: ALLOWED_ORIGINS must be set in production');
  process.exit(1);
}
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('[server] FATAL: SUPABASE_URL and SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) must be set.');
  process.exit(1);
}
if (IS_PRODUCTION && !AI_INTERNAL_KEY) {
  console.error('[server] FATAL: AI_INTERNAL_KEY must be set in production.');
  console.error('[server] Generate one with: openssl rand -hex 32');
  process.exit(1);
}

app.listen(PORT, '0.0.0.0', () => { // NOSONAR - Server runs securely behind a TLS-terminating load balancer
  console.log(`[server] Muhimmat API server running on port ${PORT}`);
  console.log(`[server] CORS allowed origins: ${[...ALLOWED_ORIGINS].join(', ')}`);
  if (!SUPABASE_SERVICE_ROLE_KEY) console.warn('[server] WARNING: SUPABASE_SERVICE_ROLE_KEY not set — admin actions will fail');
  if (!process.env.GROQ_API_KEY) console.warn('[server] WARNING: GROQ_API_KEY not set — AI features disabled');
  if (!AI_INTERNAL_KEY) console.warn('[server] WARNING: AI_INTERNAL_KEY not set — set in production via env');
});
