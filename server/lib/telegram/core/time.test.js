import assert from 'node:assert/strict';
import test from 'node:test';
import { riyadhMonth, riyadhToday } from './time.js';

test('riyadhToday crosses midnight in Riyadh, not UTC', () => {
  assert.equal(riyadhToday(new Date('2026-11-01T21:30:00Z')), '2026-11-02');
  assert.equal(riyadhToday(new Date('2026-11-01T20:59:59Z')), '2026-11-01');
});

test('riyadhToday is zero-padded and handles the New Year boundary', () => {
  assert.equal(riyadhToday(new Date('2026-03-05T10:00:00Z')), '2026-03-05');
  assert.equal(riyadhToday(new Date('2026-12-31T21:30:00Z')), '2027-01-01');
});

test('riyadhMonth crosses the month boundary in Riyadh, not UTC', () => {
  assert.equal(riyadhMonth(new Date('2026-11-30T21:30:00Z')), '2026-12');
  assert.equal(riyadhMonth(new Date('2026-11-15T10:00:00Z')), '2026-11');
  assert.equal(riyadhMonth(new Date('2026-12-31T21:30:00Z')), '2027-01');
  assert.equal(riyadhMonth(new Date('2026-03-05T10:00:00Z')), '2026-03');
});

test('default argument uses the current instant', () => {
  assert.match(riyadhToday(), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(riyadhMonth(), /^\d{4}-\d{2}$/);
});
