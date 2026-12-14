interface LocalDataApiOptions {
  development: boolean;
  hostname: string;
  directDataApi?: string;
}

/** Preserve HTTP status through PostgREST's error object and service wrapper causes. */
async function withDataApiErrorStatus(response: Response, method: string): Promise<Response> {
  if (response.status < 400) return response;
  const error: unknown = await response.clone().json().catch(() => null);
  if (!error || typeof error !== 'object' || Array.isArray(error)) return response;
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  return new Response(JSON.stringify({
    ...error,
    status: response.status,
    // The installed PostgREST SDK already retries these idempotent responses.
    dataApiRetryHandled: ['GET', 'HEAD', 'OPTIONS'].includes(method)
      && [503, 520].includes(response.status),
  }), { status: response.status, statusText: response.statusText, headers });
}

type PendingRead = { response: Promise<Response>; readers: number };

function takeResponse(read: PendingRead) {
  read.readers += 1;
  return read.response.then(response => {
    // The entry is already retired. Only the last consumer may take the original.
    read.readers -= 1;
    return read.readers === 0 ? response : response.clone();
  });
}

/** Keep Auth/Storage/Realtime on Supabase; Data API requests pass through server limits. */
export function createDataGatewayFetch(supabaseUrl: string, local?: LocalDataApiOptions): typeof fetch {
  // Explicit local preview support for databases that do not have the gateway
  // migrations yet. The caller's JWT and database RLS still apply to requests.
  const direct = local?.development && local.directDataApi === 'true'
    && ['localhost', '127.0.0.1', '[::1]'].includes(local.hostname);
  const origin = new URL(supabaseUrl).origin;
  // Share only unfinished table reads. Never retain a response across requests or writes.
  const pending = new Map<string, PendingRead>();
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== origin || !url.pathname.startsWith('/rest/v1/')) return fetch(input, init);
    const proxyPath = `/api/data?path=${encodeURIComponent(url.pathname + url.search)}`;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const read = method === 'GET' || method === 'HEAD';
    if (!read) pending.clear();
    const shareable = read && !(input instanceof Request) && !init?.signal && !init?.body
      && !url.pathname.startsWith('/rest/v1/rpc/')
      && Object.keys(init ?? {}).every(key => ['method', 'headers', 'signal', 'body'].includes(key));
    if (shareable) {
      // Includes authorization, schema, range and count preferences. Never log this key.
      const key = JSON.stringify([method, url.href, Array.from(new Headers(init?.headers).entries())]);
      const existing = pending.get(key);
      if (existing) return takeResponse(existing);
      const request = fetch(direct ? input : proxyPath, init)
        .then(response => withDataApiErrorStatus(response, method))
        .finally(() => {
          if (pending.get(key)?.response === request) pending.delete(key);
        });
      const readEntry = { response: request, readers: 0 };
      pending.set(key, readEntry);
      return takeResponse(readEntry);
    }
    let response: Response;
    if (direct) {
      response = await fetch(input, init);
    } else if (input instanceof Request) {
      const request = new Request(input, init);
      response = await fetch(new Request(new URL(proxyPath, window.location.origin), request));
    } else {
      response = await fetch(proxyPath, init);
    }
    if (!read) pending.clear();
    return withDataApiErrorStatus(response, method);
  };
}
