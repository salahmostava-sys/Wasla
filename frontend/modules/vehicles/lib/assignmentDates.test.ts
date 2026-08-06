import { describe, expect, it } from 'vitest';
import { startDatePayload, toLocalInput } from './assignmentDates';

describe('startDatePayload', () => {
  it('writes both the timestamp and the plain date, since fuel/km import attributes days by start_date', () => {
    const payload = startDatePayload('2026-08-01T09:30');

    // Guards the whole point of this module: omitting start_date would leave the import
    // resolving days against a stale handover date.
    expect(Object.keys(payload).sort()).toEqual(['start_at', 'start_date']);
    expect(payload.start_date).toBe('2026-08-01');
    expect(new Date(payload.start_at).getTime()).toBe(new Date('2026-08-01T09:30').getTime());
  });

  it('keeps start_date on the local calendar day, not the UTC one', () => {
    // A late-evening local time can already be the next day in UTC; the date the rider took
    // the bike is the local one, and that is what the import compares against.
    const { start_date: startDate } = startDatePayload('2026-08-01T23:45');
    expect(startDate).toBe('2026-08-01');
  });
});

describe('toLocalInput', () => {
  it('formats a stored timestamp for a datetime-local input', () => {
    expect(toLocalInput('2026-08-01T09:30:00.000Z')).toMatch(/^2026-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it('round-trips through startDatePayload without shifting the day', () => {
    const original = '2026-08-01T09:30';
    expect(toLocalInput(startDatePayload(original).start_at)).toBe(original);
  });

  it('returns an empty string for a missing or unparseable value', () => {
    expect(toLocalInput(null)).toBe('');
    expect(toLocalInput('')).toBe('');
    expect(toLocalInput('not-a-date')).toBe('');
  });
});
