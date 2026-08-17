import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { format, addMonths, subMonths, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { useLanguage } from '@app/providers/LanguageContext';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';

const GlobalMonthPicker = () => {
  const { selectedMonth, setSelectedMonth } = useTemporalContext();
  const { isRTL, lang } = useLanguage();
  const { t } = useTranslation();

  const date = parseISO(`${selectedMonth}-01`);
  const locale = lang === 'ar' ? ar : enUS;
  // Below `sm` the header cluster cannot hold "September 2026" next to the other
  // controls, so the label abbreviates rather than the whole control disappearing.
  const longLabel = format(date, 'MMMM yyyy', { locale });
  const shortLabel = format(date, 'MMM yyyy', { locale });

  const handlePrev = () => {
    const prev = subMonths(date, 1);
    setSelectedMonth(format(prev, 'yyyy-MM'));
  };

  const handleNext = () => {
    const next = addMonths(date, 1);
    setSelectedMonth(format(next, 'yyyy-MM'));
  };

  // In RTL the timeline runs right-to-left, so "back one month" points right.
  // The icons follow the reading direction, not a blind mirror of the LTR layout.
  const PrevIcon = isRTL ? ChevronRight : ChevronLeft;
  const NextIcon = isRTL ? ChevronLeft : ChevronRight;

  // 40px on touch widths, back to the dense 28px only at `lg`, where the header
  // is pointer-driven.
  const stepButtonClass =
    'h-10 w-10 shrink-0 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground lg:h-7 lg:w-7';

  return (
    // `overflow-hidden` so a long localised month clips inside the pill rather
    // than pushing the 320px header into a horizontal scroll.
    <div
      className="inline-flex h-11 min-w-0 shrink items-center justify-between gap-1 overflow-hidden rounded-full border border-border/80 bg-card px-1 py-0.5 shadow-sm transition-all duration-150 hover:border-primary/40 sm:min-w-[13.5rem] lg:h-9"
      title={t('selectedMonthIs', { month: longLabel })}
    >
      {/*
        The step buttons are the one part that does not survive a 320px header: the
        month itself stays tappable (the native month input covers the label), so
        hiding only the chevrons keeps the control usable instead of removing it.
      */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={handlePrev}
        className={`hidden sm:inline-flex ${stepButtonClass}`}
        title={t('previousMonth')}
        aria-label={t('previousMonth')}
      >
        <PrevIcon size={15} aria-hidden />
      </Button>

      <div className="relative inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 px-1 sm:px-2">
        <Calendar size={14} className="hidden shrink-0 text-primary sm:block" aria-hidden />
        <span
          className="whitespace-nowrap text-xs font-bold text-foreground select-none tabular-nums"
          dir={isRTL ? 'rtl' : 'ltr'}
        >
          <span className="sm:hidden">{shortLabel}</span>
          <span className="hidden sm:inline">{longLabel}</span>
        </span>
        <Input
          type="month"
          aria-label={t('selectMonth')}
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer border-0 opacity-0"
        />
      </div>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={handleNext}
        className={`hidden sm:inline-flex ${stepButtonClass}`}
        title={t('nextMonth')}
        aria-label={t('nextMonth')}
      >
        <NextIcon size={15} aria-hidden />
      </Button>
    </div>
  );
};

export default GlobalMonthPicker;
