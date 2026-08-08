import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@shared/lib/utils';

export interface TableScrollRegionProps extends ComponentPropsWithoutRef<'div'> {
  ariaLabel: string;
}

/** A named, keyboard-focusable scrolling boundary around a native table. */
export function TableScrollRegion({
  ariaLabel,
  className,
  children,
  ...props
}: Readonly<TableScrollRegionProps>) {
  return (
    <div
      {...props}
      role="region"
      aria-label={ariaLabel}
      tabIndex={0}
      className={cn('table-scroll-region', className)}
    >
      {children}
    </div>
  );
}
