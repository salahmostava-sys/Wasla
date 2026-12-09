import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { cn } from '@shared/lib/utils';
import { LETTER_TEMPLATES } from '../lib/letterTemplates';
import { LETTER_TEMPLATE_KEYS, type LetterTemplateKey } from '../types/letter.types';

/**
 * The letter templates as a column of cards beside the editor: a bold title and a
 * one-line description each. A single-select group of `aria-pressed` buttons; each is
 * labelled by its title alone (`aria-labelledby`) and described by its description,
 * so «تفويض مراجعة المرور» stays the name screen readers and tests find.
 */
export function TemplatePicker({
  value,
  onChange,
  disabled,
  className,
}: Readonly<{
  value: LetterTemplateKey;
  onChange: (key: LetterTemplateKey) => void;
  disabled?: boolean;
  className?: string;
}>) {
  const { t } = useTranslation();
  const idPrefix = useId();
  return (
    <fieldset className={cn('min-w-0', className)}>
      <legend className="sr-only">{t('letterTemplateLabel')}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
        {LETTER_TEMPLATE_KEYS.map((key) => {
          const template = LETTER_TEMPLATES[key];
          const selected = key === value;
          const titleId = `${idPrefix}-${key}-title`;
          const descriptionId = `${idPrefix}-${key}-description`;
          return (
            <Button
              key={key}
              variant="outline"
              aria-pressed={selected}
              aria-labelledby={titleId}
              aria-describedby={descriptionId}
              disabled={disabled}
              onClick={() => onChange(key)}
              className={cn(
                'h-auto w-full flex-col items-start justify-start gap-1 whitespace-normal rounded-xl px-4 py-3 text-start sm:gap-1.5 sm:px-5 sm:py-4 shadow-card',
                'transition-shadow duration-150 hover:bg-card hover:shadow-card-hover',
                selected &&
                  'border-success bg-[var(--ds-tile-success)] shadow-none hover:border-success hover:bg-[var(--ds-tile-success)] hover:shadow-none',
              )}
            >
              <span id={titleId} className="text-base font-bold leading-snug text-foreground">
                {t(template.titleKey)}
              </span>
              <span id={descriptionId} className="text-sm font-normal leading-snug text-muted-foreground">
                {t(template.descriptionKey)}
              </span>
            </Button>
          );
        })}
      </div>
    </fieldset>
  );
}
