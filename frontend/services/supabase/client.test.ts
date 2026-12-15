import { describe, expect, it } from 'vitest';
import { shouldAttemptSilentRefresh, withFreshAccessToken } from './client';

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

describe('shouldAttemptSilentRefresh', () => {
  const unauthorized = new Response(null, { status: 401 });

  it('refreshes after a 401 on a data request', () => {
    expect(shouldAttemptSilentRefresh(unauthorized, 'https://x.supabase.co/rest/v1/t')).toBe(true);
  });

  it('never refreshes for other statuses', () => {
    expect(shouldAttemptSilentRefresh(new Response(null, { status: 200 }), 'https://x.supabase.co/rest/v1/t')).toBe(false);
    expect(shouldAttemptSilentRefresh(new Response(null, { status: 500 }), 'https://x.supabase.co/rest/v1/t')).toBe(false);
  });

  it('does not loop when the 401 comes from the token endpoint itself', () => {
    expect(shouldAttemptSilentRefresh(unauthorized, 'https://x.supabase.co/auth/v1/token?grant_type=refresh_token')).toBe(false);
  });
});
