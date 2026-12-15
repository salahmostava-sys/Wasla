import { strict as assert } from 'node:assert';
import test from 'node:test';

import {
  AUDIT_ARGS,
  isTransientAuditFailure,
  runAuditWithRetry,
} from './npm-audit-retry.mjs';

test('production dependency checks block high and critical findings', () => {
  assert.ok(AUDIT_ARGS.includes('--audit-level=high'));
  assert.ok(AUDIT_ARGS.includes('--omit=dev'));
});

test('classifies npm registry 503 as transient', () => {
  assert.equal(
    isTransientAuditFailure('npm warn audit 503 Service Unavailable - POST https://registry.npmjs.org/-/npm/v1/security/audits/quick'),
    true,
  );
});

test('classifies common transient network errors as retryable', () => {
  assert.equal(isTransientAuditFailure('npm error code EAI_AGAIN'), true);
  assert.equal(isTransientAuditFailure('npm error socket hang up'), true);
});

test('does not classify a real vulnerability report as transient', () => {
  assert.equal(
    isTransientAuditFailure('1 critical severity vulnerability\nRun npm audit fix for details.'),
    false,
  );
});

test('retries a transient failure and succeeds on the next attempt', async () => {
  const results = [
    { status: 1, output: 'npm warn audit 503 Service Unavailable' },
    { status: 0, output: 'found 0 vulnerabilities' },
  ];
  const waits = [];
  let calls = 0;

  const status = await runAuditWithRetry({
    runAudit: () => results[calls++],
    wait: async (ms) => { waits.push(ms); },
    write: () => {},
    baseDelayMs: 10,
  });

  assert.equal(status, 0);
  assert.equal(calls, 2);
  assert.deepEqual(waits, [10]);
});

test('does not retry a real npm audit security failure', async () => {
  let calls = 0;
  const waits = [];

  const status = await runAuditWithRetry({
    runAudit: () => {
      calls += 1;
      return { status: 1, output: '1 critical severity vulnerability' };
    },
    wait: async (ms) => { waits.push(ms); },
    write: () => {},
    baseDelayMs: 10,
  });

  assert.equal(status, 1);
  assert.equal(calls, 1);
  assert.deepEqual(waits, []);
});

test('fails after the bounded retry limit when the registry stays unavailable', async () => {
  let calls = 0;
  const waits = [];

  const status = await runAuditWithRetry({
    runAudit: () => {
      calls += 1;
      return { status: 1, output: 'npm error audit 503 Service Unavailable' };
    },
    wait: async (ms) => { waits.push(ms); },
    write: () => {},
    maxAttempts: 3,
    baseDelayMs: 10,
  });

  assert.equal(status, 1);
  assert.equal(calls, 3);
  assert.deepEqual(waits, [10, 20]);
});
