import { useEffect, useState } from 'react';

/**
 * Trails `value` by `delayMs`, resetting the timer on every change.
 *
 * Exists for values that feed a react-query key. A raw filter value there means one
 * full refetch per keystroke or per click inside a date-range picker; debouncing the
 * key instead of the input keeps the control instant while the network waits for the
 * user to settle.
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    if (debounced === value) return;
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs, debounced]);

  return debounced;
}
