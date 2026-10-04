import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDataGatewayFetch } from './dataGatewayFetch';

describe('data gateway transport', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([
    { development: true, hostname: 'localhost', direct: true },
    { development: true, hostname: '127.0.0.1', direct: true },
    { development: true, hostname: '[::1]', direct: true },
    { development: false, hostname: 'localhost', direct: false },
    { development: true, hostname: 'app.example.com', direct: false },
  ])('limits direct development transport to loopback ($development, $hostname)', async ({ development, hostname, direct }) => {
    const network = vi.fn().mockResolvedValue(new Response('[]'));
    vi.stubGlobal('fetch', network);
    const url = 'https://project.supabase.co/rest/v1/employees';
    const init = { headers: { Authorization: 'Bearer user-token' } };
    await createDataGatewayFetch('https://project.supabase.co', {
      development, hostname, directDataApi: 'true',
    })(url, init);
    expect(network).toHaveBeenCalledWith(
      direct ? url : '/api/data?path=%2Frest%2Fv1%2Femployees', init,
    );
  });
  it('keeps the gateway enabled when local direct mode is not explicitly selected', async () => {
    const network = vi.fn().mockResolvedValue(new Response('[]'));
    vi.stubGlobal('fetch', network);
    await createDataGatewayFetch('https://project.supabase.co', {
      development: true, hostname: 'localhost', directDataApi: 'false',
    })('https://project.supabase.co/rest/v1/employees');
    expect(network).toHaveBeenCalledWith('/api/data?path=%2Frest%2Fv1%2Femployees', undefined);
  });
  it('routes filtered writes through the gateway and preserves headers, body and cancellation', async () => {
    const network = vi.fn().mockResolvedValue(new Response('[]'));
    vi.stubGlobal('fetch', network);
    const transport = createDataGatewayFetch('https://project.supabase.co');
    const signal = new AbortController().signal;
    const init = { method: 'PATCH', headers: { Authorization: 'Bearer token', Prefer: 'return=representation' },
      body: '{"name":"Updated"}', signal };
    await transport('https://project.supabase.co/rest/v1/employees?id=eq.employee-1&select=id', init);
    const [path, forwarded] = network.mock.calls[0];
    expect(path).toBe('/api/data?path=%2Frest%2Fv1%2Femployees%3Fid%3Deq.employee-1%26select%3Did');
    expect(forwarded).toEqual(init);
    expect(forwarded.signal).toBe(signal);
  });
  it.each(['/auth/v1/token', '/storage/v1/object/logos/logo.png', '/functions/v1/tool'])(
    'retains the original transport for %s', async (path) => {
      const network = vi.fn().mockResolvedValue(new Response('{}'));
      vi.stubGlobal('fetch', network);
      const url = `https://project.supabase.co${path}`;
      await createDataGatewayFetch('https://project.supabase.co')(url);
      expect(network).toHaveBeenCalledWith(url, undefined);
    },
  );
  it('retains Request object headers and methods when routing a data request', async () => {
    const network = vi.fn().mockResolvedValue(new Response('[]'));
    vi.stubGlobal('fetch', network);
    await createDataGatewayFetch('https://project.supabase.co')(new Request(
      'https://project.supabase.co/rest/v1/employees', { headers: { Authorization: 'Bearer user' }, method: 'HEAD' },
    ));
    const forwarded = network.mock.calls[0][0] as Request;
    expect(new URL(forwarded.url).pathname).toBe('/api/data');
    expect(forwarded.method).toBe('HEAD');
    expect(forwarded.headers.get('Authorization')).toBe('Bearer user');
  });

  it.each([
    ['GET', 503, true], ['POST', 503, false], ['GET', 403, false], ['GET', 500, false],
  ])('preserves status and identifies SDK retry ownership for %s %s', async (method, status, handled) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Fixture' }), {
      status: Number(status), headers: { 'content-type': 'application/json', 'content-length': '999' },
    })));
    const response = await createDataGatewayFetch('https://project.supabase.co')(
      'https://project.supabase.co/rest/v1/employees', { method: String(method) },
    );
    expect(response.status).toBe(status);
    expect(response.headers.has('content-length')).toBe(false);
    expect(await response.json()).toMatchObject({ message: 'Fixture', status, dataApiRetryHandled: handled });
  });

  it('retains non-JSON gateway errors without consuming their body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Unavailable', { status: 503 })));
    const response = await createDataGatewayFetch('https://project.supabase.co')('https://project.supabase.co/rest/v1/employees');
    expect(await response.text()).toBe('Unavailable');
  });
});
