import { DateField } from '@shared/components/ui/date-field';
import { cn } from '@shared/lib/utils';

/**
 * A from/to date filter, built from two independent DateFields.
 *
 * WHY NOT HeroUI's DateRangePicker
 * --------------------------------
 * It looks like the obvious component and it is the wrong one. Its value is a single
 * `{ start, end }` pair that only exists once BOTH ends are chosen, so a half-filled
 * range is simply no value at all.
 *
 * Every range filter in this app treats the two bounds as independent and optional:
 *
 *     if (dateFrom) result = result.filter(l => l.maintenance_date >= dateFrom);
 *     if (dateTo)   result = result.filter(l => l.maintenance_date <= dateTo);
 *
 * — MaintenanceLogsTab, SparePartsTab, GlobalTableFilters and EmployeeTableFilters all
 * do this, and "everything from March onwards" is a filter people actually use.
 * Swapping in a DateRangePicker would silently delete that: the user picks a start,
 * nothing is committed until they also pick an end. Two fields keep the semantics the
 * filters were written against, and reuse the wrapper that already exists.
 *
 * The one thing this adds over two loose inputs: each bound constrains the other's
 * CALENDAR, so days that would invert the range are not selectable there. Measured,
 * not assumed — and the limit matters: react-aria does not apply `minValue`/`maxValue`
 * to keyboard entry, so arrowing or typing past the bound still emits the value and
 * does not mark the field invalid. An inverted range is therefore discouraged, not
 * prevented; it simply matches no rows, which is what the old native inputs did too.
 * Clearing either side is always allowed and still means "open ended".
 */

export interface DateRangeValue {
  /** `yyyy-MM-dd`, or `''` for "no lower bound". */
  start: string;
  /** `yyyy-MM-dd`, or `''` for "no upper bound". */
  end: string;
}

export interface DateRangeFieldProps {
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  startLabel?: string;
  endLabel?: string;
  isDisabled?: boolean;
  /** Applied to the row wrapper — pass the layout classes the old inputs carried. */
  className?: string;
}

export const DateRangeField = ({
  value,
  onChange,
  startLabel,
  endLabel,
  isDisabled,
  className,
}: DateRangeFieldProps) => (
  <div className={cn('flex items-end gap-2', className)}>
    <DateField
      className="flex-1"
      label={startLabel}
      value={value.start}
      // `end` is passed straight through: changing one bound never clears the other,
      // which is what keeps a one-sided range expressible.
      onChange={(start) => onChange({ start, end: value.end })}
      maxValue={value.end || undefined}
      isDisabled={isDisabled}
    />
    <DateField
      className="flex-1"
      label={endLabel}
      value={value.end}
      onChange={(end) => onChange({ start: value.start, end })}
      minValue={value.start || undefined}
      isDisabled={isDisabled}
    />
  </div>
);
