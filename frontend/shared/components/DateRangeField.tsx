import { useTranslation } from 'react-i18next';
import { DateRangePickerPopover, type DateRange } from '@shared/components/ui/date-picker-range';

/**
 * The app-facing date range control: one calendar where you click a start and an end,
 * replacing the two side-by-side `<input type="date">` fields the filters used to carry.
 *
 * Exists so the nine filters that adopt it do not each repeat the locale wiring. The
 * underlying primitive takes a BCP 47 tag and derives month and weekday names from
 * `Intl`; this passes the language i18n is currently on, so the calendar follows the
 * UI language with nothing for a caller to remember.
 *
 * Callers keep owning their two date strings — `from`/`to` in, `onChange` out — because
 * every adopting filter already stores them separately, persists them, and sends them
 * to a query. Handing back a `{start, end}` object would have meant rewriting that in
 * nine places for no gain.
 */
export function DateRangeField({
  from,
  to,
  onChange,
  label,
  placeholder,
  className,
  editable,
}: Readonly<{
  from: string;
  to: string;
  onChange: (next: { from: string; to: string }) => void;
  label?: string;
  placeholder?: string;
  className?: string;
  editable?: boolean;
}>) {
  const { t, i18n } = useTranslation();

  const handleChange = (range: DateRange) => {
    onChange({ from: range.start, to: range.end });
  };

  return (
    <DateRangePickerPopover
      value={{ start: from, end: to }}
      onChange={handleChange}
      locale={i18n.language}
      label={label ?? ''}
      placeholder={placeholder ?? t('dateRangePlaceholder')}
      triggerLabel={t('dateRangeOpenPicker')}
      className={className}
      editable={editable}
    />
  );
}
