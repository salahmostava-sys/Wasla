const hostTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Runs `fn` with the machine time zone switched to `timeZone`, then puts the host zone back
 * (also when `fn` throws). If `fn` returns a promise the zone stays switched until it settles.
 * Lets tests prove Riyadh-based logic does not depend on the device clock.
 *
 * The host zone is restored by name, not by deleting `TZ`: on Node/Windows deleting it leaves
 * the process in the last zone that was set.
 */
export function withDeviceTimeZone<T>(timeZone: string, fn: () => T): T {
  const previous = hostTimeZone();
  const restore = () => {
    process.env.TZ = previous;
  };
  process.env.TZ = timeZone;
  let result: T;
  try {
    result = fn();
  } catch (error) {
    restore();
    throw error;
  }
  if (result instanceof Promise) {
    return result.finally(restore) as T;
  }
  restore();
  return result;
}
