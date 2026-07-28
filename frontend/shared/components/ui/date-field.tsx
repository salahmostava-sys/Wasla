import { useEffect, useRef, useState } from 'react';
import { DatePicker } from '@heroui/react';
import { parseDate, type CalendarDate, type DateValue } from '@internationalized/date';
import { cn } from '@shared/lib/utils';

/**
 * The app's single date field, wrapping HeroUI's DatePicker.
 *
 * WHY A WRAPPER
 * -------------
 * A bare `<DatePicker>` needs ~35 lines of configuration at every call site to look
 * like the rest of Wasla — the `classNames` block reproducing `ui/input.tsx`, the
 * tabular-numeral rules DESIGN.md §3 requires for numeric data, and the popover
 * portal fix below. There are ~39 native date inputs left to migrate; that
 * configuration is not something to paste 39 times.
 *
 * WHY THE VALUE IS A STRING
 * -------------------------
 * Every caller in this codebase already holds dates as `yyyy-MM-dd` strings — filter
 * objects feeding queries, form state, service payloads, and 46 files using date-fns.
 * HeroUI speaks `DateValue` objects instead. Converting at THIS boundary keeps the
 * change to the component: no query, schema or service signature moves. Callers keep
 * passing and receiving strings, and an empty string means "no date".
 *
 * WHY THE PARSE IS GUARDED
 * ------------------------
 * `parseDate` THROWS on anything that is not exactly `yyyy-MM-dd` — including the
 * empty string. Existing rows and half-typed form state contain both, and an
 * uncaught throw here would blank the whole screen instead of one field. Unparsable
 * input is treated as "no date selected".
 */

const toCalendarDate = (value: string | undefined): CalendarDate | null => {
  if (!value) return null;
  try {
    return parseDate(value);
  } catch {
    // Not an ISO date-only string. Render as empty rather than crashing the tree.
    return null;
  }
};

export interface DateFieldProps {
  /** `yyyy-MM-dd`, or `''` for no date. */
  value: string;
  /** Receives `yyyy-MM-dd`, or `''` when cleared. */
  onChange: (value: string) => void;
  label?: string;
  /** Earliest / latest selectable date, as `yyyy-MM-dd`. */
  minValue?: string;
  maxValue?: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  isInvalid?: boolean;
  errorMessage?: string;
  /** Applied to the field wrapper — pass the layout classes the old input carried. */
  className?: string;
  'data-testid'?: string;
}

export const DateField = ({
  value,
  onChange,
  label,
  minValue,
  maxValue,
  isRequired,
  isDisabled,
  isInvalid,
  errorMessage,
  className,
  'data-testid': testId,
}: DateFieldProps) => {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | undefined>();

  /**
   * Radix Dialog traps focus and marks everything outside itself `aria-hidden`. A
   * calendar portalled to `document.body` therefore lands OUTSIDE the dialog: hidden
   * from assistive tech and unreachable by keyboard. Portalling into the dialog
   * element fixes both. Detected here instead of being threaded through as a prop by
   * every dialog that holds a date, and `DatePicker` is not a forwardRef component,
   * so this needs a host element to search up from.
   */
  useEffect(() => {
    const dialog = anchorRef.current?.closest('[role="dialog"]');
    setPortalContainer(dialog instanceof HTMLElement ? dialog : undefined);
  }, []);

  return (
    <div ref={anchorRef} className={cn(className)} data-testid={testId}>
      <DatePicker
        label={label}
        value={toCalendarDate(value)}
        onChange={(next: DateValue | null) => onChange(next ? next.toString() : '')}
        minValue={toCalendarDate(minValue) ?? undefined}
        maxValue={toCalendarDate(maxValue) ?? undefined}
        isRequired={isRequired}
        isDisabled={isDisabled}
        isInvalid={isInvalid}
        errorMessage={errorMessage}
        granularity="day"
        labelPlacement="outside"
        // Without this a single-digit day renders as `8` while every other date in
        // the app is zero-padded, and the segment width jumps as you type.
        shouldForceLeadingZeros
        variant="bordered"
        radius="sm"
        size="sm"
        popoverProps={{
          portalContainer,
          // Radix already handles scroll locking for dialogs; letting HeroUI lock it
          // too leaves the page stuck scrolled after the calendar closes.
          shouldBlockScroll: false,
        }}
        // Mirrors ui/input.tsx so a date field is indistinguishable from a text one.
        // `font-mono tabular-nums` is DESIGN.md §3: all numeric data uses fixed-width
        // digits so columns scan vertically.
        classNames={{
          base: 'w-full',
          label: 'text-sm font-medium text-foreground',
          inputWrapper:
            'h-[38px] min-h-[38px] border border-[var(--ds-field-border)] bg-[var(--ds-field-bg)] shadow-none ring-offset-background hover:border-[var(--ds-field-border)] focus-within:border-ring focus-within:hover:border-ring focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2',
          input: 'font-mono tabular-nums',
          segment: 'font-mono tabular-nums text-sm',
        }}
      />
    </div>
  );
};
