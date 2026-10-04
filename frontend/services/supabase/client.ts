import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';
import { logError } from '@shared/lib/logger';
import { createDataGatewayFetch } from './dataGatewayFetch';

/** Strips one leading/trailing quote from env values; avoids ReDoS from quantified alternation (Sonar). */
const cleanEnv = (value: string | undefined): string | undefined => {
  // value == null catches both null and undefined (defensive guard even if type is string | undefined)
  if (value == null || value.trim() === '') return undefined;
  return value.trim().replace(/^['"]/, '').replace(/['"]$/, '');
};

const SUPABASE_URL = cleanEnv(import.meta.env.VITE_SUPABASE_URL as string | undefined);
const SUPABASE_PUBLISHABLE_KEY = cleanEnv(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined);

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
  throw new Error('Missing Supabase environment variables. Please set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
}

// إنتاج أونلاين: يجب أن يشير إلى مشروع Supabase السحابي (https://….supabase.co) وليس خادماً محلياً
if (import.meta.env.PROD) {
  const u = SUPABASE_URL.toLowerCase();
  if (u.includes('localhost') || u.includes('127.0.0.1') || u.includes('0.0.0.0')) {
    logError(
      '[Config] VITE_SUPABASE_URL يبدو محلياً بينما البناء للإنتاج. عيّن في Vercel قيم مشروعك السحابي على Supabase.'
    );
  }
}

let refreshInFlight: Promise<void> | null = null;
const getRequestUrl = (input: RequestInfo | URL): string => {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
};

const shouldAttemptSilentRefresh = (res: Response, input: RequestInfo | URL): boolean => {
  if (res.status !== 401) return false;
  const url = getRequestUrl(input);
  // Avoid recursion / loops when refreshing auth tokens.
  if (url.includes('/auth/v1/token')) return false;
  return true;
};

let client: ReturnType<typeof createClient<Database>> | null = null;
const dataGatewayFetch = createDataGatewayFetch(SUPABASE_URL, {
  development: import.meta.env.DEV,
  hostname: window.location.hostname,
  directDataApi: import.meta.env.VITE_LOCAL_DIRECT_DATA_API,
});
const wrappedFetch: typeof fetch = async (input, init) => {
  const res = await dataGatewayFetch(input, init);
  if (!shouldAttemptSilentRefresh(res, input)) return res;

  // If the tab was idle, the access token may be expired. Try a single silent refresh, then retry once.
  try {
    refreshInFlight ??= (async () => {
      if (!client) return;
      const { error } = await client.auth.refreshSession();
      if (error) throw error;
    })().finally(() => {
      refreshInFlight = null;
    });
    await refreshInFlight;
  } catch (e) {
    logError('[Supabase] silent session refresh failed after 401', e);
    // Refresh failed; return the original 401 to callers (React Query will handle it without redirect).
    return res;
  }

  return dataGatewayFetch(input, init);
};

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  global: { fetch: wrappedFetch },
  auth: {
    storage: sessionStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
});

client = supabase;
