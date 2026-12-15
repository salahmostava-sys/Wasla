import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@shared/lib/utils';

// Keep scrolling reachable by keyboard in browsers without automatic focus.
export function scrollRegionProps(label: string) {
  return { role: 'region', 'aria-label': label, tabIndex: 0 } as const;
}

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
      {...scrollRegionProps(ariaLabel)}
      className={cn('table-scroll-region', className)}
    >
      {children}
    </div>
  );
}
