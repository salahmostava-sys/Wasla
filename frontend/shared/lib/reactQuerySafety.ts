const MAX_ERROR_CAUSE_DEPTH = 2;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : null;
}

/** Reads only the project's known error shapes and at most two wrapper causes. */
export function getHttpStatus(error: unknown): number | undefined {
  let current: unknown = error;
  for (let depth = 0; depth <= MAX_ERROR_CAUSE_DEPTH; depth += 1) {
    const record = asRecord(current);
    if (!record) return undefined;
    if (typeof record.status === 'number') return record.status;
    const response = asRecord(record.response);
    if (response && typeof response.status === 'number') return response.status;
    current = record.cause;
  }
  return undefined;
}

function isAbortError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth <= MAX_ERROR_CAUSE_DEPTH; depth += 1) {
    const record = asRecord(current);
    if (!record) return false;
    if (record.name === 'AbortError') return true;
    current = record.cause;
  }
  return false;
}

function dataApiAlreadyRetried(error: unknown): boolean {
  let current = error;
  for (let depth = 0; depth <= MAX_ERROR_CAUSE_DEPTH; depth += 1) {
    const record = asRecord(current);
    if (!record) return false;
    if (record.dataApiRetryHandled === true) return true;
    current = record.cause;
  }
  return false;
}

export const safeRetry = (failureCount: number, error: unknown): boolean => {
  if (!error) return false;
  if (isAbortError(error)) return false;
  if (dataApiAlreadyRetried(error)) return false;
  const status = getHttpStatus(error);
  if (typeof status === 'number' && status >= 400 && status < 500) return false;
  return failureCount < 1;
};

export async function withQueryTimeout<T>(promise: Promise<T>, timeoutMs = 10_000): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error('انتهت مهلة تحميل البيانات. حاول مرة أخرى.'));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}
