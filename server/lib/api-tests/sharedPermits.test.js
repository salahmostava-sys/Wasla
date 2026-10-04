import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createSharedPermits } = require('../../../api/_sharedPermits.js');
const grant = (reset = 60_000) => ({ allowed: true, permits: 5, reset_at: new Date(reset).toISOString() });

test('twelve sequential admissions need three reservations', async () => {
  let reservations = 0;
  const permits = createSharedPermits({ now: () => 0, reserve: async () => { reservations++; return grant(); } });
  for (let i = 0; i < 12; i++) assert.equal((await permits('client')).allowed, true);
  assert.equal(reservations, 3);
});

test('parallel callers share refills and never reuse a consumed permit', async () => {
  let reservations = 0;
  const permits = createSharedPermits({ now: () => 0, reserve: async () => {
    reservations++;
    await Promise.resolve();
    return reservations <= 2 ? grant() : { allowed: false, permits: 0, reset_at: new Date(60_000).toISOString() };
  } });
  const admissions = await Promise.all(Array.from({ length: 12 }, () => permits('client')));
  assert.equal(admissions.filter(permit => permit?.allowed).length, 10);
  assert.equal(reservations, 3);
});

test('two warm runtimes cannot exceed the shared reservation budget', async () => {
  let reserved = 0;
  const reserve = async () => {
    reserved += 5;
    return reserved <= 20 ? grant() : { allowed: false, permits: 0, reset_at: new Date(60_000).toISOString() };
  };
  const runtimes = [createSharedPermits({ now: () => 0, reserve }), createSharedPermits({ now: () => 0, reserve })];
  const admissions = await Promise.all(Array.from({ length: 30 }, (_, i) => runtimes[i % 2]('client')));
  assert.equal(admissions.filter(permit => permit?.allowed).length, 20);
});

test('unused credits expire at the database window boundary', async () => {
  let time = 0;
  let reservations = 0;
  const permits = createSharedPermits({ now: () => time, reserve: async () => { reservations++; return grant(time + 1000); } });
  assert.equal((await permits('client')).allowed, true);
  time = 1001;
  assert.equal((await permits('client')).allowed, true);
  assert.equal(reservations, 2);
});

test('cancelled waiters do not consume credits reserved for a live caller', async () => {
  let finish;
  let reservations = 0;
  const permits = createSharedPermits({ now: () => 0, reserve: () => {
    reservations++;
    return new Promise(resolve => { finish = resolve; });
  } });
  const controller = new AbortController();
  const cancelled = permits('client', controller.signal);
  const live = permits('client');
  controller.abort();
  finish(grant());
  assert.equal(await cancelled, null);
  assert.equal((await live).allowed, true);
  for (let i = 0; i < 4; i++) assert.equal((await permits('client')).allowed, true);
  assert.equal(reservations, 1);
});

for (const reservation of [null, { ...grant(), permits: 0 }, { ...grant(), permits: 6 }, { ...grant(), reset_at: 'bad' }]) {
  test(`invalid reservation fails closed: ${JSON.stringify(reservation)}`, async () => {
    const permits = createSharedPermits({ now: () => 0, reserve: async () => reservation });
    assert.equal(await permits('client'), null);
  });
}

test('reservation failure never creates credits', async () => {
  const permits = createSharedPermits({ reserve: async () => { throw new Error('unavailable'); } });
  await assert.rejects(permits('client'), /unavailable/);
});

test('cache capacity rejects new clients until expired entries can be removed', async () => {
  let time = 0;
  let reservations = 0;
  const permits = createSharedPermits({ maxKeys: 2, now: () => time, reserve: async () => { reservations++; return grant(time + 1000); } });
  await permits('first');
  await permits('second');
  assert.equal(await permits('third'), null);
  assert.equal(reservations, 2);
  time = 10_001;
  assert.equal((await permits('third')).allowed, true);
});
