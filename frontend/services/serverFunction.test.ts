import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// callServerFunction talks to `/api/*` over fetch, not to Supabase tables, so the
// shared query-builder harness has nothing to drive here. The two collaborators it
// does have — the auth session and the logger — are mocked with the same
// vi.hoisted + vi.mock pattern the table-backed service tests use.
const { getSessionMock, refreshSessionMock, logErrorMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  refreshSessionMock: vi.fn(),
  logErrorMock: vi.fn(),
}));

vi.mock('@services/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: (...args: unknown[]) => getSessionMock(...args),
      refreshSession: (...args: unknown[]) => refreshSessionMock(...args),
    },
  },
}));

vi.mock('@shared/lib/logger', () => ({
  logError: logErrorMock,
}));

import { callServerFunction, ServerFunctionError } from './serverFunction';

type ResponseStub = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
};

/** Minimal stand-in for `Response`; only `ok`, `status` and `json()` are read. */
function responseStub(stub: ResponseStub): Response {
  return stub as unknown as Response;
}

function okJson(payload: unknown, status = 200): Response {
  return responseStub({ ok: true, status, json: () => Promise.resolve(payload) });
}

function failJson(status: number, payload: unknown): Response {
  return responseStub({ ok: false, status, json: () => Promise.resolve(payload) });
}

function failNonJson(status: number): Response {
  return responseStub({
    ok: false,
    status,
    json: () => Promise.reject(new SyntaxError('Unexpected token < in JSON at position 0')),
  });
}

function sessionWithToken(token: string | null | undefined) {
  return { data: { session: token === null ? null : { access_token: token } }, error: null };
}

const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();

