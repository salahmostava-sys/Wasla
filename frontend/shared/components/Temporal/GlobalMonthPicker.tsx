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
  
  const handlePrev = () => {
    const prev = subMonths(date, 1);
    setSelectedMonth(format(prev, 'yyyy-MM'));
  };
  
  const handleNext = () => {
    const next = addMonths(date, 1);
    setSelectedMonth(format(next, 'yyyy-MM'));
  };

  return (
    <div className="inline-flex h-10 w-[13.5rem] max-w-full shrink-0 items-center gap-0.5 rounded-lg border border-border bg-background p-0.5 transition-[border-color,background-color] duration-150 hover:border-primary/40">
      <Button type="button" variant="ghost" size="icon"
        onClick={handlePrev}
        className="h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
        title={t('previousMonth')}
        aria-label={t('previousMonth')}
      >
        {isRTL ? <ChevronRight size={16} aria-hidden /> : <ChevronLeft size={16} aria-hidden />}
      </Button>
      
      <div className="relative inline-flex min-w-0 flex-1 items-center justify-center gap-1 px-1">
        <Calendar size={14} className="shrink-0 text-primary/70" aria-hidden />
        <span className="whitespace-nowrap text-xs font-bold text-foreground select-none" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
          {format(date, 'MMMM yyyy', { locale: lang === 'ar' ? ar : enUS })}
        </span>
        <Input
          type="month"
          aria-label={lang === 'ar' ? 'اختيار الشهر' : 'Select month'}
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer border-0 opacity-0"
        />
      </div>

      <Button type="button" variant="ghost" size="icon"
        onClick={handleNext}
        className="h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
        title={t('nextMonth')}
        aria-label={t('nextMonth')}
      >
        {isRTL ? <ChevronLeft size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
      </Button>
    </div>
  );
};

export default GlobalMonthPicker;
