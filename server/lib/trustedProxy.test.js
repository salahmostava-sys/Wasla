import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { trustedProxyHops } from './trustedProxy.js';

const servers = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

async function createServer(hops) {
  const app = express();
  app.set('trust proxy', hops);
  app.use(rateLimit({ windowMs: 60_000, limit: 1, validate: false }));
  app.get('/test', (req, res) => res.json({ ip: req.ip }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}/test`;
}

test('proxy hops default off and reject unsafe configuration', () => {
  assert.equal(trustedProxyHops(undefined), 0);
  assert.equal(trustedProxyHops('1'), 1);
  assert.throws(() => trustedProxyHops('true'), /TRUSTED_PROXY_HOPS/);
  assert.throws(() => trustedProxyHops('-1'), /TRUSTED_PROXY_HOPS/);
});

test('without a trusted proxy forwarded addresses cannot evade the limiter', async () => {
  const url = await createServer(trustedProxyHops(undefined));
  assert.equal((await fetch(url, { headers: { 'X-Forwarded-For': '198.51.100.1' } })).status, 200);
  assert.equal((await fetch(url, { headers: { 'X-Forwarded-For': '198.51.100.2' } })).status, 429);
});

test('one trusted proxy uses only the rightmost forwarded hop, not spoofed prefixes', async () => {
  const url = await createServer(trustedProxyHops('1'));
  const request = (header) => fetch(url, { headers: { 'X-Forwarded-For': header } });
  assert.equal((await request('203.0.113.42, 198.51.100.1')).status, 200);
  assert.equal((await request('203.0.113.99, 198.51.100.1')).status, 429);
  assert.equal((await request('203.0.113.99, 198.51.100.2')).status, 200);
});
