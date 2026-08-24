import * as React from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@shared/lib/utils";

// ─── Civil Date Utilities (Avoid UTC Off-By-One Bugs) ───────────────────────

export interface CivilDate {
  year: number;
  month: number; // 1-12
  day: number;   // 1-31
}

export function parseCivilDate(str?: string): CivilDate | null {
  if (!str || typeof str !== "string") return null;
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(str.trim());
  if (!match) return null;
  return {
    year: parseInt(match[1], 10),
    month: parseInt(match[2], 10),
    day: parseInt(match[3], 10),
  };
}

export function formatCivilDate(date: CivilDate | null): string {
  if (!date) return "";
  const yyyy = date.year.toString().padStart(4, "0");
  const mm = date.month.toString().padStart(2, "0");
  const dd = date.day.toString().padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function isSameCivilDate(a: CivilDate | null, b: CivilDate | null): boolean {
  if (!a || !b) return false;
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

export function isCivilDateBefore(a: CivilDate, b: CivilDate): boolean {
  if (a.year !== b.year) return a.year < b.year;
  if (a.month !== b.month) return a.month < b.month;
  return a.day < b.day;
}

export function isCivilDateBetween(target: CivilDate, start: CivilDate, end: CivilDate): boolean {
  if (isSameCivilDate(target, start) || isSameCivilDate(target, end)) return false;
  return isCivilDateBefore(start, target) && isCivilDateBefore(target, end);
}

export function getTodayCivilDate(): CivilDate {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function getFirstDayOfWeekInMonth(year: number, month: number, firstDayOfWeek = 0): number {
  // 0 = Sunday, 1 = Monday
  const day = new Date(year, month - 1, 1).getDay();
  return (day - firstDayOfWeek + 7) % 7;
}

/**
 * Month and weekday names come from `Intl`, not from a hardcoded list.
 *
 * The component originally carried `["January", …]` and `["Sun", …]`, which put an
 * English calendar inside an Arabic RTL app. A translated copy of those arrays would
 * have been a second list to keep in step with every locale the app ever adds; asking
 * the platform costs nothing and is right for all of them.
 *
 * 2020-11-01 is a Sunday, which is what anchors the weekday walk — the calendar grid
 * below starts its week on Sunday, matching the Saudi working week.
 */
function useMonthNames(locale: string): string[] {
  return React.useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, { month: "long" });
    return Array.from({ length: 12 }, (_, index) => format.format(new Date(2020, index, 1)));
  }, [locale]);
}

function useWeekdayNames(locale: string): Array<{ short: string; long: string }> {
  return React.useMemo(() => {
    const shortFormat = new Intl.DateTimeFormat(locale, {
      weekday: locale.toLocaleLowerCase('en-US').startsWith('ar') ? "narrow" : "short",
    });
    const longFormat = new Intl.DateTimeFormat(locale, { weekday: "long" });
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(2020, 10, 1 + index);
      return { short: shortFormat.format(date), long: longFormat.format(date) };
    });
  }, [locale]);
}

const DEFAULT_LOCALE = "en";

// ─── Component: DayPickerRange (Calendar Grid with mode="range") ─────────────

export interface DateRange {
  start: string; // yyyy-mm-dd
  end: string;   // yyyy-mm-dd
}

export interface DayPickerRangeProps {
  value?: DateRange;
  onChange?: (range: DateRange) => void;
  className?: string;
  /** BCP 47 tag driving month and weekday names, e.g. "ar" or "en". */
  locale?: string;
}

