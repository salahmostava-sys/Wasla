import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';

process.env.SUPABASE_URL = 'https://gateway-fixture.supabase.co';
process.env.SUPABASE_ANON_KEY = 'fixture-public-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-server-secret';
const require = createRequire(import.meta.url);
const { dataGatewayHandler } = await import('../domains/dataGateway.js');
const { getDataGatewayHeaders } = require('../../../api/_lib.js');
const originalFetch = global.fetch;
after(() => { global.fetch = originalFetch; });

function response() {
  return Object.assign(new EventEmitter(), {
    statusCode: 200, headers: {},
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name] = value; },
    json(body) { this.body = body; this.emit('finish'); return this; },
    send(body) { this.body = body; this.emit('finish'); return this; },
    end() { this.emit('finish'); },
  });
}
let nextIp = 10;
function request(path, method = 'GET') {
  return { method, url: `/api/data?path=${encodeURIComponent(path)}`, socket: { remoteAddress: `192.0.2.${nextIp++}` },
    headers: { authorization: 'Bearer fixture-user-token', apikey: 'attacker-key', 'x-wasla-data-gateway': 'attacker-key' } };
}

test('gateway preserves caller authorization, filters and pagination without elevating privileges', async () => {
  const calls = [];
  global.fetch = async (input, init) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    if (url.pathname.endsWith('/reserve_api_ingress_permits')) return new Response(JSON.stringify([{ allowed: true, permits: 5, reset_at: new Date(Date.now() + 60_000).toISOString() }]));
    if (url.pathname.endsWith('/register_wasla_data_gateway')) return new Response('null');
    return new Response(JSON.stringify([{ id: 'visible-to-caller' }]), {
      headers: { 'content-type': 'application/json', 'content-range': '0-0/10', 'x-wasla-data-gateway': 'must-not-leak' },
    });
  };
  const req = request('/rest/v1/employees?select=id&name=eq.Test');
  req.headers.range = '0-9';
  const res = response();
  await dataGatewayHandler(req, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(String(res.body)), [{ id: 'visible-to-caller' }]);
  const dataCall = calls.find((call) => call.url.pathname === '/rest/v1/employees');
  assert.equal(dataCall.url.host, 'gateway-fixture.supabase.co');
  assert.equal(dataCall.url.searchParams.get('name'), 'eq.Test');
  assert.equal(dataCall.init.headers.Authorization, 'Bearer fixture-user-token');
  assert.equal(dataCall.init.headers.apikey, 'fixture-public-key');
  assert.equal(dataCall.init.headers.range, '0-9');
  assert.equal(dataCall.init.headers['x-wasla-data-gateway'], getDataGatewayHeaders()['x-wasla-data-gateway']);
  assert.notEqual(dataCall.init.headers.Authorization, 'Bearer fixture-server-secret');
  assert.equal(res.headers['content-range'], '0-0/10');
  assert.equal(res.headers['x-wasla-data-gateway'], undefined);
});

