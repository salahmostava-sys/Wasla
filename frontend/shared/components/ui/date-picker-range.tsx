import * as React from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@shared/lib/utils";
import { daysInMonth } from "@shared/lib/businessMonth";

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
    year: Number.parseInt(match[1], 10),
    month: Number.parseInt(match[2], 10),
    day: Number.parseInt(match[3], 10),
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

function getDaysInMonth(year: number, month: number): number {
  return daysInMonth(`${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`);
}

export function getFirstDayOfWeekInMonth(year: number, month: number, firstDayOfWeek = 0): number {
  // 0 = Sunday, 1 = Monday
  const day = new Date(year, month - 1, 1).getDay();
  return (day - firstDayOfWeek + 7) % 7;
}

/**
 * Weekday names come from `Intl`, not from a hardcoded list.
 *
 * The component originally carried `["January", …]` and `["Sun", …]`, which put an
 * English calendar inside an Arabic RTL app. A translated copy of those arrays would
 * have been a second list to keep in step with every locale the app ever adds; asking
 * the platform costs nothing and is right for all of them.
 *
 * 2020-11-01 is a Sunday, which is what anchors the weekday walk — the calendar grid
 * below starts its week on Sunday, matching the Saudi working week.
 */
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

function calendarDayOffset(key: string, isRTL: boolean): number | undefined {
  const offsets: Record<string, number> = {
    ArrowLeft: isRTL ? 1 : -1,
    ArrowRight: isRTL ? -1 : 1,
    ArrowUp: -7,
    ArrowDown: 7,
  };
  return Object.hasOwn(offsets, key) ? offsets[key] : undefined;
}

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
  const weekdayNames = useWeekdayNames(locale);
  const isRTL = locale.toLocaleLowerCase('en-US').startsWith('ar');

  const parsedStart = React.useMemo(() => parseCivilDate(value.start), [value.start]);
  const parsedEnd = React.useMemo(() => parseCivilDate(value.end), [value.end]);

  // Initial view month based on start date or today
  const [viewYear, setViewYear] = React.useState<number>(parsedStart?.year || today.year);
  const [viewMonth, setViewMonth] = React.useState<number>(parsedStart?.month || today.month);

  // Keyboard navigation focused date
  const [focusedDate, setFocusedDate] = React.useState<CivilDate>(parsedStart || today);
  const monthLabel = React.useMemo(
    () => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(viewYear, viewMonth - 1, 1)),
    [locale, viewMonth, viewYear],
  );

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

  const handleGridCommand = (key: string): boolean => {
    switch (key) {
      case 'PageUp': prevMonth(); break;
      case 'PageDown': nextMonth(); break;
      case 'Enter':
      case ' ': handleDayClick(focusedDate); break;
      default: return false;
    }
    return true;
  };

  // Keyboard grid model (arrows move by day & week, PageUp/PageDown by month)
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.target instanceof Element && e.target.closest('button')) return;
    const offset = calendarDayOffset(e.key, isRTL);
    if (offset !== undefined) {
      e.preventDefault();
      const nextDate = addDays(focusedDate, offset);
      setFocusedDate(nextDate);
      setViewYear(nextDate.year);
      setViewMonth(nextDate.month);
      return;
    }
    if (handleGridCommand(e.key)) e.preventDefault();
  };

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const startDayOffset = getFirstDayOfWeekInMonth(viewYear, viewMonth);

  return (
    <div
      data-testid="date-range-calendar"
      dir={isRTL ? 'rtl' : 'ltr'}
      className={cn(
        "w-[min(18rem,calc(100vw-2rem))] rounded-xl border border-border bg-popover p-3 font-sans text-popover-foreground shadow-lg select-none focus-visible:outline-hidden",
        className
      )}
    >
      {/* Calendar Header Navigation (button_previous / button_next) */}
      <div className="flex items-center justify-between mb-3 px-1">
        <button
          type="button"
          aria-label={isRTL ? 'الشهر السابق' : 'Previous month'}
          onClick={prevMonth}
          title={isRTL ? 'الشهر السابق' : 'Previous month'}
          className="h-11 w-11 sm:h-9 sm:w-9 flex items-center justify-center rounded-lg border border-primary/30 bg-background hover:bg-accent text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
        >
          {isRTL ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <span className="text-sm font-bold text-foreground">
          {monthLabel}
        </span>
        <button
          type="button"
          aria-label={isRTL ? 'الشهر القادم' : 'Next month'}
          onClick={nextMonth}
          title={isRTL ? 'الشهر القادم' : 'Next month'}
          className="h-11 w-11 sm:h-9 sm:w-9 flex items-center justify-center rounded-lg border border-primary/30 bg-background hover:bg-accent text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
        >
          {isRTL ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
      </div>

      {/* Weekday Labels Header */}
      <div data-testid="date-range-weekdays" className="grid grid-cols-7 text-center text-xs font-semibold text-muted-foreground mb-1">
        {weekdayNames.map((day) => (
          <div key={day.long} role="columnheader" aria-label={day.long} className="min-w-0 overflow-hidden py-1">
            {day.short}
          </div>
        ))}
      </div>

      {/* Month Grid (role="grid") */}
      <div role="grid" tabIndex={0} onKeyDown={handleKeyDown} aria-label={monthLabel} className="grid grid-cols-7 gap-y-1 text-center text-xs">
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
              tabIndex={-1}
              onFocus={() => setFocusedDate(currentCellDate)}
              aria-selected={isStart || isEnd || isMiddle}
              onClick={() => handleDayClick(currentCellDate)}
              className={cn(
                "relative flex h-8 w-full items-center justify-center cursor-pointer transition-colors text-xs font-medium",
                // Range Endpoints (range_start / range_end)
                isStart && "bg-primary text-primary-foreground font-bold rounded-s-lg shadow-sm z-10",
                isEnd && "bg-primary text-primary-foreground font-bold rounded-e-lg shadow-sm z-10",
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

/** `٢٠٢٦/١٠/٢٤` → `2026-10-24`, so a typed date never fails on digits or separators. */
export function normalizeTypedDate(raw: string): string {
  return raw
    .trim()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[/.\s]+/g, '-');
}

function EditableDateBounds({ value, onChange, isAr }: Readonly<{
  value: DateRange;
  onChange?: (range: DateRange) => void;
  isAr: boolean;
}>) {
  const [draft, setDraft] = React.useState(value);
  const [errors, setErrors] = React.useState<Partial<Record<keyof DateRange, string>>>({});
  const id = React.useId();

  React.useEffect(() => {
    setDraft({ start: value.start, end: value.end });
    setErrors({});
  }, [value.start, value.end]);

  const commit = (bound: keyof DateRange) => {
    // Accept what people actually type: Arabic-Indic digits and / . separators.
    const date = normalizeTypedDate(draft[bound]);
    const parsed = parseCivilDate(date);
    let error = '';
    if (date && (!parsed || parsed.year < 1 || parsed.day > getDaysInMonth(parsed.year, parsed.month))) {
      error = isAr ? 'اكتب تاريخًا صحيحًا، مثال: 2026-10-24' : 'Enter a valid date, e.g. 2026-10-24';
    } else {
      const next = { ...value, [bound]: date };
      if (next.start && next.end && next.start > next.end) {
        error = isAr ? 'تاريخ البداية يجب ألا يتجاوز تاريخ النهاية' : 'The start date must not be after the end date';
      } else if (date !== value[bound]) {
        onChange?.(next);
      }
    }
    setErrors((previous) => ({ ...previous, [bound]: error }));
  };

  const bounds = isAr ? { start: 'من', end: 'إلى' } : { start: 'From', end: 'To' };

  return (
    <div className="grid min-w-0 flex-1 grid-cols-2 gap-1 px-1 py-1 sm:gap-2">
      {(['start', 'end'] as const).map((bound) => (
        <div key={bound} className="min-w-0">
          <div className="flex min-w-0 items-center gap-1">
            <label id={`${id}-${bound}-label`} htmlFor={`${id}-${bound}`} className="shrink-0 text-xs font-medium">
              {bounds[bound]}
            </label>
            <input
              id={`${id}-${bound}`}
              type="text"
              dir="ltr"
              value={draft[bound]}
              placeholder={isAr ? 'مثال: 2026-10-24' : 'e.g. 2026-10-24'}
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={Boolean(errors[bound])}
              aria-describedby={errors[bound] ? `${id}-${bound}-error` : undefined}
              onChange={(event) => {
                setDraft((previous) => ({ ...previous, [bound]: event.target.value }));
                setErrors((previous) => ({ ...previous, [bound]: '' }));
              }}
              onBlur={() => commit(bound)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commit(bound);
                } else if (event.key === 'Escape') {
                  setDraft({ ...value });
                  setErrors({});
                }
              }}
              className="h-11 w-full min-w-0 rounded-md border border-transparent bg-transparent px-1 text-start text-xs tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:border-primary/40 focus-visible:bg-background focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/30 sm:h-9 sm:text-sm"
            />
          </div>
          {errors[bound] && <p id={`${id}-${bound}-error`} role="alert" className="mt-1 text-xs text-destructive">{errors[bound]}</p>}
        </div>
      ))}
    </div>
  );
}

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
  /** Allows typing date bounds while keeping the calendar available. */
  editable?: boolean;
}

const EMPTY_DATE_RANGE: DateRange = { start: "", end: "" };

export function DateRangePickerPopover({
  value = EMPTY_DATE_RANGE,
  onChange,
  label = "",
  placeholder = "Select date range",
  className,
  locale = DEFAULT_LOCALE,
  triggerLabel = "Open date range picker",
  editable = false,
}: Readonly<DateRangePickerPopoverProps>) {
  const [isOpen, setIsOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const calendarRef = React.useRef<HTMLDivElement>(null);
  const calendarId = React.useId();

  React.useEffect(() => {
    if (isOpen) calendarRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [isOpen]);

  React.useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const closeCalendar = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setIsOpen(false);
      triggerRef.current?.focus();
    };
    const container = containerRef.current;
    container?.addEventListener('keydown', closeCalendar);
    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      container?.removeEventListener('keydown', closeCalendar);
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [isOpen]);

  const isAr = locale.toLocaleLowerCase('en-US').startsWith('ar');
  const hasDates = Boolean(value.start || value.end);
  const clearLabel = isAr ? 'مسح الفترة الزمنية' : 'Clear date range';

  return (
    <div
      ref={containerRef}
      dir={isAr ? 'rtl' : 'ltr'}
      className={cn("relative min-w-0 w-auto font-sans text-sm", className)}
    >
      {label && <label className="block text-xs font-semibold mb-1.5 text-foreground">{label}</label>}

      <div
        className={cn(
          "flex min-w-0 items-center gap-1 rounded-lg border border-input bg-card text-foreground hover:border-primary/50 focus-within:ring-2 focus-within:ring-primary/30 transition-colors",
          isOpen && "border-primary ring-2 ring-primary/20"
        )}
      >
        <button
          ref={triggerRef}
          type="button"
          aria-label={triggerLabel}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          aria-controls={isOpen ? calendarId : undefined}
          onClick={() => setIsOpen((prev) => !prev)}
          title={triggerLabel}
          className={cn("flex min-h-11 min-w-0 items-center gap-2 rounded-lg text-start text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary sm:min-h-9", editable ? "h-11 w-11 shrink-0 justify-center sm:h-9 sm:w-9" : "flex-1 px-3 py-1.5")}
        >
          <CalendarIcon className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
          {!editable && (hasDates ? (
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-xs font-medium">
              <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
                <span>{isAr ? 'من' : 'From'}</span>
                <bdi dir="ltr" className="font-mono text-xs tabular-nums sm:text-xs">{value.start || '—'}</bdi>
              </span>
              <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
                <span>{isAr ? 'إلى' : 'To'}</span>
                <bdi dir="ltr" className="font-mono text-xs tabular-nums sm:text-xs">{value.end || '—'}</bdi>
              </span>
            </span>
          ) : <span className="min-w-0 flex-1 truncate text-xs font-medium">{placeholder}</span>)}
        </button>
        {editable && <EditableDateBounds value={value} onChange={onChange} isAr={isAr} />}
        {hasDates && (
          <button
            type="button"
            aria-label={clearLabel}
            title={clearLabel}
            onClick={() => {
              setIsOpen(false);
              onChange?.({ start: "", end: "" });
              triggerRef.current?.focus();
            }}
            className="me-1 flex h-11 w-11 sm:h-8 sm:w-8 shrink-0 items-center justify-center self-center rounded-md border border-primary/30 bg-primary/5 text-primary hover:bg-primary/10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {isOpen && (
        <div ref={calendarRef} id={calendarId} role="dialog" aria-label={triggerLabel} className="absolute start-0 z-50 mt-1.5 shadow-float animate-in fade-in-50 zoom-in-95">
          <DayPickerRange value={value} onChange={onChange} locale={locale} />
        </div>
      )}
    </div>
  );
}
