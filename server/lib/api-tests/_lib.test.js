/**
 * _lib.js regression tests — CORS gating and admin-client reuse.
 *
 * The original implementation only rejected an unlisted origin when
 * ALLOWED_ORIGINS was non-empty, which turned a missing environment variable in
 * production into an allow-everything default. Express refuses to boot in that
 * state (server/index.js), but Vercel functions import _lib.js directly and never
 * run that check — so the guard has to live in setCors itself.
 *
 * _lib.js reads env vars at module load, so each case must load a FRESH copy.
 * It is CommonJS, so a `?query=` cache-buster does not work (that only busts the
 * ESM cache) — the require cache entry has to be deleted instead.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const LIB_PATH = require.resolve('../../../api/_lib.js');

/** Minimal res double capturing what setCors did. */
function makeRes() {
  const res = {
    statusCode: null,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    setHeader(name, value) { this.headers[name] = value; },
  };
  return res;
}

function loadSetCors({
  allowedOrigins,
  nodeEnv,
  vercelEnv,
  vercelUrl,
  vercelBranchUrl,
  vercelProductionUrl,
}) {
  const prev = {
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_URL: process.env.VERCEL_URL,
    VERCEL_BRANCH_URL: process.env.VERCEL_BRANCH_URL,
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
  };
  if (allowedOrigins === undefined) delete process.env.ALLOWED_ORIGINS;
  else process.env.ALLOWED_ORIGINS = allowedOrigins;
  if (nodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = nodeEnv;
  if (vercelEnv === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = vercelEnv;
  if (vercelUrl === undefined) delete process.env.VERCEL_URL;
  else process.env.VERCEL_URL = vercelUrl;
  if (vercelBranchUrl === undefined) delete process.env.VERCEL_BRANCH_URL;
  else process.env.VERCEL_BRANCH_URL = vercelBranchUrl;
  if (vercelProductionUrl === undefined) delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  else process.env.VERCEL_PROJECT_PRODUCTION_URL = vercelProductionUrl;
  // Keep module-load validation quiet; these tests only exercise CORS.
  process.env.SUPABASE_URL ??= 'https://example.supabase.co';
  process.env.SUPABASE_ANON_KEY ??= 'anon';

  // Drop the cached instance so the module re-reads process.env on this load.
  Reflect.deleteProperty(require.cache, LIB_PATH);
  const mod = require(LIB_PATH);

  // Restore so cases stay independent.
  for (const [k, v] of Object.entries(prev)) {
    if (v === undefined) Reflect.deleteProperty(process.env, k);
    else process.env[k] = v;
  }
  return mod.setCors;
}

test('production with no ALLOWED_ORIGINS fails closed with 503', () => {
  const setCors = loadSetCors({ allowedOrigins: undefined, nodeEnv: 'production' });
  const res = makeRes();
  const ok = setCors({ headers: { origin: 'https://anything.example' }, url: '/api/x' }, res);

  assert.equal(ok, false, 'must stop request processing');
  assert.equal(res.statusCode, 503);
  assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);
});

test('an unlisted origin is rejected with 403 even when a list is configured', () => {
  const setCors = loadSetCors({
    allowedOrigins: 'https://app.example', nodeEnv: 'production',
  });
  const res = makeRes();
  const ok = setCors({ headers: { origin: 'https://evil.example' }, url: '/api/x' }, res);

  assert.equal(ok, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);
});

// Regression: the 2026-07-26 Vercel deployment returned 503 before Telegram auth.
test('Vercel production URL is allowed without duplicating it in ALLOWED_ORIGINS', () => {
  const setCors = loadSetCors({
    allowedOrigins: undefined,
    vercelEnv: 'production',
    vercelProductionUrl: 'muhimat.vercel.app',
  });
  const res = makeRes();
  const ok = setCors({
    headers: { origin: 'https://muhimat.vercel.app' },
    url: '/api/telegram',
  }, res);

  assert.equal(ok, true);
  assert.equal(res.headers['Access-Control-Allow-Origin'], 'https://muhimat.vercel.app');
});

test('a same-origin production request is allowed when no allowlist is configured', () => {
  const setCors = loadSetCors({ allowedOrigins: undefined, vercelEnv: 'production' });
  const res = makeRes();
  const ok = setCors({
    headers: {
      origin: 'https://muhimat.vercel.app',
      host: 'muhimat.vercel.app',
      'x-forwarded-proto': 'https',
    },
    url: '/api/telegram',
  }, res);

  assert.equal(ok, true);
  assert.equal(res.headers['Access-Control-Allow-Origin'], 'https://muhimat.vercel.app');
});

test('an unlisted origin is rejected in development too, not silently allowed', () => {
  // The old code skipped the reject branch whenever the list was empty; only
  // browsers enforce CORS, so a curl/script caller was served normally.
  const setCors = loadSetCors({ allowedOrigins: undefined, nodeEnv: 'development' });
  const res = makeRes();
  const ok = setCors({ headers: { origin: 'https://evil.example' }, url: '/api/x' }, res);

  assert.equal(ok, false);
  assert.equal(res.statusCode, 403);
});

test('a listed origin is echoed back with Vary: Origin', () => {
  const setCors = loadSetCors({
    allowedOrigins: 'https://app.example,https://staging.example', nodeEnv: 'production',
  });
  const res = makeRes();
  const ok = setCors({ headers: { origin: 'https://staging.example' }, url: '/api/x' }, res);

  assert.equal(ok, true);
  assert.equal(res.headers['Access-Control-Allow-Origin'], 'https://staging.example');
  assert.equal(res.headers.Vary, 'Origin');
  assert.equal(res.statusCode, null, 'must not send an error status');
});

test('a request with no Origin header (server-to-server) is allowed', () => {
  const setCors = loadSetCors({
    allowedOrigins: 'https://app.example', nodeEnv: 'production',
  });
  const res = makeRes();
  const ok = setCors({ headers: {}, url: '/api/x' }, res);

  assert.equal(ok, true);
  assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);
  assert.equal(res.headers['Access-Control-Allow-Methods'], 'POST, OPTIONS');
  assert.equal(res.headers['Access-Control-Expose-Headers'], 'X-Request-ID');
});

