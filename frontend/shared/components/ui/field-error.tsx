import type React from 'react';
import { cn } from '@shared/lib/utils';

/**
 * Inline validation message, rendered directly under its field (DESIGN.md §4:
 * "Label strictly above the input, error text below").
 *
 * A toast is the wrong place for "this field is empty": it disappears after a few
 * seconds and does not say which field it means. Server/network failures still
 * belong in a toast; input validation belongs here.
 *
 * Pair with `fieldErrorProps(id, error)` on the control so screen readers announce
 * the message and the field is marked invalid.
 */
export function FieldError({ id, message, className }: Readonly<{
  /** The control's id; the message gets `${id}-error`. */
  id: string;
  message?: string | null;
  className?: string;
}>): React.ReactElement | null {
  if (!message) return null;
  return (
    <p id={`${id}-error`} role="alert" className={cn('mt-1 text-xs font-medium text-destructive', className)}>
      {message}
    </p>
  );
}

/** ARIA wiring for a control whose error is shown by `<FieldError id={id} />`. */
export function fieldErrorProps(id: string, message?: string | null) {
  return {
    'aria-invalid': Boolean(message) || undefined,
    'aria-describedby': message ? `${id}-error` : undefined,
  } as const;
}
