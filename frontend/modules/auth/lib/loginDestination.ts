/** Restore only a local route saved by ProtectedRoute. */
function readFrom(state: unknown): object | null {
  if (!state || typeof state !== 'object' || !('from' in state)) return null;
  const from = state.from;
  if (!from || typeof from !== 'object') return null;
  return from;
}

function readSafePathname(from: object): string | null {
  if (!('pathname' in from)) return null;
  const pathname = from.pathname;
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || pathname.startsWith('//') || pathname.includes('\\')) return null;
  if (Array.from(pathname).some(character => character.charCodeAt(0) <= 32)) return null;
  return pathname;
}

function readPrefixed(from: object, key: 'search' | 'hash', prefix: string): string {
  const value = (from as Record<string, unknown>)[key];
  return key in from && typeof value === 'string' && value.startsWith(prefix) ? value : '';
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
