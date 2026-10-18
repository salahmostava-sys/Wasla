import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRateLimit } from './rateLimit.js';

test('rate limit denies an empty successful RPC response', async () => {
  const client = { rpc: async () => ({ data: [], error: null }) };
  const result = await checkRateLimit(client, {
    subject: 'user-1', action: 'test', limit: 10, windowSeconds: 60,
  });
  assert.deepEqual(result, { allowed: false, remaining: 0 });
});
