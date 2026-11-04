/**
 * Runs `fn` with the machine time zone switched to `timeZone`, then restores it.
 * Lets tests prove Riyadh-based logic does not depend on the device clock.
 */
export function withDeviceTimeZone<T>(timeZone: string, fn: () => T): T {
  const previous = process.env.TZ;
  process.env.TZ = timeZone;
  try {
    return fn();
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
}
