import { toast } from '@shared/components/ui/sonner';
import { TOAST_ERROR_GENERIC } from '@shared/lib/toastMessages';
import { getErrorMessage } from '@services/serviceError';
import { safeRetry } from '@shared/lib/reactQuerySafety';
import { tl } from '@app/i18n/literals';
// Re-export so existing consumers don't break
export { getErrorMessage } from '@services/serviceError';

/**
 * Default React Query `retry` — do not retry on auth failures; cap other retries (Sonar / TanStack v5).
 * Use in `QueryClient` `defaultOptions.queries.retry`.
 */
export function defaultQueryRetry(failureCount: number, error: unknown): boolean {
  return safeRetry(failureCount, error);
}

export type ToastQueryErrorOptions = {
  /** Shown as Sonner action button (manual refetch). */
  onRetry?: () => void;
};

export function toastQueryError(
  err: unknown,
  _title = tl('تعذر تحميل البيانات'),
  options?: ToastQueryErrorOptions,
): void {
  const onRetry = options?.onRetry;
  const description = getErrorMessage(err);
  toast.error(TOAST_ERROR_GENERIC, {
    description,
    ...(onRetry && {
      action: {
        label: tl('إعادة المحاولة'),
        onClick: () => {
          onRetry();
        },
      },
    }),
  });
}

export function toastMutationError(err: unknown, _title = tl('تعذر تنفيذ العملية')): void {
  toast.error(TOAST_ERROR_GENERIC, { description: getErrorMessage(err) });
}

