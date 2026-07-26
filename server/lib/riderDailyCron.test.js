/**
 * Rider daily cron regression tests — authorization gate and business date.
 *
 * These are the two things that cannot be checked against a database locally but
 * would be silently wrong in production:
 *   * the endpoint must fail closed when CRON_SECRET is unset, because a scheduled
 *     run has no user JWT and therefore none of the usual auth applies;
 *   * the date the riders are told about must be the Riyadh date, not the UTC one.
 *     Vercel Cron schedules are UTC, so late-evening runs would otherwise report
 *     the previous day.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { riderDailyCronHandler, riyadhToday } from './handlers.js';

/** Minimal res double. */
function makeRes() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    setHeader(name, value) { this.headers[name] = value; },
  };
}

const makeReq = (authorization) => ({
  method: 'GET',
  headers: authorization === undefined ? {} : { authorization },
});

async function runWithSecret(secret, authorization) {
  const previous = process.env.CRON_SECRET;
  if (secret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = secret;
  try {
    const res = makeRes();
    await riderDailyCronHandler(makeReq(authorization), res);
    return res;
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
}

test('rider daily cron fails closed when CRON_SECRET is not configured', async () => {
  // Without this, an unset secret would make the endpoint publicly triggerable.
  const res = await runWithSecret(undefined, 'Bearer anything');
  assert.equal(res.statusCode, 401);

  const noHeader = await runWithSecret(undefined, undefined);
  assert.equal(noHeader.statusCode, 401);
});

test('rider daily cron rejects a wrong or malformed bearer token', async () => {
  assert.equal((await runWithSecret('right-secret', 'Bearer wrong-secret')).statusCode, 401);
  assert.equal((await runWithSecret('right-secret', 'right-secret')).statusCode, 401);
  assert.equal((await runWithSecret('right-secret', undefined)).statusCode, 401);
  assert.equal((await runWithSecret('right-secret', 'Bearer right-secret-extra')).statusCode, 401);
});

test('rider daily cron accepts the matching bearer token', async () => {
  // No service-role key is configured in tests, so the run fails later — the point
  // is that it gets past the authorization gate rather than returning 401.
  const res = await runWithSecret('right-secret', 'Bearer right-secret');
  assert.notEqual(res.statusCode, 401);
});

test('riyadhToday reports the Riyadh day, not the UTC one', () => {
  // 22:00 UTC is already 01:00 the next day in Riyadh (UTC+3).
  assert.deepEqual(riyadhToday(new Date('2026-07-19T22:00:00Z')), {
    date: '2026-07-20',
    monthYear: '2026-07',
    day: 20,
  });

  // A run at 18:00 UTC (21:00 Riyadh) stays on the same calendar day.
  assert.deepEqual(riyadhToday(new Date('2026-07-19T18:00:00Z')), {
    date: '2026-07-19',
    monthYear: '2026-07',
    day: 19,
  });

  // Month and year rollover must follow Riyadh too.
  assert.deepEqual(riyadhToday(new Date('2026-07-31T21:30:00Z')), {
    date: '2026-08-01',
    monthYear: '2026-08',
    day: 1,
  });
});
