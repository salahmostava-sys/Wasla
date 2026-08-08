import type { ReactNode } from 'react';
import { AlertCircle, Inbox, Loader2 } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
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

const statusIcons: Record<TableStatus, ReactNode> = {
  empty: <Inbox aria-hidden="true" className="size-5" />,
  error: <AlertCircle aria-hidden="true" className="size-5" />,
  loading: <Loader2 aria-hidden="true" className="size-5 animate-spin" />,
};

export function TableStatusPanel({
  status,
  title,
  description,
  actionLabel,
  onAction,
  icon = statusIcons[status],
  className,
}: Readonly<TableStatusPanelProps>) {
  const isError = status === 'error';
  return (
    <div
      className={cn('flex min-h-48 w-full flex-col items-center justify-center gap-2 px-5 py-10 text-center', className)}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
    >
      <span className={cn(
        'grid size-10 place-items-center rounded-xl bg-muted text-muted-foreground',
        isError && 'bg-destructive/10 text-destructive',
      )}>
        {icon}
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
