import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import { Button } from '@shared/components/ui/button';

type Props = {
  label: string;
  onPrev: () => void;
  onNext: () => void;
  compact?: boolean;
};

export const OrdersMonthNavigator = ({ label, onPrev, onNext, compact = false }: Readonly<Props>) => {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const buttonPadding = compact
    ? 'h-7.5 w-7.5 min-h-[30px] min-w-[30px] p-1'
    : 'min-h-11 min-w-11 p-2';

  // The chevrons follow the reading direction so that "previous" always points
  // backwards along the timeline — right in RTL, left in LTR.
  const PrevIcon = isRTL ? ChevronRight : ChevronLeft;
  const NextIcon = isRTL ? ChevronLeft : ChevronRight;

  return (
    <div className={`flex w-max max-w-full flex-none items-center gap-0.5 bg-card border border-border/80 rounded-lg shadow-2xs ${compact ? 'h-9 px-1' : 'p-1'}`}>
      <Button variant="ghost"
        type="button"
        onClick={onPrev}
        className={`rounded-md hover:bg-muted/70 transition-colors flex items-center justify-center shrink-0 ${buttonPadding}`}
        aria-label={t('previousMonth')}
      >
        <PrevIcon size={compact ? 15 : 16} aria-hidden />
      </Button>
      <span className={`${compact ? 'px-2 text-xs font-semibold' : 'px-3 text-sm font-medium min-w-28'} whitespace-nowrap text-center tabular-nums select-none`}>
        {label}
      </span>
      <Button variant="ghost"
        type="button"
        onClick={onNext}
        className={`rounded-md hover:bg-muted/70 transition-colors flex items-center justify-center shrink-0 ${buttonPadding}`}
        aria-label={t('nextMonth')}
      >
        <NextIcon size={compact ? 15 : 16} aria-hidden />
      </Button>
    </div>
  );
};
