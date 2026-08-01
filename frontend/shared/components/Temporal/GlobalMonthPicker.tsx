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
    <div className="flex items-center gap-1 bg-background/50 border border-border/60 rounded-xl p-1 shadow-sm backdrop-blur-sm group hover:border-primary/30 transition-all">
      <Button type="button" variant="ghost" size="icon"
        onClick={handlePrev}
        className="h-8 w-8 text-muted-foreground hover:text-foreground"
        title={t('previousMonth')}
        aria-label={t('previousMonth')}
      >
        {isRTL ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
      </Button>
      
      <div className="relative flex items-center px-2 gap-2 min-w-[130px] justify-center">
        <Calendar size={14} className="text-primary/70" />
        <span className="text-xs font-bold text-foreground select-none">
          {format(date, 'MMMM yyyy', { locale: lang === 'ar' ? ar : enUS })}
        </span>
        <Input
          type="month"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer border-0 opacity-0"
        />
      </div>

      <Button type="button" variant="ghost" size="icon"
        onClick={handleNext}
        className="h-8 w-8 text-muted-foreground hover:text-foreground"
        title={t('nextMonth')}
        aria-label={t('nextMonth')}
      >
        {isRTL ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
      </Button>
    </div>
  );
};

export default GlobalMonthPicker;
