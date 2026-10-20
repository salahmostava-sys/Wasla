import type { ReactNode } from 'react';
import { AlertCircle, Inbox } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Skeleton } from '@shared/components/ui/skeleton';
import { cn } from '@shared/lib/utils';

type TableStatus = 'empty' | 'error' | 'loading';

interface TableStatusPanelProps {
  status: TableStatus;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: ReactNode;
  className?: string;
}

const statusIcons: Record<Exclude<TableStatus, 'loading'>, ReactNode> = {
  empty: <Inbox aria-hidden="true" className="size-5" />,
  error: <AlertCircle aria-hidden="true" className="size-5" />,
};

const LOADING_ROW_KEYS = ['status-sk-1', 'status-sk-2', 'status-sk-3', 'status-sk-4', 'status-sk-5'] as const;

/**
 * Loading is drawn as row-shaped shimmer, not a spinner (DESIGN.md §4). The title
 * stays in the DOM as the live-region announcement but is visually hidden, so the
 * panel occupies the same block a loaded table body would.
 */
function TableLoadingPanel({ title, className }: Readonly<{ title: string; className?: string }>) {
  return (
    <div
      className={cn('w-full space-y-2 px-4 py-4', className)}
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-status="loading"
    >
      <span className="sr-only">{title}</span>
      {LOADING_ROW_KEYS.map((key) => (
        <Skeleton key={key} aria-hidden="true" className="h-8 w-full" />
      ))}
    </div>
  );
}

export function TableStatusPanel({
  status,
  title,
  description,
  actionLabel,
  onAction,
  icon,
  className,
}: Readonly<TableStatusPanelProps>) {
  if (status === 'loading' && icon === undefined) {
    return <TableLoadingPanel title={title} className={className} />;
  }

  const isError = status === 'error';
  const resolvedIcon = icon ?? (status === 'loading' ? null : statusIcons[status]);
  return (
    <div
      className={cn('flex min-h-48 w-full flex-col items-center justify-center gap-2 px-5 py-10 text-center', className)}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      data-status={status}
    >
      <span className={cn(
        'grid size-10 place-items-center rounded-lg bg-muted text-muted-foreground',
        isError && 'bg-destructive/10 text-destructive',
      )}>
        {resolvedIcon}
      </span>
      <p className="text-sm font-medium text-foreground">{title}</p>
      {description && <p className="max-w-md text-xs leading-5 text-muted-foreground">{description}</p>}
      {actionLabel && onAction && (
        <Button type="button" variant="outline" size="sm" className="mt-1" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
