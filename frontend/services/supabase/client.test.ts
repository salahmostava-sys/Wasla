import { describe, expect, it } from 'vitest';
import { withFreshAccessToken } from './client';

describe('withFreshAccessToken', () => {
  it('replaces the expired bearer token supabase-js already put in init.headers', async () => {
    const init: RequestInit = {
      method: 'POST',
      body: '{"a":1}',
      headers: { Authorization: 'Bearer expired-token', apikey: 'anon', Prefer: 'return=representation' },
    };
    const retry = await withFreshAccessToken('https://x.supabase.co/rest/v1/t', init, async () => 'fresh-token');
    const headers = new Headers(retry?.headers);
    expect(headers.get('Authorization')).toBe('Bearer fresh-token');
    expect(headers.get('apikey')).toBe('anon');
    expect(headers.get('Prefer')).toBe('return=representation');
    expect(retry?.method).toBe('POST');
    expect(retry?.body).toBe('{"a":1}');
  });

  it('gives up when there is still no session after the refresh', async () => {
    expect(await withFreshAccessToken('https://x.supabase.co/rest/v1/t', {}, async () => null)).toBeNull();
  });
});