test('VERCEL_ENV=production also triggers the fail-closed guard', () => {
  // Vercel sets VERCEL_ENV, not always NODE_ENV.
  const setCors = loadSetCors({ allowedOrigins: undefined, vercelEnv: 'production' });
  const res = makeRes();
  const ok = setCors({ headers: { origin: 'https://anything.example' }, url: '/api/x' }, res);

  assert.equal(ok, false);
  assert.equal(res.statusCode, 503);
});

test('getAdminClient reuses one client across calls (connection-limit guard)', () => {
  // Every one of the five handlers calls this per request. A fresh client per
  // request opened its own path to Supabase; under load across warm instances
  // that approaches the project connection limit and requests start failing on
  // connection errors rather than on logic.
  const prev = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';
  process.env.SUPABASE_URL ??= 'https://example.supabase.co';
  process.env.SUPABASE_ANON_KEY ??= 'anon';

  Reflect.deleteProperty(require.cache, LIB_PATH);
  const { getAdminClient } = require(LIB_PATH);

  const first = getAdminClient();
  const second = getAdminClient();
  assert.equal(first, second, 'must return the same instance, not a new client per call');

  if (prev === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = prev;
});

test('getAdminClient still refuses to build a client without the service-role key', () => {
  const prev = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  Reflect.deleteProperty(require.cache, LIB_PATH);
  const { getAdminClient } = require(LIB_PATH);

  assert.throws(() => getAdminClient(), /SUPABASE_SERVICE_ROLE_KEY is not set/);

  if (prev === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = prev;
});
