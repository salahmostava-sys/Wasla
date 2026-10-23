/**
 * callServerFunction — استدعاء نقاط الـ API الداخلية (/api/*)
 *
 * يُستبدل هذا `supabase.functions.invoke()` الذي يستدعي Supabase Edge Functions
 * السحابية (غير موجودة). بدلاً من ذلك، يُرسل الطلب لخادم Express المحلي
 * عبر Vite proxy على `/api/*`.
 *
 * المسار يقابل `api/<name>.js` حرفيًا — هكذا تشتق Vercel مساراتها. أي تغيير هنا
 * يجب أن يوافق `server/index.js` و`vite.config.ts`، ويحرس ذلك
 * `api/functionShims.test.js`.
 *
 * @param functionName  اسم الدالة مثل 'salary-engine'
 * @param body          payload الطلب
 * @returns             البيانات أو رمي ServiceError عند الفشل
 */
import { supabase } from '@services/supabase/client';
import { logError } from '@shared/lib/logger';

/** A non-2xx answer from `/api/*`, keeping the HTTP status so callers can branch on it (e.g. 409). */
export class ServerFunctionError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ServerFunctionError';
    this.status = status;
  }
}

async function postServerFunction(functionName: string, token: string, body: Record<string, unknown>) {
  return fetch(`/api/${functionName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
}

export async function callServerFunction<T = unknown>(
  functionName: string,
  body: Record<string, unknown>
): Promise<T> {
  // جلب الـ token من الجلسة الحالية
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    throw new Error('Not authenticated: no access token available');
  }

  let response = await postServerFunction(functionName, token, body);

  // A 401 here usually means the access token expired between reading it and the
  // server checking it (e.g. right after the tab wakes up). Refresh once and retry
  // before reporting a failure.
  if (response.status === 401) {
    const { data: refreshed } = await supabase.auth.refreshSession();
    const freshToken = refreshed.session?.access_token;
    if (freshToken && freshToken !== token) {
      response = await postServerFunction(functionName, freshToken, body);
    }
  }

  if (!response.ok) {
    let errorMessage = `Server function '${functionName}' failed with status ${response.status}`;
    try {
      const errBody = await response.json();
      if (errBody?.error) errorMessage = errBody.error;
    } catch {
      // لو الـ response مش JSON، نستخدم الرسالة الافتراضية
    }
    logError(`[callServerFunction] ${errorMessage}`, { functionName, status: response.status });
    throw new ServerFunctionError(errorMessage, response.status);
  }

  return response.json() as Promise<T>;
}
