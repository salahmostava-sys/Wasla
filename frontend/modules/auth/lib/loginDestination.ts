/** Restore only a local route saved by ProtectedRoute. */
export function getLoginDestination(state: unknown): string {
  if (!state || typeof state !== 'object' || !('from' in state)) return '/';
  const from = state.from;
  if (!from || typeof from !== 'object' || !('pathname' in from)) return '/';
  const pathname = from.pathname;
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || pathname.startsWith('//') || pathname.includes('\\')) return '/';
  if (Array.from(pathname).some(character => character.charCodeAt(0) <= 32)) return '/';
  const search = 'search' in from && typeof from.search === 'string' && from.search.startsWith('?') ? from.search : '';
  const hash = 'hash' in from && typeof from.hash === 'string' && from.hash.startsWith('#') ? from.hash : '';
  const destination = new URL(pathname + search + hash, 'https://wasla.local');
  let loginPath = destination.pathname;
  while (loginPath.endsWith('/')) loginPath = loginPath.slice(0, -1);
  if (loginPath === '/login') return '/';
  return destination.pathname + destination.search + destination.hash;
}
