const AUTH_FAILURE_EVENT = 'app:auth-failure';

type AuthFailureDetail = {
  source: 'query' | 'mutation' | 'auth_state';
  reason: string;
};

export const emitAuthFailure = (detail: AuthFailureDetail) => {
  globalThis.dispatchEvent(new CustomEvent<AuthFailureDetail>(AUTH_FAILURE_EVENT, { detail }));
};

export const onAuthFailure = (handler: (detail: AuthFailureDetail) => void) => {
  const listener: EventListener = (event) => {
    const custom = event as CustomEvent<AuthFailureDetail>;
    if (!custom.detail) return;
    handler(custom.detail);
  };
  globalThis.addEventListener(AUTH_FAILURE_EVENT, listener);
  return () => globalThis.removeEventListener(AUTH_FAILURE_EVENT, listener);
};

/**
 * True only for an answer that says the session itself is no longer valid.
 *
 * - 403 is a permission answer (RLS, role checks), not a dead session: the user
 *   is still signed in, so it must never sign them out.
 * - A 401 from our own `/api/*` functions (ServerFunctionError) only says that
 *   one backend call failed; the Supabase session may still be fine. AuthContext
 *   double-checks the session for every failure anyway, but those errors are not
 *   even reported here.
 */
export const isStrictUnauthenticatedError = (error: unknown): boolean => {
  const e = error as {
    name?: string;
    status?: number;
    cause?: {
      name?: string;
      status?: number;
    };
  } | null;

  if (e?.name === 'ServerFunctionError' || e?.cause?.name === 'ServerFunctionError') return false;
  const status = e?.status ?? e?.cause?.status;
  return status === 401;
};
