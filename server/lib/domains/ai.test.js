import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const api = require('../../../api/_lib.js');

const ACTOR_ID = '86000000-0000-4000-8000-000000000001';

function createResponse() {
  return {
    code: 200,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

function applyEnvironmentValue(key, value) {
  if (value === undefined) Reflect.deleteProperty(process.env, key);
  else process.env[key] = value;
}

async function runAiHandler({
  handlerName,
  allowed = true,
  body,
  fetchImpl,
  env = {},
  tag,
}) {
  const originalAuth = api.requireAuth;
  const originalAdmin = api.getAdminClient;
  const originalFetch = global.fetch;
  const savedEnv = {};
  for (const [key, value] of Object.entries(env)) {
    savedEnv[key] = process.env[key];
    applyEnvironmentValue(key, value);
  }

  api.requireAuth = () => Promise.resolve({
    user: { id: ACTOR_ID },
    callerClient: {
      rpc: (name) => {
        if (name === 'has_permission') return Promise.resolve({ data: allowed, error: null });
        if (name === 'get_my_role') return Promise.resolve({ data: 'viewer', error: null });
        return Promise.resolve({ data: null, error: null });
      },
    },
  });
  api.getAdminClient = () => ({
    rpc: (name) => {
      if (name === 'enforce_rate_limit') return Promise.resolve({ data: [{ allowed: true }], error: null });
      return Promise.resolve({ data: null, error: null });
    },
  });
  if (fetchImpl) global.fetch = fetchImpl;

  try {
    const mod = await import(`./ai.js?ai-test-${tag}`);
    const res = createResponse();
    await mod[handlerName]({ body }, res);
    return res;
  } finally {
    api.requireAuth = originalAuth;
    api.getAdminClient = originalAdmin;
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(savedEnv)) {
      applyEnvironmentValue(key, value);
    }
  }
}

test('aiAnalyticsHandler denies users without ai_analytics.view permission (403)', async () => {
  const res = await runAiHandler({
    handlerName: 'aiAnalyticsHandler',
    allowed: false,
    body: { path: '/analyze', payload: { base_salary: 3000, orders: 100, bonus: 0 } },
    tag: 'analytics-403',
  });
  assert.equal(res.code, 403);
});

test('aiAnalyticsHandler awaits upstream call and maps AbortError timeout to 504 JSON (not unhandled rejection)', async () => {
  const res = await runAiHandler({
    handlerName: 'aiAnalyticsHandler',
    allowed: true,
    body: { path: '/analyze', payload: { base_salary: 3000, orders: 100, bonus: 0 } },
    env: { AI_BACKEND_URL: 'https://ai.example.invalid', AI_INTERNAL_KEY: 'secret-key' },
    fetchImpl: () => Promise.reject(Object.assign(new Error('timed out'), { name: 'AbortError' })),
    tag: 'analytics-504',
  });
  assert.equal(res.code, 504);
  assert.match(res.body?.error ?? '', /timed out/iu);
});

test('aiAnalyticsHandler catches missing backend config inside try/catch and returns 500 JSON', async () => {
  const res = await runAiHandler({
    handlerName: 'aiAnalyticsHandler',
    allowed: true,
    body: { path: '/analyze', payload: { base_salary: 3000, orders: 100, bonus: 0 } },
    env: { AI_BACKEND_URL: undefined, AI_INTERNAL_KEY: undefined },
    tag: 'analytics-500-config',
  });
  assert.equal(res.code, 500);
  assert.equal(res.body?.error, 'Internal server error');
});

test('aiAnalyticsHandler maps upstream 5xx to 502', async () => {
  const res = await runAiHandler({
    handlerName: 'aiAnalyticsHandler',
    allowed: true,
    body: { path: '/analyze', payload: { base_salary: 3000, orders: 100, bonus: 0 } },
    env: { AI_BACKEND_URL: 'https://ai.example.invalid', AI_INTERNAL_KEY: 'secret-key' },
    fetchImpl: () => Promise.resolve(new Response('upstream failure', { status: 503 })),
    tag: 'analytics-502',
  });
  assert.equal(res.code, 502);
});

test('aiChatHandler denies users without ai_analytics.view permission (403)', async () => {
  const originalKey = api.GROQ_API_KEY;
  api.GROQ_API_KEY = 'test-groq-key';
  try {
    const res = await runAiHandler({
      handlerName: 'aiChatHandler',
      allowed: false,
      body: { messages: [{ role: 'user', content: 'hi' }] },
      tag: 'chat-403',
    });
    assert.equal(res.code, 403);
  } finally {
    api.GROQ_API_KEY = originalKey;
  }
});

test('groqChatHandler denies users without ai_analytics.view permission (403)', async () => {
  const originalKey = api.GROQ_API_KEY;
  api.GROQ_API_KEY = 'test-groq-key';
  try {
    const res = await runAiHandler({
      handlerName: 'groqChatHandler',
      allowed: false,
      body: { messages: [{ role: 'user', content: 'hi' }] },
      tag: 'groq-403',
    });
    assert.equal(res.code, 403);
  } finally {
    api.GROQ_API_KEY = originalKey;
  }
});
