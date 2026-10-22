/**
 * One CORS origin rule for both API runtimes (api/_originPolicy.js).
 *
 * The Express dev server and the Vercel functions used to build their allowlists
 * separately and had drifted (trailing-slash entries, Vercel hostnames, header
 * sets). These tests pin the shared rule, run it through the Vercel entry point,
 * and fail if server/index.js grows its own copy again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const policy = require('../../../api/_originPolicy.js');
const LIB_PATH = require.resolve('../../../api/_lib.js');
const SERVER_SOURCE = readFileSync(new URL('../../index.js', import.meta.url), 'utf8');

const req = (headers) => ({ headers, url: '/api/x' });

test('allowlist entries are normalised to bare origins', () => {
  const allowed = policy.buildAllowedOrigins({ ALLOWED_ORIGINS: ' https://app.example/ ,"https://b.example/path",staging.example' });
  assert.deepEqual([...allowed].sort(), ['https://app.example', 'https://b.example', 'https://staging.example']);
});

test('Vercel deployment hostnames are trusted without listing them', () => {
  const allowed = policy.buildAllowedOrigins({
    ALLOWED_ORIGINS: 'https://app.example',
    VERCEL_URL: 'wasla-abc123.vercel.app',
    VERCEL_PROJECT_PRODUCTION_URL: 'wasla.vercel.app',
  });
  assert.ok(allowed.has('https://wasla-abc123.vercel.app'));
  assert.ok(allowed.has('https://wasla.vercel.app'));
});

test('dev defaults apply only when asked, outside production, with no explicit list', () => {
  assert.ok(policy.buildAllowedOrigins({}, { devDefaults: true }).has('http://localhost:5000'));
  assert.equal(policy.buildAllowedOrigins({}).size, 0, 'Vercel never gets localhost origins');
  assert.equal(policy.buildAllowedOrigins({ NODE_ENV: 'production' }, { devDefaults: true }).size, 0);
  assert.deepEqual([...policy.buildAllowedOrigins({ ALLOWED_ORIGINS: 'https://x.example' }, { devDefaults: true })], ['https://x.example']);
});

test('decisions', () => {
  const allowedOrigins = new Set(['https://app.example']);
  const decide = (headers, isProduction = true) => policy.evaluateOrigin(req(headers), { allowedOrigins, isProduction }).decision;

  assert.equal(decide({ origin: 'https://app.example' }), 'allow');
  assert.equal(decide({ origin: 'https://evil.example' }), 'reject');
  assert.equal(decide({ origin: 'not a url' }), 'reject');
  assert.equal(decide({}), 'no-origin');
  // Same-origin is trusted even when unlisted: the page and the API share a host.
  assert.equal(decide({ origin: 'https://wasla.example', host: 'wasla.example', 'x-forwarded-proto': 'https' }), 'allow');
  // Same host but a different scheme is a different origin.
  assert.equal(decide({ origin: 'http://wasla.example', host: 'wasla.example', 'x-forwarded-proto': 'https' }), 'reject');
});

test('production with an empty allowlist fails closed unless same-origin', () => {
  const empty = new Set();
  assert.equal(policy.evaluateOrigin(req({ origin: 'https://a.example' }), { allowedOrigins: empty, isProduction: true }).decision, 'misconfigured');
  assert.equal(policy.evaluateOrigin(req({}), { allowedOrigins: empty, isProduction: true }).decision, 'misconfigured');
  assert.equal(
    policy.evaluateOrigin(req({ origin: 'https://w.example', host: 'w.example', 'x-forwarded-proto': 'https' }), { allowedOrigins: empty, isProduction: true }).decision,
    'allow',
  );
  assert.equal(policy.evaluateOrigin(req({ origin: 'https://a.example' }), { allowedOrigins: empty, isProduction: false }).decision, 'reject');
});

test('Vercel setCors enforces the shared rule and advertises the shared headers', () => {
  const prev = { ...process.env };
  process.env.ALLOWED_ORIGINS = 'https://app.example/';
  process.env.NODE_ENV = 'production';
  process.env.SUPABASE_URL ??= 'https://example.supabase.co';
  process.env.SUPABASE_ANON_KEY ??= 'anon';
  delete require.cache[LIB_PATH];
  const { setCors } = require(LIB_PATH);
  for (const key of Object.keys(process.env)) if (!(key in prev)) delete process.env[key];
  Object.assign(process.env, prev);

  const headers = {};
  const res = { status() { return this; }, json() { return this; }, setHeader(k, v) { headers[k] = v; } };
  // The trailing slash in ALLOWED_ORIGINS no longer prevents a match.
  assert.equal(setCors(req({ origin: 'https://app.example' }), res), true);
  assert.equal(headers['Access-Control-Allow-Origin'], 'https://app.example');
  assert.equal(headers['Access-Control-Allow-Headers'], policy.ALLOWED_REQUEST_HEADERS.join(', '));
  assert.equal(headers['Access-Control-Expose-Headers'], policy.EXPOSED_RESPONSE_HEADERS.join(', '));
});

test('server/index.js uses the shared policy instead of its own allowlist', () => {
  assert.match(SERVER_SOURCE, /require\('\.\.\/api\/_originPolicy\.js'\)/, 'server/index.js must load api/_originPolicy.js');
  assert.match(SERVER_SOURCE, /buildAllowedOrigins\(process\.env, \{ devDefaults: true \}\)/);
  assert.match(SERVER_SOURCE, /evaluateOrigin\(req,/);
  assert.doesNotMatch(SERVER_SOURCE, /process\.env\.ALLOWED_ORIGINS\s*\|\|/, 'a second ALLOWED_ORIGINS parser would let the runtimes drift again');
  assert.doesNotMatch(SERVER_SOURCE, /allowedHeaders:\s*\[\s*'/, 'header lists come from ALLOWED_REQUEST_HEADERS');
});
