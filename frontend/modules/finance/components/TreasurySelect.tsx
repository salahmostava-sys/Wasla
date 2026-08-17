import { useLanguage } from '@app/providers/LanguageContext';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';

const EMPTY_SELECT_KEY = '__treasury_empty__';

type TreasurySelectOption = Readonly<{ value: string; label: string }>;

export function TreasurySelect({
  value,
  onValueChange,
  options,
  placeholder,
  emptyLabel,
  className = 'h-9 w-full text-xs',
  id,
  ariaLabel,
}: Readonly<{
  value: string;
  onValueChange: (value: string) => void;
  options: readonly TreasurySelectOption[];
  placeholder: string;
  emptyLabel?: string;
  className?: string;
  id?: string;
  /**
   * Names the trigger directly. A sibling `<label htmlFor>` does not reach it — the
   * `id` lands on a wrapper rather than the focusable control — so the visible label
   * text should also be passed here.
   */
  ariaLabel?: string;
}>) {
  const { isRTL } = useLanguage();

  return (
    <Select
      value={value === '' && emptyLabel ? EMPTY_SELECT_KEY : value}
      onValueChange={nextValue => onValueChange(nextValue === EMPTY_SELECT_KEY ? '' : nextValue)}
    >
      <SelectTrigger id={id} aria-label={ariaLabel} className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      {/* Was hardcoded `dir="rtl"`, which laid the option list out right-to-left for
          English users too. */}
      <SelectContent dir={isRTL ? 'rtl' : 'ltr'}>
        {emptyLabel ? <SelectItem value={EMPTY_SELECT_KEY}>{emptyLabel}</SelectItem> : null}
        {options.map(option => (
          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
