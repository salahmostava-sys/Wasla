import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';

const require = createRequire(import.meta.url);
const { createRequestGuard, getClientIp } = require('../../../api/_requestGuard.js');

function request(ip = '192.0.2.1') {
  return { headers: {}, socket: { remoteAddress: ip }, url: '/api/salary-engine' };
}
function response() {
  return Object.assign(new EventEmitter(), {
    headers: {}, statusCode: 200,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  });
}

test('burst overflow is rejected before remote work and requests recover after the window', async () => {
  let now = 0;
  let remoteCalls = 0;
  const guard = createRequestGuard({ burstLimit: 2, now: () => now,
    checkSharedLimit: async () => { remoteCalls++; return { allowed: true }; } });
  for (let i = 0; i < 2; i++) {
    const res = response();
    assert.equal(await guard(request(), res), true);
    res.emit('finish');
  }
  const denied = response();
  assert.equal(await guard(request(), denied), false);
  assert.equal(denied.statusCode, 429);
  assert.equal(denied.headers['Retry-After'], '10');
  assert.equal(remoteCalls, 2);
  now = 10_001;
  assert.equal(await guard(request(), response()), true);
});

test('only Vercel-trusted forwarding headers supply a client IP', () => {
  const req = request('::ffff:192.0.2.4');
  req.headers['x-forwarded-for'] = '198.51.100.8';
  assert.equal(getClientIp(req, false), '192.0.2.4');
  assert.equal(getClientIp(req, true), '198.51.100.8');
  req.headers['x-forwarded-for'] = 'spoofed, 198.51.100.8';
  assert.equal(getClientIp(req, true), 'unknown');
});

test('configured proxy hops use the trusted boundary, not spoofed prefixes', () => {
  const req = request('192.0.2.4');
  req.headers['x-forwarded-for'] = '203.0.113.99, 198.51.100.8';
  assert.equal(getClientIp(req, false, '0'), '192.0.2.4');
  assert.equal(getClientIp(req, false, '1'), '198.51.100.8');
  assert.equal(getClientIp(req, false, '2'), '203.0.113.99');
  assert.equal(getClientIp(req, false, '3'), '203.0.113.99');
  req.headers['x-forwarded-for'] = '203.0.113.99, invalid';
  assert.equal(getClientIp(req, false, '1'), 'unknown');
  assert.throws(() => getClientIp(req, false, 'true'), /TRUSTED_PROXY_HOPS/);
});

test('IPv6 addresses in the same subnet share the burst limit', async () => {
  const guard = createRequestGuard({ burstLimit: 1, checkSharedLimit: async () => ({ allowed: true }) });
  const first = response();
  assert.equal(await guard(request('2001:db8:1234:5600::1'), first), true);
  first.emit('finish');
  const denied = response();
  assert.equal(await guard(request('2001:db8:1234:56ff::99'), denied), false);
  assert.equal(denied.statusCode, 429);
});

test('a disconnected caller cannot continue after a pending limiter resolves', async () => {
  let resolveLimit;
  let signal;
  const guard = createRequestGuard({ checkSharedLimit: (_, abortSignal) => {
    signal = abortSignal;
    return new Promise((resolve) => { resolveLimit = resolve; });
  } });
  const res = response();
  const pending = guard(request(), res);
  res.emit('close');
  resolveLimit({ allowed: true });
  assert.equal(await pending, false);
  assert.equal(signal.aborted, true);
  assert.equal(res.body, undefined);
});

test('a hung limiter times out, cancels remote work and fails closed', async () => {
  let signal;
  const guard = createRequestGuard({ sharedTimeoutMs: 5, checkSharedLimit: (_, abortSignal) => {
    signal = abortSignal;
    return new Promise(() => {});
  } });
  const res = response();
  assert.equal(await guard(request(), res), false);
  assert.equal(res.statusCode, 503);
  assert.equal(signal.aborted, true);
});

for (const remoteResult of [{ allowed: false, reset_at: new Date(60_000).toISOString() }, null, new Error('offline')]) {
  test(`shared limiter ${remoteResult instanceof Error ? 'failure' : remoteResult ? 'denial' : 'empty result'} blocks the request`, async () => {
    const guard = createRequestGuard({ now: () => 0, checkSharedLimit: async () => {
      if (remoteResult instanceof Error) throw remoteResult;
      return remoteResult;
    } });
    const res = response();
    assert.equal(await guard(request(), res), false);
    assert.equal(res.statusCode, remoteResult?.allowed === false ? 429 : 503);
    assert.ok(Number(res.headers['Retry-After']) > 0);
  });
}

test('untrusted IP churn cannot grow state past its cap or evict an active limit', async () => {
  let now = 0;
  const guard = createRequestGuard({ maxKeys: 2, now: () => now,
    checkSharedLimit: async () => ({ allowed: true }) });
  for (const ip of ['192.0.2.1', '192.0.2.2']) {
    const res = response();
    assert.equal(await guard(request(ip), res), true);
    res.emit('finish');
  }
  const denied = response();
  assert.equal(await guard(request('192.0.2.3'), denied), false);
  assert.equal(denied.statusCode, 503);
  now = 10_001;
  assert.equal(await guard(request('192.0.2.3'), response()), true);
});

test('concurrency exhaustion rejects before remote work and releases the slot once', async () => {
  let remoteCalls = 0;
  const guard = createRequestGuard({ maxConcurrent: 1,
    checkSharedLimit: async () => { remoteCalls++; return { allowed: true }; } });
  const firstRes = response();
  assert.equal(await guard(request(), firstRes), true);
  const second = response();
  assert.equal(await guard(request('192.0.2.2'), second), false);
  assert.equal(second.statusCode, 503);
  assert.equal(remoteCalls, 1);
  firstRes.emit('finish');
  firstRes.emit('close');
  assert.equal(await guard(request('192.0.2.2'), response()), true);
});
