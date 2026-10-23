import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { isAuthServiceUnavailable } = require('../../../api/_lib.js');

test('a token check that could not run is an outage, not a rejected session', () => {
  assert.equal(isAuthServiceUnavailable({ name: 'AuthRetryableFetchError', message: 'fetch failed', status: 0 }), true);
  assert.equal(isAuthServiceUnavailable({ message: 'fetch failed' }), true);
  assert.equal(isAuthServiceUnavailable({ message: 'upstream', status: 502 }), true);
});

test('Auth rejecting the token still counts as unauthenticated', () => {
  assert.equal(isAuthServiceUnavailable({ name: 'AuthApiError', message: 'invalid JWT', status: 401 }), false);
  assert.equal(isAuthServiceUnavailable({ name: 'AuthApiError', message: 'User not found', status: 403 }), false);
  assert.equal(isAuthServiceUnavailable(null), false);
});
