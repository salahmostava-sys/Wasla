interface LocalDataApiOptions {
  development: boolean;
  hostname: string;
  directDataApi?: string;
}

/** Keep Auth/Storage/Realtime on Supabase; Data API requests pass through server limits. */
export function createDataGatewayFetch(supabaseUrl: string, local?: LocalDataApiOptions): typeof fetch {
  // Explicit local preview support for databases that do not have the gateway
  // migrations yet. The caller's JWT and database RLS still apply to requests.
  if (local?.development && local.directDataApi === 'true'
    && ['localhost', '127.0.0.1', '[::1]'].includes(local.hostname)) {
    return (input, init) => fetch(input, init);
  }
  const origin = new URL(supabaseUrl).origin;
  return (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== origin || !url.pathname.startsWith('/rest/v1/')) return fetch(input, init);
    const proxyPath = `/api/data?path=${encodeURIComponent(url.pathname + url.search)}`;
    if (input instanceof Request) {
      const request = new Request(input, init);
      return fetch(new Request(new URL(proxyPath, window.location.origin), request));
    }
    return fetch(proxyPath, init);
  };
}