export function DayPickerRange({ value = { start: "", end: "" }, onChange, className, locale = DEFAULT_LOCALE }: Readonly<DayPickerRangeProps>) {
  const today = React.useMemo(() => getTodayCivilDate(), []);
  const monthNames = useMonthNames(locale);
  const weekdayNames = useWeekdayNames(locale);
  const isRTL = locale.toLocaleLowerCase('en-US').startsWith('ar');

  const parsedStart = React.useMemo(() => parseCivilDate(value.start), [value.start]);
  const parsedEnd = React.useMemo(() => parseCivilDate(value.end), [value.end]);

  // Initial view month based on start date or today
  const [viewYear, setViewYear] = React.useState<number>(parsedStart?.year || today.year);
  const [viewMonth, setViewMonth] = React.useState<number>(parsedStart?.month || today.month);

  // Keyboard navigation focused date
  const [focusedDate, setFocusedDate] = React.useState<CivilDate>(parsedStart || today);

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewYear(viewYear - 1);
      setViewMonth(12);
    } else {
      setViewMonth(viewMonth - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewYear(viewYear + 1);
      setViewMonth(1);
    } else {
      setViewMonth(viewMonth + 1);
    }
  };

  const handleDayClick = (date: CivilDate) => {
    const clickedStr = formatCivilDate(date);

    if (!parsedStart || (parsedStart && parsedEnd)) {
      // First click: set range_start, clear end
      onChange?.({ start: clickedStr, end: "" });
    } else {
      // Second click: set range_end (or swap if earlier than start)
      if (isCivilDateBefore(date, parsedStart)) {
        onChange?.({ start: clickedStr, end: value.start });
      } else {
        onChange?.({ start: value.start, end: clickedStr });
      }
    }
  };

  // Keyboard grid model (arrows move by day & week, PageUp/PageDown by month)
  const handleKeyDown = (e: React.KeyboardEvent) => {
    let nextDate: CivilDate = { ...focusedDate };

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      nextDate = addDays(focusedDate, -1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      nextDate = addDays(focusedDate, 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      nextDate = addDays(focusedDate, -7);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      nextDate = addDays(focusedDate, 7);
    } else if (e.key === "PageUp") {
      e.preventDefault();
      prevMonth();
      return;
    } else if (e.key === "PageDown") {
      e.preventDefault();
      nextMonth();
      return;
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleDayClick(focusedDate);
      return;
    } else {
      return;
    }

    setFocusedDate(nextDate);
    setViewYear(nextDate.year);
    setViewMonth(nextDate.month);
  };

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const startDayOffset = getFirstDayOfWeekInMonth(viewYear, viewMonth);

  return (
    <div
      data-testid="date-range-calendar"
      dir={isRTL ? 'rtl' : 'ltr'}
      className={cn(
        "p-3 rounded-2xl border border-border bg-popover text-popover-foreground shadow-lg w-72 font-sans select-none focus:outline-none",
        className
      )}
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      {/* Calendar Header Navigation (button_previous / button_next) */}
      <div className="flex items-center justify-between mb-3 px-1">
        <button
          type="button"
          aria-label={isRTL ? 'الشهر السابق' : 'Previous month'}
          onClick={prevMonth}
          className="h-7 w-7 flex items-center justify-center rounded-lg border border-input bg-background hover:bg-accent text-foreground transition-colors focus:outline-none focus:ring-1 focus:ring-primary"
        >
          {isRTL ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <span className="text-xs font-bold text-foreground">
          {monthNames[viewMonth - 1]} {viewYear}
        </span>
        <button
          type="button"
          aria-label={isRTL ? 'الشهر القادم' : 'Next month'}
          onClick={nextMonth}
          className="h-7 w-7 flex items-center justify-center rounded-lg border border-input bg-background hover:bg-accent text-foreground transition-colors focus:outline-none focus:ring-1 focus:ring-primary"
        >
          {isRTL ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
      </div>

      {/* Weekday Labels Header */}
      <div data-testid="date-range-weekdays" className="grid grid-cols-7 text-center text-[11px] font-semibold text-muted-foreground mb-1">
        {weekdayNames.map((day) => (
          <div key={day.long} role="columnheader" aria-label={day.long} className="min-w-0 overflow-hidden py-1">
            {day.short}
          </div>
        ))}
      </div>

      {/* Month Grid (role="grid") */}
      <div role="grid" aria-label={`${monthNames[viewMonth - 1]} ${viewYear}`} className="grid grid-cols-7 gap-y-1 text-center text-xs">
        {/* Leading empty cells */}
        {Array.from({ length: startDayOffset }).map((_, i) => (
          <div key={`empty-${i}`} />
        ))}

        {/* Month Day Cells */}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const dayNum = i + 1;
          const currentCellDate: CivilDate = { year: viewYear, month: viewMonth, day: dayNum };

          const isStart = isSameCivilDate(currentCellDate, parsedStart);
          const isEnd = isSameCivilDate(currentCellDate, parsedEnd);
          const isMiddle = Boolean(parsedStart && parsedEnd && isCivilDateBetween(currentCellDate, parsedStart, parsedEnd));
          const isToday = isSameCivilDate(currentCellDate, today);
          const isFocused = isSameCivilDate(currentCellDate, focusedDate);

          return (
            <div
              key={dayNum}
              role="gridcell"
              aria-selected={isStart || isEnd || isMiddle}
              onClick={() => handleDayClick(currentCellDate)}
              className={cn(
                "relative flex h-8 w-full items-center justify-center cursor-pointer transition-colors text-xs font-medium",
                // Range Endpoints (range_start / range_end)
                isStart && "bg-primary text-primary-foreground font-bold rounded-l-lg shadow-sm z-10",
                isEnd && "bg-primary text-primary-foreground font-bold rounded-r-lg shadow-sm z-10",
                isStart && isEnd && "rounded-lg",
                // Range Middle (range_middle)
                isMiddle && "bg-primary/20 text-primary rounded-none font-medium",
                // Today Indicator (today modifier: outlined, not filled)
                isToday && !isStart && !isEnd && "border-2 border-primary text-primary font-bold rounded-lg",
                // Hover & Default
                !isStart && !isEnd && !isMiddle && "hover:bg-accent hover:text-accent-foreground rounded-lg",
                isFocused && !isStart && !isEnd && "ring-1 ring-primary"
              )}
            >
              {dayNum}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Helper: Add days to civil date
function addDays(date: CivilDate, days: number): CivilDate {
  const d = new Date(date.year, date.month - 1, date.day + days);
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
  };
}

// ─── Component: DateRangePickerPopover (Date Field + Popover) ─────────────────

export interface DateRangePickerPopoverProps {
  value?: DateRange;
  onChange?: (range: DateRange) => void;
  label?: string;
  placeholder?: string;
  className?: string;
  /** BCP 47 tag driving month and weekday names, e.g. "ar" or "en". */
  locale?: string;
  /** Accessible name for the trigger. English by default; callers in a localized app pass their own. */
  triggerLabel?: string;
}

export function DateRangePickerPopover({
  value = { start: "", end: "" },
  onChange,
  label = "",
  placeholder = "Select date range",
  className,
  locale = DEFAULT_LOCALE,
  triggerLabel = "Open date range picker",
}: Readonly<DateRangePickerPopoverProps>) {
  const [isOpen, setIsOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const isAr = locale?.startsWith('ar');
  const separator = isAr ? 'إلى' : 'to';

  const displayText = value.start && value.end
    ? `${value.start} ${separator} ${value.end}`
    : value.start
    ? `${value.start} ${separator} ...`
    : placeholder;

  return (
    <div ref={containerRef} className={cn("relative w-auto font-sans text-sm", className)}>
      {label && <label className="block text-xs font-semibold mb-1.5 text-foreground">{label}</label>}

      <div
        role="button"
        tabIndex={0}
        aria-label={triggerLabel}
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(
          "flex h-9 w-auto items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 py-1.5 text-foreground cursor-pointer shadow-sm hover:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors",
          isOpen && "border-primary ring-2 ring-primary/20"
        )}
      >
        <div className="flex items-center gap-2 text-xs font-medium whitespace-nowrap">
          <CalendarIcon className="h-4 w-4 text-muted-foreground shrink-0" />
          <span dir="ltr" className="font-mono text-[11px] sm:text-xs">{displayText}</span>
        </div>
        {value.start && (
          <button
            type="button"
            aria-label="Clear date range"
            onClick={(e) => {
              e.stopPropagation();
              onChange?.({ start: "", end: "" });
            }}
            className="rounded hover:bg-accent p-0.5 text-muted-foreground hover:text-foreground transition-colors shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {isOpen && (
        <div className="absolute z-50 mt-1.5 shadow-xl animate-in fade-in-50 zoom-in-95">
          <DayPickerRange value={value} onChange={onChange} locale={locale} />
        </div>
      )}
    </div>
  );
}
