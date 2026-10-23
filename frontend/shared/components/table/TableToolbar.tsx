import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@shared/lib/utils';

export interface TableToolbarProps extends Omit<ComponentPropsWithoutRef<'section'>, 'aria-label'> {
  ariaLabel: string;
}

export function TableToolbar({ ariaLabel, className, ...props }: Readonly<TableToolbarProps>) {
  return (
    <section
      aria-label={ariaLabel}
      className={cn(
        'flex flex-col gap-2 p-1 sm:flex-row sm:flex-wrap sm:items-center',
        className,
      )}
      {...props}
    />
  );
}

export function TableToolbarPrimary({ className, ...props }: Readonly<ComponentPropsWithoutRef<'div'>>) {
  return <div className={cn('min-w-0 flex-1 max-sm:basis-full', className)} {...props} />;
}

export function TableToolbarGroup({ className, ...props }: Readonly<ComponentPropsWithoutRef<'div'>>) {
  return <div className={cn('flex min-w-0 flex-wrap items-center gap-2', className)} {...props} />;
}

export function TableToolbarSummary({ className, ...props }: Readonly<ComponentPropsWithoutRef<'output'>>) {
  return (
    <output
      aria-live="polite"
      className={cn('whitespace-nowrap text-xs font-medium tabular-nums text-foreground sm:ms-auto', className)}
      {...props}
    />
  );
}
