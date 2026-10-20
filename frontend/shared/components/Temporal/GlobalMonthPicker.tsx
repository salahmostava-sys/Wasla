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

  // Keep the desktop header dense while allowing 44px touch targets on mobile.
  const stepButtonClass =
    'h-11 w-11 md:h-7 md:w-7 shrink-0 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground inline-flex items-center justify-center transition-colors';

  return (
    <div
      className="inline-flex h-12 md:h-9 w-auto flex-none items-center gap-0.5 rounded-full border border-border/80 bg-card px-1 py-0.5 shadow-2xs transition-colors duration-150 hover:border-primary/40"
      title={t('selectedMonthIs', { month: longLabel })}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={handlePrev}
        className={stepButtonClass}
        title={t('previousMonth')}
        aria-label={t('previousMonth')}
      >
        <PrevIcon size={15} aria-hidden />
      </Button>

      <div className="relative inline-flex min-h-11 md:min-h-7 flex-none items-center justify-center gap-1.5 rounded-full px-2 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
        <Calendar size={14} className="hidden shrink-0 text-primary sm:block" aria-hidden />
        <span
          className="whitespace-nowrap text-sm font-bold text-foreground select-none tabular-nums"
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
          className="!absolute inset-0 h-full w-full cursor-pointer border-0 opacity-0"
        />
      </div>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={handleNext}
        className={stepButtonClass}
        title={t('nextMonth')}
        aria-label={t('nextMonth')}
      >
        <NextIcon size={15} aria-hidden />
      </Button>
    </div>
  );
};

export default GlobalMonthPicker;