describe('callServerFunction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSessionMock.mockResolvedValue(sessionWithToken('tok-123'));
    fetchMock.mockResolvedValue(okJson({}));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('authentication guard', () => {
    it('throws without issuing a request when there is no session', async () => {
      getSessionMock.mockResolvedValue(sessionWithToken(null));

      await expect(callServerFunction('salary-engine', { month: '2026-03' })).rejects.toThrow(
        'Not authenticated: no access token available',
      );
      expect(fetchMock).not.toHaveBeenCalled();
      // the auth failure is thrown raw — nothing reaches the logger
      expect(logErrorMock).not.toHaveBeenCalled();
    });

    it('treats an empty access token as unauthenticated', async () => {
      getSessionMock.mockResolvedValue(sessionWithToken(''));

      await expect(callServerFunction('salary-engine', {})).rejects.toThrow(
        'Not authenticated: no access token available',
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('proceeds when getSession reports an error but still hands back a token', async () => {
      // the service destructures only `data` — a non-null `error` is never inspected
      getSessionMock.mockResolvedValue({
        data: { session: { access_token: 'stale-but-present' } },
        error: new Error('failed to refresh session'),
      });
      fetchMock.mockResolvedValue(okJson({ ok: true }));

      await expect(callServerFunction('salary-engine', {})).resolves.toEqual({ ok: true });
      expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({
        Authorization: 'Bearer stale-but-present',
      });
    });

    it('re-reads the session on every call instead of caching the first token', async () => {
      getSessionMock
        .mockResolvedValueOnce(sessionWithToken('token-one'))
        .mockResolvedValueOnce(sessionWithToken('token-two'));

      await callServerFunction('salary-engine', {});
      await callServerFunction('salary-engine', {});

      const authHeaders = fetchMock.mock.calls.map(
        ([, init]) => (init?.headers as Record<string, string>).Authorization,
      );
      expect(authHeaders).toEqual(['Bearer token-one', 'Bearer token-two']);
    });
  });

  describe('request shape', () => {
    it('POSTs the serialized body to /api/<functionName> with the bearer token', async () => {
      await callServerFunction('salary-engine', { month: '2026-03', employeeIds: ['e1'] });

      expect(fetchMock).toHaveBeenCalledWith('/api/salary-engine', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-123',
        },
        body: '{"month":"2026-03","employeeIds":["e1"]}',
      });
    });

    it('drops undefined fields from the body because it serializes with JSON.stringify', async () => {
      await callServerFunction('salary-engine', { keep: 0, drop: undefined, nullKept: null });

      expect(fetchMock.mock.calls[0]?.[1]?.body).toBe('{"keep":0,"nullKept":null}');
    });

    it('interpolates the function name into the path verbatim', async () => {
      await callServerFunction('telegram-broadcast', {});

      expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/telegram-broadcast');
    });
  });

  describe('success path', () => {
    it('returns the parsed JSON payload untouched', async () => {
      const payload = { totals: { net: 4250.75 }, rows: [{ id: 'e1' }] };
      fetchMock.mockResolvedValue(okJson(payload));

      const result = await callServerFunction<typeof payload>('salary-engine', {});

      expect(result).toBe(payload);
      expect(logErrorMock).not.toHaveBeenCalled();
    });

    it('resolves falsy JSON payloads rather than treating them as failures', async () => {
      fetchMock.mockResolvedValue(okJson(null));

      await expect(callServerFunction('salary-engine', {})).resolves.toBeNull();
    });

    it('rejects unwrapped and unlogged when an ok response carries invalid JSON', async () => {
      fetchMock.mockResolvedValue(
        responseStub({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('bad json')) }),
      );

      await expect(callServerFunction('salary-engine', {})).rejects.toThrow('bad json');
      expect(logErrorMock).not.toHaveBeenCalled();
    });
  });

  describe('failure path', () => {
    it('surfaces the server-provided error message and logs it with the status', async () => {
      fetchMock.mockResolvedValue(failJson(409, { error: 'الراتب معتمد بالفعل' }));

      await expect(callServerFunction('salary-engine', { month: '2026-03' })).rejects.toThrow(
        'الراتب معتمد بالفعل',
      );
      expect(logErrorMock).toHaveBeenCalledWith('[callServerFunction] الراتب معتمد بالفعل', {
        functionName: 'salary-engine',
        status: 409,
      });
    });

    it('keeps the HTTP status on the thrown error so callers can branch on it', async () => {
      fetchMock.mockResolvedValue(failJson(409, { error: 'already linked' }));

      const failure = await callServerFunction('telegram', {}).catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(ServerFunctionError);
      expect(failure).toBeInstanceOf(Error);
      expect(failure).toMatchObject({ status: 409, message: 'already linked' });
    });

    it('falls back to a status message when the error body has no error field', async () => {
      fetchMock.mockResolvedValue(failJson(500, { message: 'boom', detail: 'stack' }));

      await expect(callServerFunction('salary-engine', {})).rejects.toThrow(
        "Server function 'salary-engine' failed with status 500",
      );
      expect(logErrorMock).toHaveBeenCalledWith(
        "[callServerFunction] Server function 'salary-engine' failed with status 500",
        { functionName: 'salary-engine', status: 500 },
      );
    });

    it('falls back to a status message when the error body is not JSON at all', async () => {
      fetchMock.mockResolvedValue(failNonJson(502));

      await expect(callServerFunction('telegram-broadcast', {})).rejects.toThrow(
        "Server function 'telegram-broadcast' failed with status 502",
      );
      // the JSON parse failure is swallowed, never surfaced to the caller
      expect(logErrorMock).toHaveBeenCalledWith(
        "[callServerFunction] Server function 'telegram-broadcast' failed with status 502",
        { functionName: 'telegram-broadcast', status: 502 },
      );
    });

    it('falls back to a status message when the error body is null', async () => {
      fetchMock.mockResolvedValue(failJson(404, null));

      await expect(callServerFunction('missing-fn', {})).rejects.toThrow(
        "Server function 'missing-fn' failed with status 404",
      );
    });

    it('falls back to a status message when the error field is an empty string', async () => {
      fetchMock.mockResolvedValue(failJson(400, { error: '' }));

      await expect(callServerFunction('salary-engine', {})).rejects.toThrow(
        "Server function 'salary-engine' failed with status 400",
      );
    });

    it('keys the failure branch off response.ok, not the status code', async () => {
      // a 200 marked not-ok still fails; the status only shapes the fallback text
      fetchMock.mockResolvedValue(failJson(200, {}));

      await expect(callServerFunction('salary-engine', {})).rejects.toThrow(
        "Server function 'salary-engine' failed with status 200",
      );
    });

    it('propagates a network-level fetch rejection without logging it', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

      await expect(callServerFunction('salary-engine', {})).rejects.toThrow('Failed to fetch');
      expect(logErrorMock).not.toHaveBeenCalled();
    });
  });

  describe('expired token retry', () => {
    it('refreshes the session and retries once after a 401', async () => {
      getSessionMock.mockResolvedValue({ data: { session: { access_token: 'old-token' } }, error: null });
      refreshSessionMock.mockResolvedValue({ data: { session: { access_token: 'new-token' } }, error: null });
      const fetchMock = vi.fn()
        .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: 'Not authenticated' }) })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ done: true }) });
      vi.stubGlobal('fetch', fetchMock);

      await expect(callServerFunction('telegram', { action: 'get_settings' })).resolves.toEqual({ done: true });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer new-token');
    });

    it('reports the 401 when the refresh gives no new token', async () => {
      getSessionMock.mockResolvedValue({ data: { session: { access_token: 'same' } }, error: null });
      refreshSessionMock.mockResolvedValue({ data: { session: null }, error: null });
      const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Not authenticated' }) });
      vi.stubGlobal('fetch', fetchMock);

      await expect(callServerFunction('telegram', {})).rejects.toMatchObject({ status: 401, name: 'ServerFunctionError' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});
