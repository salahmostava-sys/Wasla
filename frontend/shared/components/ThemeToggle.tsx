import { Sun, Moon } from 'lucide-react';
import { useTheme } from '@app/providers/ThemeContext';
import { cn } from '@shared/lib/utils';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';

interface ThemeToggleProps {
  className?: string;
}

/**
 * ThemeToggle — زر تبديل الثيم بتأثير دوران ناعم.
 *
 * يستبدل زر الثيم العادي في الهيدر ليعطي تجربة مرئية أفضل.
 */
export function ThemeToggle({ className }: Readonly<ThemeToggleProps>) {
  const { toggleTheme, isDark } = useTheme();
  const { t } = useTranslation();

  return (
    <Button
      onClick={toggleTheme}
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        'relative h-11 w-11 md:h-9 md:w-9 flex items-center justify-center rounded-lg',
        'bg-transparent text-muted-foreground',
        'hover:bg-muted hover:text-foreground transition-colors flex-shrink-0 overflow-hidden',
        className
      )}
      title={isDark ? t('lightMode') : t('darkMode')}
      aria-label={isDark ? t('switchToLightMode') : t('switchToDarkMode')}
    >
      {/* Sun icon — visible in dark mode */}
      <Sun
        size={16}
        className={cn(
          'absolute text-warning transition-[transform,opacity] duration-300 ease-out',
          isDark
            ? 'rotate-0 scale-100 opacity-100'
            : 'rotate-90 scale-0 opacity-0'
        )}
      />
      {/* Moon icon — visible in light mode */}
      <Moon
        size={16}
        className={cn(
          'absolute transition-[transform,opacity] duration-300 ease-out',
          isDark
            ? '-rotate-90 scale-0 opacity-0'
            : 'rotate-0 scale-100 opacity-100'
        )}
      />
    </Button>
  );
}
