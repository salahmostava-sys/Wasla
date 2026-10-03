import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDataGatewayFetch } from './dataGatewayFetch';

describe('data gateway transport', () => {
  afterEach(() => vi.unstubAllGlobals());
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
});
