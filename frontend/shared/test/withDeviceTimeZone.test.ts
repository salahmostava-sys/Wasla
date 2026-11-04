import { describe, expect, it } from 'vitest';
import { withDeviceTimeZone } from './withDeviceTimeZone';

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

describe('withDeviceTimeZone', () => {
  it('switches the zone inside the callback and restores the host zone after it', () => {
    const before = zone();
    const inside = withDeviceTimeZone('Pacific/Honolulu', () => new Date(0).getTimezoneOffset());

    expect(inside).toBe(600);
    expect(zone()).toBe(before);
  });

  it('restores the host zone when the callback throws', () => {
    const before = zone();

    expect(() =>
      withDeviceTimeZone('Pacific/Honolulu', () => {
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(zone()).toBe(before);
  });

  it('keeps the zone switched until an async callback settles, then restores it', async () => {
    const before = zone();
    const pending = withDeviceTimeZone('Pacific/Honolulu', async () => {
      await Promise.resolve();
      return new Date(0).getTimezoneOffset();
    });

    expect(await pending).toBe(600);
    expect(zone()).toBe(before);
  });
});
