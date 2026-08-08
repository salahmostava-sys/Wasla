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
}: Readonly<{
  value: string;
  onValueChange: (value: string) => void;
  options: readonly TreasurySelectOption[];
  placeholder: string;
  emptyLabel?: string;
  className?: string;
  id?: string;
}>) {
  return (
    <Select
      value={value === '' && emptyLabel ? EMPTY_SELECT_KEY : value}
      onValueChange={nextValue => onValueChange(nextValue === EMPTY_SELECT_KEY ? '' : nextValue)}
    >
      <SelectTrigger id={id} className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent dir="rtl">
        {emptyLabel ? <SelectItem value={EMPTY_SELECT_KEY}>{emptyLabel}</SelectItem> : null}
        {options.map(option => (
          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
