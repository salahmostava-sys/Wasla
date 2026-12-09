import { CarFront, FileText, HandCoins, LogIn, LogOut, Mail, ScrollText, TriangleAlert, UserX, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { cn } from '@shared/lib/utils';
import { LETTER_TEMPLATES } from '../lib/letterTemplates';
import { LETTER_TEMPLATE_KEYS, type LetterTemplateKey } from '../types/letter.types';

const TEMPLATE_ICONS: Record<LetterTemplateKey, LucideIcon> = {
  traffic_authorization: CarFront,
  dues_receipt: HandCoins,
  leave_start: LogOut,
  return_to_work: LogIn,
  email_approval: Mail,
  absence_warning: TriangleAlert,
  absconding_report: UserX,
  promissory_note: ScrollText,
  blank: FileText,
};

/** The letter templates as toggle tiles. */
export function TemplatePicker({
  value,
  onChange,
  disabled,
}: Readonly<{ value: LetterTemplateKey; onChange: (key: LetterTemplateKey) => void; disabled?: boolean }>) {
  const { t } = useTranslation();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium text-foreground">{t('letterTemplateLabel')}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {LETTER_TEMPLATE_KEYS.map((key) => {
          const Icon = TEMPLATE_ICONS[key];
          const selected = key === value;
          return (
            <Button
              key={key}
              type="button"
              variant="outline"
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => onChange(key)}
              className={cn(
                'h-auto min-h-11 justify-start whitespace-normal px-3 py-2 text-start font-medium leading-snug',
                selected && 'border-primary bg-primary/10 font-semibold text-primary hover:border-primary hover:bg-primary/15',
              )}
            >
              <Icon size={16} aria-hidden />
              <span className="min-w-0">{t(LETTER_TEMPLATES[key].titleKey)}</span>
            </Button>
          );
        })}
      </div>
    </fieldset>
  );
}
