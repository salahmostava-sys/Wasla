import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@shared/components/ui/button';

type Props = {
  label: string;
  onPrev: () => void;
  onNext: () => void;
  compact?: boolean;
};

export const OrdersMonthNavigator = ({ label, onPrev, onNext, compact = false }: Readonly<Props>) => {
  const buttonPadding = 'min-h-11 min-w-11 p-2';

  return (
    <div className={`flex items-center gap-0.5 bg-[var(--ds-field-bg)] border border-[var(--ds-field-border)] rounded-lg ${compact ? 'p-0.5' : 'p-1'}`}>
      <Button variant="ghost"
        type="button"
        onClick={onPrev}
        className={`rounded hover:bg-accent transition-colors ${buttonPadding}`}
        aria-label="الشهر السابق"
      >
        <ChevronRight size={compact ? 15 : 16} />
      </Button>
      <span className={`${compact ? 'px-2 text-xs font-semibold min-w-[7.5rem]' : 'px-3 text-sm font-medium min-w-28'} text-center tabular-nums`}>
        {label}
      </span>
      <Button variant="ghost"
        type="button"
        onClick={onNext}
        className={`rounded hover:bg-accent transition-colors ${buttonPadding}`}
        aria-label="الشهر التالي"
      >
        <ChevronLeft size={compact ? 15 : 16} />
      </Button>
    </div>
  );
};
