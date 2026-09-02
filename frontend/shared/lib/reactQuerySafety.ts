type ErrorLike = { status?: number } | null | undefined;

export const safeRetry = (failureCount: number, error: Error & ErrorLike): boolean => {
  if (!error) return false;
  if (typeof error.status === 'number' && error.status >= 400 && error.status < 500) return false;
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
