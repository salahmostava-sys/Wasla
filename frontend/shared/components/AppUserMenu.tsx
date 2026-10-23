import { ChevronDown, LogOut, Settings, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@app/providers/AuthContext';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@shared/components/ui/dropdown-menu';
import { Button } from '@shared/components/ui/button';
import { useAppLayoutProfile } from '@shared/hooks/useAppLayoutProfile';
import { cn } from '@shared/lib/utils';

const roleTranslationKeys: Record<string, string> = {
  admin: 'admin',
  hr: 'hr_role',
  finance: 'finance_role',
  operations: 'operations_role',
  viewer: 'viewer',
};

// A role is not a status, so it must not borrow success/warning hues (DESIGN.md §2).
// Admin keeps the primary accent; the other staff roles share the informational
// badge, and the label itself carries the distinction. Dark pairs come from tokens.
const roleBadgeClass: Record<string, string> = {
  admin: 'text-primary bg-primary/12',
  hr: 'text-info bg-info/12',
  finance: 'text-info bg-info/12',
  operations: 'text-info bg-info/12',
  viewer: 'text-muted-foreground bg-muted',
};

function UserAvatar({
  avatarUrl,
  displayName,
  initials,
  size,
}: Readonly<{
  avatarUrl: string | null;
  displayName: string;
  initials: string;
  size: 'sm' | 'md';
}>) {
  const sizeClass = size === 'sm' ? 'h-8 w-8 text-xs' : 'h-10 w-10 text-sm';
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={displayName}
        title={displayName}
        className={cn(sizeClass, 'shrink-0 rounded-full object-cover ring-2 ring-background')}
        width={size === 'sm' ? 32 : 40}
        height={size === 'sm' ? 32 : 40}
      />
    );
  }
  return (
    <span
      className={cn(sizeClass, 'flex shrink-0 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground ring-2 ring-background')}
      title={displayName}
      aria-hidden
    >
      {initials || 'A'}
    </span>
  );
}

export function AppUserMenu() {
  const { t } = useTranslation();
  const { signOut, role, user } = useAuth();
  const { displayEmail, displayName, initials, avatarUrl } = useAppLayoutProfile(user?.id, user?.email);
  const roleLabel = role ? t(roleTranslationKeys[role] || role) : '';
  const roleClass = role ? roleBadgeClass[role] || 'text-muted-foreground bg-muted' : '';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          // Below `lg` the name is hidden and the initials are aria-hidden, which left
          // this button with no accessible name at all.
          aria-label={t('userMenuLabel', { name: displayName || t('systemAdmin') })}
          className="flex min-h-11 items-center gap-2 rounded-xl border border-border/70 bg-card px-1.5 pe-2.5 shadow-sm hover:bg-muted/70"
        >
          <UserAvatar avatarUrl={avatarUrl} displayName={displayName} initials={initials} size="sm" />
          <span className="hidden min-w-0 max-w-[160px] flex-col items-start justify-center text-start lg:flex">
            <span className="w-full truncate text-xs font-semibold text-foreground">
              {displayName || t('systemAdmin')}
            </span>
            {roleLabel ? (
              <span className={cn('mt-0.5 inline-block max-w-full truncate rounded-md px-1.5 py-0.5 text-xs font-medium leading-none', roleClass)}>
                {roleLabel}
              </span>
            ) : null}
          </span>
          <ChevronDown size={14} className="hidden shrink-0 opacity-60 lg:block" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56" sideOffset={6}>
        <div className="border-b border-border px-3 py-2.5">
          <div className="flex items-center gap-2.5">
            <UserAvatar avatarUrl={avatarUrl} displayName={displayName} initials={initials} size="md" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">{displayName}</p>
              <p className="truncate text-xs text-muted-foreground">{displayEmail}</p>
              {roleLabel ? (
                <span className={cn('inline-block rounded-md px-1.5 py-0.5 text-xs font-semibold', roleClass)}>
                  {roleLabel}
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <DropdownMenuItem href="/profile" className="flex cursor-pointer items-center gap-2">
          <User size={14} aria-hidden />
          <span>{t('profile')}</span>
        </DropdownMenuItem>
        <DropdownMenuItem href="/settings" className="flex cursor-pointer items-center gap-2">
          <Settings size={14} aria-hidden />
          <span>{t('systemSettings')}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="cursor-pointer gap-2 text-destructive focus:text-destructive" onClick={signOut}>
          <LogOut size={14} aria-hidden />
          <span>{t('logout')}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
