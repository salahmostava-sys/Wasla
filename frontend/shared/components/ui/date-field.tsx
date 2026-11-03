import {
  Button as AriaButton,
  Calendar as AriaCalendar,
  CalendarCell as AriaCalendarCell,
  CalendarGrid as AriaCalendarGrid,
  CalendarGridBody as AriaCalendarGridBody,
  CalendarGridHeader as AriaCalendarGridHeader,
  CalendarHeaderCell as AriaCalendarHeaderCell,
  DateInput as AriaDateInput,
  DatePicker as AriaDatePicker,
  DateSegment as AriaDateSegment,
  Dialog as AriaDialog,
  Group as AriaGroup,
  Heading as AriaHeading,
  Label as AriaLabel,
  Popover as AriaPopover,
  Text as AriaText,
} from 'react-aria-components';
import { parseDate, type CalendarDate, type DateValue } from '@internationalized/date';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@shared/lib/utils';

/**
 * The app's single date field, wrapping React Aria Components' DatePicker.
 *
 * WHY A WRAPPER
 * -------------
 * A bare `<DatePicker>` is unstyled and needs a field box, segments, a calendar
 * trigger and a whole calendar popover at every call site. There are ~39 native date
 * inputs left to migrate; that markup is not something to paste 39 times.
 *
 * WHY THE VALUE IS A STRING
 * -------------------------
 * Every caller in this codebase already holds dates as `yyyy-MM-dd` strings — filter
 * objects feeding queries, form state, service payloads, and 46 files using date-fns.
 * React Aria speaks `DateValue` objects instead. Converting at THIS boundary keeps the
 * change to the component: no query, schema or service signature moves. Callers keep
 * passing and receiving strings, and an empty string means "no date".
 *
 * WHY THE PARSE IS GUARDED
 * ------------------------
 * `parseDate` THROWS on anything that is not exactly `yyyy-MM-dd` — including the
 * empty string. Existing rows and half-typed form state contain both, and an
 * uncaught throw here would blank the whole screen instead of one field. Unparsable
 * input is treated as "no date selected".
 *
 * The calendar popover needs no special portal handling inside a dialog: it is a React
 * Aria overlay, so the enclosing modal stack already treats it as part of itself.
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

const NAV_BUTTON =
  'inline-flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-primary/40 pointer-coarse:size-11';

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
}: DateFieldProps) => (
  <AriaDatePicker
    data-testid={testId}
    value={toCalendarDate(value)}
    onChange={(next: DateValue | null) => onChange(next ? next.toString() : '')}
    minValue={toCalendarDate(minValue) ?? undefined}
    maxValue={toCalendarDate(maxValue) ?? undefined}
    isRequired={isRequired}
    isDisabled={isDisabled}
    isInvalid={isInvalid}
    granularity="day"
    // Without this a single-digit day renders as `8` while every other date in
    // the app is zero-padded, and the segment width jumps as you type.
    shouldForceLeadingZeros
    aria-label={label ? undefined : 'Date'}
    className={cn('flex w-full flex-col gap-1.5', className)}
  >
    {label && <AriaLabel className="text-sm font-medium text-foreground">{label}</AriaLabel>}
    <AriaGroup
      data-ds-control="date"
      className={cn(
        // Mirrors ui/input.tsx so a date field is indistinguishable from a text one.
        'flex h-[38px] min-h-0 w-full items-center gap-2 rounded-lg border border-field bg-field-bg px-3 shadow-none',
        'transition-[background-color,border-color,box-shadow] duration-200',
        'focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20',
        'invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11',
      )}
    >
      {/* `font-mono tabular-nums` is DESIGN.md §3: all numeric data uses fixed-width
          digits so columns scan vertically. */}
      <AriaDateInput className="flex min-w-0 flex-1 items-center font-mono text-sm tabular-nums">
        {(segment) => (
          <AriaDateSegment
            segment={segment}
            // ui-audit-ignore-next-line focus-outline-removed -- the focused segment is filled with focus:bg-primary / text-primary-foreground (strong contrast); the rule only recognises ring/outline/border/shadow
            className="rounded-sm px-0.5 text-foreground caret-transparent outline-none placeholder-shown:text-muted-foreground focus:bg-primary focus:text-primary-foreground data-[type=literal]:px-0 data-[placeholder]:text-muted-foreground"
          />
        )}
      </AriaDateInput>
      <AriaButton
        data-ds-control="date-trigger"
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/40 disabled:pointer-events-none"
      >
        <CalendarDays aria-hidden className="size-4" />
      </AriaButton>
    </AriaGroup>
    {errorMessage && (
      <AriaText slot="errorMessage" className="text-xs text-destructive">
        {errorMessage}
      </AriaText>
    )}
    <AriaPopover
      offset={4}
      // ui-audit-ignore-next-line focus-outline-removed -- popover wrapper only positions the calendar; focus moves into the calendar grid
      className="z-[70] outline-none"
    >
      <AriaDialog
        // ui-audit-ignore-next-line focus-outline-removed -- the dialog is a focus-scope container; focus lands on the calendar cells, which draw their own state
        className="rounded-md border bg-popover p-3 text-popover-foreground shadow-float outline-none">
        <AriaCalendar className="w-64">
          <header className="mb-2 flex items-center justify-between gap-1">
            <AriaButton slot="previous" className={NAV_BUTTON}>
              <ChevronLeft aria-hidden className="size-4 rtl:rotate-180" />
            </AriaButton>
            <AriaHeading className="text-sm font-semibold" />
            <AriaButton slot="next" className={NAV_BUTTON}>
              <ChevronRight aria-hidden className="size-4 rtl:rotate-180" />
            </AriaButton>
          </header>
          <AriaCalendarGrid className="w-full border-separate border-spacing-0.5">
            <AriaCalendarGridHeader>
              {(day) => (
                <AriaCalendarHeaderCell className="pb-1 text-center text-xs font-medium text-muted-foreground">
                  {day}
                </AriaCalendarHeaderCell>
              )}
            </AriaCalendarGridHeader>
            <AriaCalendarGridBody>
              {(date) => (
                <AriaCalendarCell
                  date={date}
                  className="flex size-8 cursor-pointer items-center justify-center rounded-md font-mono text-sm tabular-nums outline-none transition-colors hover:bg-accent selected:bg-primary selected:text-primary-foreground outside-month:hidden disabled:cursor-not-allowed disabled:opacity-40 unavailable:line-through focus-visible:ring-2 focus-visible:ring-primary/40 pointer-coarse:size-11"
                />
              )}
            </AriaCalendarGridBody>
          </AriaCalendarGrid>
        </AriaCalendar>
      </AriaDialog>
    </AriaPopover>
  </AriaDatePicker>
);
