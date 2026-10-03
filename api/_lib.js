// Polyfill WebSocket for Node.js < 22 runtimes (e.g. Node 20 on CI) where
// native WebSocket is absent, preventing @supabase/supabase-js from throwing on init.
if (typeof globalThis.WebSocket === 'undefined') {
  globalThis.WebSocket = class WebSocket {};
}

const { createClient } = require('@supabase/supabase-js');
const aiTools = require('./_aiTools');
const { createHash } = require('node:crypto');
const { createRequestGuard } = require('./_requestGuard');
const { createSharedPermits } = require('./_sharedPermits');

const cleanEnv = (value) => {
  if (value == null || String(value).trim() === '') return undefined;
  return String(value).trim().replace(/^['"]/, '').replace(/['"]$/, '');
};

// These two are public Supabase credentials, not server secrets. Accept the
// Vite names too so Vercel serverless functions can share the deployed config.
const SUPABASE_URL = cleanEnv(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL);
const SUPABASE_ANON_KEY = cleanEnv(
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY
);
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

// FIX #6: Log at startup instead of throwing at module-load time.
// Throwing at module level in Vercel Serverless causes ALL functions in the deployment
// to fail with a 500 on cold-start, with no useful error message to the client.
// Instead, we detect misconfiguration here and handle it per-request in requireAuth.
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error(
    '[api/_lib] FATAL: Missing Supabase public credentials. ' +
    'All authenticated requests will return 503. ' +
    'Set SUPABASE_URL plus SUPABASE_ANON_KEY, or VITE_SUPABASE_URL plus VITE_SUPABASE_PUBLISHABLE_KEY, ' +
    'in your Vercel project settings under Environment Variables.'
  );
}

function getCallerClient(authHeader) {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader, ...getDataGatewayHeaders() } },
  });
}

let _adminClient = null;

function getAdminClient() {
  // FIX #7: Explicit guard prevents creating a client with an undefined key,
  // which could silently fall back to anon permissions in some SDK versions.
  if (!SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Admin client unavailable: SUPABASE_SERVICE_ROLE_KEY is not set. Set it in your environment secrets.');
  }
  // Reuse across warm invocations. Every one of the five handlers calls this per
  // request, and a fresh client per request opened its own path to Supabase —
  // under load with many warm instances that approaches the project's connection
  // limit, and requests then fail on connection errors rather than on logic.
  // persistSession/autoRefreshToken off: a service_role client has no user
  // session to keep, and the refresh timer would leak in a serverless runtime.
  _adminClient ??= createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return _adminClient;
}

async function requireAuth(req, res) {
  if (!await enforceEarlyRequest(req, res)) return null;
  // FIX #6 (runtime): If misconfigured, return 503 instead of crashing the process.
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    res.status(503).json({ error: 'Service misconfigured: missing Supabase public credentials' });
    return null;
  }
  const authHeader = req.headers['authorization'];
  if (!authHeader) {
    res.status(401).json({ error: 'No authorization header' });
    return null;
  }
  const callerClient = getCallerClient(authHeader);
  const { data: { user }, error } = await callerClient.auth.getUser();
  if (error || !user) {
    res.status(401).json({ error: 'Not authenticated' });
    return null;
  }

  const { data: isActive, error: activeError } = await callerClient.rpc('is_active_user', {
    _user_id: user.id,
  });
  if (activeError) {
    console.error(JSON.stringify({
      level: 'error',
      message: 'Active account verification failed',
      user_id: user.id,
      error: activeError.message,
      ts: new Date().toISOString(),
    }));
    res.status(503).json({ error: 'Authentication service temporarily unavailable' });
    return null;
  }
  if (!isActive) {
    res.status(403).json({ error: 'Account is disabled' });
    return null;
  }
  return { user, callerClient };
}

function getDataGatewayHeaders() {
  if (!SUPABASE_SERVICE_ROLE_KEY) return {};
  const key = createHash('sha256').update(`wasla-data-gateway-v1:${SUPABASE_SERVICE_ROLE_KEY}`).digest('hex');
  return { 'x-wasla-data-gateway': key };
}

let gatewayRegistration = null;
function ensureDataGatewayReady() {
  gatewayRegistration ??= (async () => {
    const key = getDataGatewayHeaders()['x-wasla-data-gateway'];
    if (!key) throw new Error('Data gateway is not configured');
    const keyHash = createHash('sha256').update(key).digest('hex');
    const { error } = await getAdminClient().rpc('register_wasla_data_gateway', { p_key_hash: keyHash })
      .abortSignal(AbortSignal.timeout(5000));
    if (error) throw new Error('Data gateway registration failed');
  })().catch((error) => { gatewayRegistration = null; throw error; });
  return gatewayRegistration;
}

const takeIngressPermit = createSharedPermits({
  reserve: async (subject) => {
    const { data, error } = await getAdminClient().rpc('reserve_api_ingress_permits', {
      p_subject: subject,
    }).abortSignal(AbortSignal.timeout(3000));
    if (error) throw new Error('Shared ingress limiter unavailable');
    return data?.[0];
  },
});
const guardIngress = createRequestGuard({ checkSharedLimit: takeIngressPermit });

