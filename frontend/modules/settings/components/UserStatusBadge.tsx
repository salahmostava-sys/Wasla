import type { TFunction } from 'i18next';
import { cn } from '@shared/lib/utils';

export function UserStatusBadge({ isActive, t }: Readonly<{ isActive: boolean; t: TFunction }>) {
  return (
    <span className={cn(
      'inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium',
      isActive ? 'bg-green-500/10 text-green-700' : 'bg-destructive/10 text-destructive',
    )}>
      <span className={cn('h-2 w-2 rounded-full', isActive ? 'bg-green-500' : 'bg-destructive')} />
      {isActive ? t('active') : t('inactive')}
    </span>
  );
}
