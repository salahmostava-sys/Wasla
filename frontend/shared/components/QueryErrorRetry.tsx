import { AlertCircle, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@shared/components/ui/alert';
import { Button } from '@shared/components/ui/button';
import { cn } from '@shared/lib/utils';
import { getErrorMessage } from '@shared/lib/query';

export type QueryErrorRetryProps = {
  error: unknown;
  onRetry: () => void;
  isFetching?: boolean;
  title?: string;
  /** نص مساعد ثابت يظهر تحت رسالة الخطأ (مثلاً تلميحات اتصال أو صلاحيات). */
  hint?: string;
  className?: string;
};

/** Inline error state for failed `useQuery` results with a manual refetch button. */
export function QueryErrorRetry({
  error,
  onRetry,
  isFetching,
  title,
  hint,
  className,
}: Readonly<QueryErrorRetryProps>) {
  const { t } = useTranslation();
  return (
    <Alert variant="destructive" className={cn('max-w-2xl', className)}>
      <AlertCircle className="h-4 w-4" />
      <AlertTitle>{title ?? t('dataLoadError')}</AlertTitle>
      <AlertDescription>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2 min-w-0 flex-1">
            <p className="text-sm leading-relaxed">{getErrorMessage(error)}</p>
            {hint ? (
              <p className="text-xs text-muted-foreground leading-relaxed border-t border-destructive/20 pt-2">{hint}</p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0 gap-2 border-destructive/40"
            onClick={() => onRetry()}
            disabled={isFetching}
          >
            <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} aria-hidden />
            {t('retry')}
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
