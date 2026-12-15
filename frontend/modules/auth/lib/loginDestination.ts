const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Starts with a single '/', and contains no backslash. */
const SAFE_LOCAL_PATH = /^\/(?!\/)[^\\]*$/;

const hasControlOrSpace = (value: string): boolean =>
  Array.from(value).some(character => character.charCodeAt(0) <= 32);

/** Restore only a local route saved by ProtectedRoute. */
function readFrom(state: unknown): Record<string, unknown> | null {
  if (!isRecord(state)) return null;
  const from = state.from;
  return isRecord(from) ? from : null;
}

function readSafePathname(from: Record<string, unknown>): string | null {
  const pathname = from.pathname;
  const safe = typeof pathname === 'string' && SAFE_LOCAL_PATH.test(pathname) && !hasControlOrSpace(pathname);
  return safe ? pathname : null;
}

function readPrefixed(from: Record<string, unknown>, key: 'search' | 'hash', prefix: string): string {
  const value = from[key];
  return typeof value === 'string' && value.startsWith(prefix) ? value : '';
}

function stripTrailingSlashes(path: string): string {
  let end = path.length;
  while (end > 0 && path[end - 1] === '/') end -= 1;
  return path.slice(0, end);
}

export function getLoginDestination(state: unknown): string {
  const from = readFrom(state);
  const pathname = from ? readSafePathname(from) : null;
  if (!from || pathname === null) return '/';
  const search = readPrefixed(from, 'search', '?');
  const hash = readPrefixed(from, 'hash', '#');
  const destination = new URL(pathname + search + hash, 'https://wasla.local');
  if (stripTrailingSlashes(destination.pathname) === '/login') return '/';
  return destination.pathname + destination.search + destination.hash;
}
