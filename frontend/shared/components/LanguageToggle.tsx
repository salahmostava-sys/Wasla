import { useLanguage } from '@app/providers/LanguageContext';
import { cn } from '@shared/lib/utils';
import { Button } from '@shared/components/ui/button';

interface LanguageToggleProps {
  className?: string;
}

export function LanguageToggle({ className }: Readonly<LanguageToggleProps>) {
  const { lang, setLang } = useLanguage();

  return (
    <Button
      onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        'relative h-11 w-11 md:h-9 md:w-9 flex items-center justify-center rounded-lg',
        'bg-transparent text-muted-foreground',
        'hover:bg-muted hover:text-foreground transition-colors flex-shrink-0 overflow-hidden font-semibold text-xs',
        className
      )}
      title={lang === 'ar' ? 'Switch to English' : 'التبديل للعربية'}
      aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل للعربية'}
    >
      {lang === 'ar' ? 'EN' : 'ع'}
    </Button>
  );
}
