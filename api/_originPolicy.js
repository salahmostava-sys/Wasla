/**
 * The single CORS origin policy for both API runtimes.
 *
 *  - Vercel functions (production): api/_lib.js → setCors()
 *  - Local Express server (dev):    server/index.js → cors() middleware
 *
 * Both used to build their allowlist separately and had drifted: Express kept
 * ALLOWED_ORIGINS entries verbatim (so `https://app.example/` with a trailing
 * slash never matched), ignored Vercel's generated hostnames and same-origin
 * requests, and allowed a different header set. The *rule* — which origins are
 * trusted, which headers they may send — now lives here once, and
 * server/lib/api-tests/originPolicy.test.js runs it through both entry points.
 *
 * What intentionally still differs is *enforcement*, because the runtimes do
 * different jobs:
 *  - Vercel answers an untrusted browser origin with 403 and stops: it is the
 *    production boundary.
 *  - Express answers without CORS headers (the browser blocks the response) but
 *    does not 403. Local dev reaches it through the Vite proxy, which forwards the
 *    page's Origin while rewriting Host, so a phone on the LAN would otherwise be
 *    refused for a request the browser itself considers same-origin.
 *
 * CommonJS so both the CJS Vercel functions and the ESM server (via
 * createRequire, like enforceEarlyRequest) can load it. The leading underscore
 * keeps Vercel from deploying it as a function.
 */

/** Request headers a trusted browser origin may send. */
const ALLOWED_REQUEST_HEADERS = Object.freeze(['Authorization', 'Content-Type', 'x-client-info', 'apikey']);
/** Response headers exposed to the browser. */
const EXPOSED_RESPONSE_HEADERS = Object.freeze(['X-Request-ID']);
/** Origins the local dev server trusts when ALLOWED_ORIGINS is not set. */
const DEV_DEFAULT_ORIGINS = Object.freeze(['http://localhost:5173', 'http://localhost:5000', 'http://localhost:3000']);

const cleanEnv = (value) => {
  if (value == null || String(value).trim() === '') return undefined;
  return String(value).trim().replace(/^['"]/, '').replace(/['"]$/, '');
};

/** Normalises `app.example`, `https://app.example/`, `"https://app.example"` → `https://app.example`. */
function toOrigin(value, defaultProtocol = 'https:') {
  const cleaned = cleanEnv(value);
  if (!cleaned) return undefined;
  try {
    const candidate = cleaned.includes('://') ? cleaned : `${defaultProtocol}//${cleaned}`;
    return new URL(candidate).origin;
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return undefined;
  }
}

function isProductionEnv(env = process.env) {
  return env.VERCEL_ENV === 'production' || env.NODE_ENV === 'production';
}

/**
 * The trusted origins: ALLOWED_ORIGINS (comma-separated), plus the hostnames
 * Vercel generates for this deployment, plus — only outside production and only
 * when ALLOWED_ORIGINS is unset — the local dev ports.
 */
function buildAllowedOrigins(env = process.env, { devDefaults = false } = {}) {
  const listed = cleanEnv(env.ALLOWED_ORIGINS);
  const fromList = listed
    ? listed.split(',').map((value) => toOrigin(value)).filter(Boolean)
    : [];
  const fallback = !listed && devDefaults && !isProductionEnv(env) ? DEV_DEFAULT_ORIGINS : [];
  return new Set([
    ...fromList,
    ...fallback,
    // Vercel exposes these without a protocol. Including them keeps same-project
    // production and preview deployments working without listing generated domains.
    toOrigin(env.VERCEL_URL),
    toOrigin(env.VERCEL_BRANCH_URL),
    toOrigin(env.VERCEL_PROJECT_PRODUCTION_URL),
  ].filter(Boolean));
}

/** The origin this request was addressed to, from Host + X-Forwarded-Proto. */
function requestOriginOf(req, { isProduction } = {}) {
  const forwardedProtocol = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const protocol = forwardedProtocol || (isProduction ? 'https:' : 'http:');
  const normalizedProtocol = protocol.endsWith(':') ? protocol : `${protocol}:`;
  return toOrigin(req.headers?.host, normalizedProtocol);
}

/**
 * The decision both runtimes act on.
 *
 * @returns {{ decision: 'no-origin' | 'allow' | 'reject' | 'misconfigured', origin?: string }}
 *   no-origin     — server-to-server call; nothing to echo, authorization still applies.
 *   allow         — echo `origin` in Access-Control-Allow-Origin.
 *   reject        — untrusted (or unparseable) browser origin.
 *   misconfigured — production with an empty allowlist and not same-origin: fail closed.
 */
function evaluateOrigin(req, { allowedOrigins, isProduction }) {
  const rawOrigin = req.headers?.origin;
  const origin = toOrigin(rawOrigin);
  const isSameOrigin = Boolean(origin && requestOriginOf(req, { isProduction }) === origin);

  if (isProduction && allowedOrigins.size === 0 && !isSameOrigin) return { decision: 'misconfigured' };
  if (!rawOrigin) return { decision: 'no-origin' };
  if (!origin) return { decision: 'reject' };
  if (isSameOrigin || allowedOrigins.has(origin)) return { decision: 'allow', origin };
  return { decision: 'reject', origin };
}

module.exports = {
  ALLOWED_REQUEST_HEADERS,
  EXPOSED_RESPONSE_HEADERS,
  DEV_DEFAULT_ORIGINS,
  buildAllowedOrigins,
  evaluateOrigin,
  isProductionEnv,
  requestOriginOf,
  toOrigin,
};