async function enforceEarlyRequest(req, res) {
  const path = String(req.originalUrl || req.url || '').split('?')[0];
  const publicRoute = ['/api/telegram-webhook', '/api/telegram-operations-alerts', '/api/telegram-rider-alerts'].includes(path);
  const authorization = req.headers?.authorization;
  if (!publicRoute && (typeof authorization !== 'string' || !/^Bearer \S+$/.test(authorization) || authorization.length > 8192)) {
    res.status(401).json({ error: 'Authorization required' });
    return false;
  }
  const limit = ['/api/groq-chat', '/api/ai-chat', '/api/ai-analytics', '/api/data'].includes(path) ? 2 * 1024 * 1024 : 256 * 1024;
  const declaredLength = Number(req.headers?.['content-length'] || 0);
  const actualLength = req.body === undefined ? 0 : Buffer.isBuffer(req.body) ? req.body.length : Buffer.byteLength(typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
  if (declaredLength > limit || actualLength > limit) {
    res.status(413).json({ error: 'Request body is too large.' });
    return false;
  }
  return guardIngress(req, res);
}

// FIX #8: Role-based access control helper.
// Use this in admin endpoints instead of relying on manual role checks in each handler.
// Assumes a `user_roles` table with columns: user_id (uuid), role (text).
async function requireRole(req, res, allowedRoles) {
  const auth = await requireAuth(req, res);
  if (!auth) return null; // requireAuth already sent the error response
  const { data: roles, error } = await auth.callerClient
    .from('user_roles')
    .select('role')
    .eq('user_id', auth.user.id);
  if (error || !roles?.some((r) => allowedRoles.includes(r.role))) {
    res.status(403).json({ error: 'Forbidden: insufficient role' });
    return null;
  }
  return auth;
}

const toOrigin = (value, defaultProtocol = 'https:') => {
  const cleaned = cleanEnv(value);
  if (!cleaned) return undefined;
  try {
    const candidate = cleaned.includes('://') ? cleaned : `${defaultProtocol}//${cleaned}`;
    return new URL(candidate).origin;
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return undefined;
  }
};

const ALLOWED_ORIGINS = new Set([
  ...(process.env.ALLOWED_ORIGINS || '') // NOSONAR
    .split(',')
    .map((value) => toOrigin(value))
    .filter(Boolean),
  // Vercel exposes these hostnames without a protocol. Including them keeps
  // same-project production and preview deployments working without duplicating
  // generated domains in ALLOWED_ORIGINS.
  toOrigin(process.env.VERCEL_URL),
  toOrigin(process.env.VERCEL_BRANCH_URL),
  toOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL),
].filter(Boolean));

const IS_PRODUCTION =
  process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production';

function getRequestOrigin(req) {
  const forwardedProtocol = String(req.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim();
  const protocol = forwardedProtocol || (IS_PRODUCTION ? 'https:' : 'http:');
  const normalizedProtocol = protocol.endsWith(':') ? protocol : `${protocol}:`;
  return toOrigin(req.headers?.host, normalizedProtocol);
}

const logError = (msg, meta = {}) => console.error(JSON.stringify({ level: 'error', message: msg, ...meta, ts: new Date().toISOString() }));

function setCors(req, res) {
  const rawOrigin = req.headers?.origin;
  const origin = toOrigin(rawOrigin);
  const requestOrigin = getRequestOrigin(req);
  const isSameOrigin = Boolean(origin && requestOrigin === origin);

  // Express refuses to boot in production without ALLOWED_ORIGINS
  // (server/index.js). Vercel functions never run that check — they import this
  // module directly. A verifiable same-origin request remains safe even when
  // the optional cross-origin allowlist is empty.
  if (IS_PRODUCTION && ALLOWED_ORIGINS.size === 0 && !isSameOrigin) {
    logError('ALLOWED_ORIGINS is not configured in production — refusing the request', {
      path: req.url,
    });
    res.status(503).json({ error: 'Service misconfigured' });
    return false;
  }

  if (rawOrigin && (!origin || (!isSameOrigin && !ALLOWED_ORIGINS.has(origin)))) {
    // Reject browser requests from unlisted origins. Authorization remains the
    // security boundary for non-browser clients, which can spoof Origin.
    res.status(403).json({ error: 'CORS: origin not permitted' });
    return false; // signal to ensurePostRequest to stop processing
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin); // NOSONAR
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'X-Request-ID');
  return true;
}

function ensurePostRequest(req, res) {
  const corsOk = setCors(req, res);
  if (corsOk === false) return false; // setCors already sent 403
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return false;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return false;
  }
  return true;
}

function getErrorMessage(err) {
  return err instanceof Error ? err.message : String(err);
}

const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const isValidMonth = (v) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const VALID_ROLES = new Set(['admin', 'hr', 'finance', 'operations', 'viewer']);
const logInfo = (msg, meta = {}) => console.log(JSON.stringify({ level: 'info', message: msg, ...meta, ts: new Date().toISOString() }));

module.exports = {
  getCallerClient, getAdminClient, requireAuth, requireRole, setCors,
  ensurePostRequest, getErrorMessage,
  isUuid, isValidMonth, VALID_ROLES, logError, logInfo,
  SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
  enforceEarlyRequest, getDataGatewayHeaders, ensureDataGatewayReady,
  GROQ_API_KEY: process.env.GROQ_API_KEY,
  GROQ_BASE_URL: 'https://api.groq.com/openai/v1',
  DEFAULT_GROQ_MODEL: process.env.GROQ_MODEL || aiTools.GROQ_FALLBACK_MODEL,
  ...aiTools,
};