for (const body of [{ name: 'Allowed update' }, '{"name":"Allowed update"}']) {
  test(`forwards ${typeof body === 'string' ? 'raw' : 'parsed'} JSON writes without changing the payload`, async () => {
    global.fetch = async (input, init) => {
      if (String(input).includes('/reserve_api_ingress_permits')) return new Response(JSON.stringify([{ allowed: true, permits: 5, reset_at: new Date(Date.now() + 60_000).toISOString() }]));
      assert.equal(init.method, 'PATCH');
      assert.equal(init.body, '{"name":"Allowed update"}');
      assert.equal(init.headers.prefer, 'return=representation');
      return new Response('[{"name":"Allowed update"}]');
    };
    const req = request('/rest/v1/employees?id=eq.visible-id', 'PATCH');
    req.body = body;
    req.headers.prefer = 'return=representation';
    const res = response();
    await dataGatewayHandler(req, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(JSON.parse(String(res.body)), [{ name: 'Allowed update' }]);
  });
}

for (const status of [403, 429]) {
  test(`preserves upstream ${status} instead of elevating or retrying the caller`, async () => {
    global.fetch = async (input) => {
      if (String(input).includes('/reserve_api_ingress_permits')) return new Response(JSON.stringify([{ allowed: true, permits: 5, reset_at: new Date(Date.now() + 60_000).toISOString() }]));
      return new Response('{"message":"denied"}', { status, headers: { 'retry-after': '20' } });
    };
    const res = response();
    await dataGatewayHandler(request('/rest/v1/employees'), res);
    assert.equal(res.statusCode, status);
    assert.equal(res.headers['retry-after'], '20');
    assert.deepEqual(JSON.parse(String(res.body)), { message: 'denied' });
  });
}

test('HEAD requests preserve counts without a response body', async () => {
  global.fetch = async (input, init) => {
    if (String(input).includes('/reserve_api_ingress_permits')) return new Response(JSON.stringify([{ allowed: true, permits: 5, reset_at: new Date(Date.now() + 60_000).toISOString() }]));
    assert.equal(init.method, 'HEAD');
    assert.equal(init.body, undefined);
    return new Response(null, { headers: { 'content-range': '*/120' } });
  };
  const res = response();
  await dataGatewayHandler(request('/rest/v1/employees?select=id', 'HEAD'), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.length, 0);
  assert.equal(res.headers['content-range'], '*/120');
});

for (const declared of [true, false]) {
  test(`bounds a large ${declared ? 'declared' : 'streamed'} upstream response`, async () => {
    let signal;
    global.fetch = async (input, init) => {
      if (String(input).includes('/reserve_api_ingress_permits')) return new Response(JSON.stringify([{ allowed: true, permits: 5, reset_at: new Date(Date.now() + 60_000).toISOString() }]));
      signal = init.signal;
      return declared ? new Response('large', { headers: { 'content-length': String(5 * 1024 * 1024) } }) :
        new Response(new Uint8Array(4 * 1024 * 1024 + 1));
    };
    const res = response();
    await dataGatewayHandler(request('/rest/v1/employees'), res);
    assert.equal(res.statusCode, 502);
    assert.equal(signal.aborted, true);
    assert.deepEqual(res.body, { error: 'Data service temporarily unavailable' });
  });
}

for (const path of ['https://evil.example/rest/v1/employees', '/auth/v1/admin/users', '/rest/v1/../auth/v1/admin/users', '/rest/v1/rpc/a/b']) {
  test(`rejects a non-Data-API target: ${path}`, async () => {
    global.fetch = () => { throw new Error('Must not reach the network'); };
    const res = response();
    await dataGatewayHandler(request(path), res);
    assert.equal(res.statusCode, 400);
  });
}

test('missing authorization and oversized writes are rejected before remote work', async () => {
  global.fetch = () => { throw new Error('Must not reach the network'); };
  const noAuth = request('/rest/v1/employees');
  delete noAuth.headers.authorization;
  const denied = response();
  await dataGatewayHandler(noAuth, denied);
  assert.equal(denied.statusCode, 401);
  const huge = request('/rest/v1/employees', 'POST');
  huge.headers['content-length'] = String(2 * 1024 * 1024 + 1);
  const tooLarge = response();
  await dataGatewayHandler(huge, tooLarge);
  assert.equal(tooLarge.statusCode, 413);
});

test('ten data reads reuse reservations without skipping any upstream read', async () => {
  let reservations = 0;
  let dataReads = 0;
  global.fetch = async (input) => {
    if (String(input).includes('/reserve_api_ingress_permits')) {
      reservations++;
      return new Response(JSON.stringify([{ allowed: true, permits: 5, reset_at: new Date(Date.now() + 60_000).toISOString() }]));
    }
    dataReads++;
    return new Response('[]');
  };
  const template = request('/rest/v1/employees');
  for (let i = 0; i < 10; i++) {
    const res = response();
    await dataGatewayHandler({ ...template, headers: { ...template.headers } }, res);
    assert.equal(res.statusCode, 200);
  }
  assert.equal(dataReads, 10);
  assert.equal(reservations, 2);
});

test('a shared ingress limit blocks the gateway before any data or auth call', async () => {
  let calls = 0;
  global.fetch = async (input) => {
    calls++;
    assert.ok(String(input).endsWith('/reserve_api_ingress_permits'));
    return new Response(JSON.stringify([{ allowed: false }]));
  };
  const res = response();
  await dataGatewayHandler(request('/rest/v1/employees'), res);
  assert.equal(res.statusCode, 429);
  assert.equal(calls, 1);
});
