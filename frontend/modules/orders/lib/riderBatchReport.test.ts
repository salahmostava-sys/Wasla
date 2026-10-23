import { describe, expect, it } from 'vitest';

import type { RiderBatchResult } from '@services/telegramService';
import { describeRiderBatch } from './riderBatchReport';

const result = (overrides: Partial<RiderBatchResult> = {}): RiderBatchResult => ({
  date: '2026-07-27',
  requested: 1,
  unknown: 0,
  sent: 0,
  already_sent: 0,
  failed: 0,
  failure_reason: null,
  unformatted: 0,
  skipped: {},
  ...overrides,
});

describe('describeRiderBatch', () => {
  it('never returns nothing, whatever the outcome', () => {
    // The bug this replaces: every notice sat behind its own count > 0 check, so a
    // run that sent nothing and reported no reason showed no toast at all and the
    // button looked broken.
    const notices = describeRiderBatch(result());

    expect(notices).toHaveLength(1);
    expect(notices[0].kind).toBe('nothing');
    expect(notices[0].description).toContain('1 مندوب');
  });

  it('reports a successful send with the day it covered', () => {
    const notices = describeRiderBatch(result({ requested: 3, sent: 3 }));

    expect(notices).toHaveLength(1);
    expect(notices[0].tone).toBe('success');
    expect(notices[0].message).toContain('3 مناديب');
    expect(notices[0].message).toContain('2026-07-27');
  });

  it('names every skip reason with its count', () => {
    const notices = describeRiderBatch(result({
      requested: 5,
      sent: 1,
      skipped: { no_target: 2, not_linked: 1, inactive: 1 },
    }));

    const skipped = notices.find((n) => n.kind === 'skipped');
    expect(skipped?.message).toContain('تم تخطي 4 من 5');
    expect(skipped?.description).toContain('تارجت');
    expect(skipped?.description).toContain('غير مربوط');
    expect(skipped?.description).toContain('خارج الخدمة');
  });

  it('counts ids that match no employee towards the skipped total', () => {
    const notices = describeRiderBatch(result({ requested: 2, unknown: 2 }));

    const skipped = notices.find((n) => n.kind === 'skipped');
    expect(skipped?.message).toContain('تم تخطي 2 من مندوبَين');
    expect(skipped?.description).toContain('غير موجود في سجل الموظفين');
    // A reported reason means this is no longer the unexplained "nothing" case.
    expect(notices.some((n) => n.kind === 'nothing')).toBe(false);
  });

  it('names an unrecognised reason rather than dropping the rider from the tally', () => {
    // The server maps a row with no usable skip_reason to 'unknown_reason' instead
    // of counting it as neither sent nor skipped, which used to make the numbers
    // stop adding up to `requested`.
    const notices = describeRiderBatch(result({ requested: 2, sent: 1, skipped: { unknown_reason: 1 } }));

    const skipped = notices.find((n) => n.kind === 'skipped');
    expect(skipped?.message).toContain('تم تخطي 1 من مندوبَين');
    expect(skipped?.description).toContain('سبب غير معروف');
  });

  it('carries the server failure reason so nobody opens DevTools', () => {
    const notices = describeRiderBatch(result({
      failed: 1,
      failure_reason: "Bad Request: can't parse entities",
    }));

    const failure = notices.find((n) => n.kind === 'failed');
    expect(failure?.tone).toBe('error');
    expect(failure?.description).toContain("can't parse entities");
  });

  it('flags an unformatted delivery separately from a failure', () => {
    const notices = describeRiderBatch(result({ sent: 1, unformatted: 1 }));

    expect(notices.map((n) => n.kind)).toEqual(['sent', 'unformatted']);
    expect(notices.find((n) => n.kind === 'unformatted')?.tone).toBe('warning');
  });

  it('offers the already-sent notice so the caller can attach a resend', () => {
    const notices = describeRiderBatch(result({ already_sent: 2 }));

    const already = notices.find((n) => n.kind === 'already_sent');
    expect(already?.message).toContain('2 مندوب');
    expect(already?.message).toContain('2026-07-27');
  });

  it('reports several outcomes from one run together', () => {
    const notices = describeRiderBatch(result({
      requested: 6,
      sent: 2,
      failed: 1,
      failure_reason: 'chat not found',
      already_sent: 1,
      skipped: { no_target: 2 },
    }));

    expect(notices.map((n) => n.kind)).toEqual(['sent', 'failed', 'already_sent', 'skipped']);
  });
});
