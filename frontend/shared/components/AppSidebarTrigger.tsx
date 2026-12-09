import { Menu } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMobileSidebar } from '@app/providers/MobileSidebarContext';
import { cn } from '@shared/lib/utils';
import { Button } from '@shared/components/ui/button';
import { APP_SIDEBAR_ID } from '@shared/components/AppSidebar';

/**
 * The header's menu button — the one control that opens the mobile drawer.
 *
 * Its own component rather than inline markup in AppLayout because three separate things
 * have to agree with the drawer and with each other: `aria-expanded` must track the real
 * open state, `aria-controls` must name the element that actually opens, and the ref has
 * to reach the drawer so focus can come back here on close. Keeping them in one place is
 * what stops the button from advertising a state it does not have.
 *
 * The state itself is not duplicated: `isOpen` is read from the provider that owns it.
 */
export function AppSidebarTrigger({ className, label }: Readonly<{ className?: string; label?: string }>) {
  const { isOpen, toggle, triggerRef } = useMobileSidebar();
  const { t } = useTranslation();

  return (
    <Button
      ref={triggerRef}
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={label ?? t('toggleSidebar')}
      aria-expanded={isOpen}
      aria-controls={APP_SIDEBAR_ID}
      className={cn(
        // 44px: the drawer is a touch-first control and this is the minimum comfortable
        // target. `rounded-xl` and the border match the theme/language buttons it sits
        // beside, so the header's icon buttons read as one set.
        'h-11 w-11 flex items-center justify-center rounded-lg bg-transparent hover:bg-muted flex-shrink-0',
        'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        className,
      )}
      style={{ color: 'var(--ds-on-surface-variant)' }}
    >
      <Menu size={18} aria-hidden />
      {label && <span>{label}</span>}
    </Button>
  );
}
