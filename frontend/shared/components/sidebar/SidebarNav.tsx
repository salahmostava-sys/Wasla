import { Link } from 'react-router-dom';
import { Sparkles, ChevronDown } from 'lucide-react';
import { memo, useState, type ComponentType } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@shared/components/ui/collapsible';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@shared/components/ui/tooltip';
import { cn } from '@shared/lib/utils';

export type SidebarNavItemData = {
  label: string;
  icon: ComponentType<{ size?: string | number; className?: string }>;
  path: string;
};

/**
 * Short enough that an icon-only rail still feels responsive, long enough not to fire on
 * a pointer merely crossing the rail. Passed per-instance rather than by changing the
 * shared adapter's 700ms default, which every other tooltip in the app relies on.
 */
export const COLLAPSED_TOOLTIP_DELAY_MS = 150;

export const navLinkClassName = ({
  collapsed,
  nested,
  active,
}: Readonly<{ collapsed: boolean; nested: boolean; active: boolean }>) =>
  cn(
    'relative flex h-11 items-center gap-2.5 px-3 rounded-lg text-sm font-medium motion-safe:transition-[background-color,color] motion-safe:duration-200 motion-safe:ease-out overflow-hidden',
    collapsed && 'justify-center px-0',
    nested && !active && 'text-sidebar-muted font-medium hover:text-sidebar-primary',
    active && nested && 'text-sidebar-primary font-bold',
    active && !nested && 'bg-sidebar-primary text-sidebar-primary-foreground font-bold',
    !active && !nested && 'text-sidebar-foreground font-semibold hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
  );

export const SidebarNavLink = memo(function SidebarNavLink({
  item,
  collapsed,
  isRTL,
  active,
  nested = false,
  groupLabel,
  onNavigate,
}: Readonly<{
  item: SidebarNavItemData;
  collapsed: boolean;
  isRTL: boolean;
  active: boolean;
  nested?: boolean;
  groupLabel?: string;
  onNavigate: () => void;
}>) {
  const Icon = item.icon;
  // On the collapsed rail the label is not rendered, so the link would otherwise have no
  // accessible name at all — the tooltip supplies a *description*, which is not a
  // substitute. Expanded links get their name from the visible label and need none.
  const collapsedLabel = groupLabel ? `${groupLabel} — ${item.label}` : item.label;
  const navLink = (
    <Link
      to={item.path}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? collapsedLabel : undefined}
      className={navLinkClassName({ collapsed, nested, active })}
      onClick={onNavigate}
    >
      {active && !nested && !collapsed && (
        <span
          className="absolute top-1/2 -translate-y-1/2 h-5 w-1 rounded-full bg-white/80"
          style={{ [isRTL ? 'right' : 'left']: '-2px' }}
        />
      )}
      <Icon size={nested ? 15 : 16} className="flex-shrink-0" />
      {!collapsed && <span className="min-w-0 truncate">{item.label}</span>}
    </Link>
  );

  if (!collapsed) return navLink;

  // Collapsed rail: the label is the only thing identifying the icon, and the group
  // headers are hidden in this mode, so the tooltip carries both. `side` points away
  // from the rail — the sidebar sits right in RTL, left in LTR.
  return (
    <TooltipProvider delayDuration={COLLAPSED_TOOLTIP_DELAY_MS}>
      <Tooltip>
        <TooltipTrigger asChild>{navLink}</TooltipTrigger>
        <TooltipContent side={isRTL ? 'left' : 'right'} sideOffset={10} dir={isRTL ? 'rtl' : 'ltr'}>
          {collapsedLabel}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
});

export type SidebarNavGroupData = {
  key: string;
  sectionLabel: string;
  groupIcon?: ComponentType<{ size?: string | number; className?: string }>;
  items: SidebarNavItemData[];
};

/**
 * One group on the collapsed rail. Group headers are hidden in this mode, so a rule
 * stands in for them — without it the icons read as one undifferentiated column — and
 * the section name travels into each link's tooltip and accessible name instead.
 */
export function CollapsedNavGroup({
  group,
  isFirst,
  isRTL,
  isActive,
  onNavigate,
}: Readonly<{
  group: SidebarNavGroupData;
  isFirst: boolean;
  isRTL: boolean;
  isActive: (path: string) => boolean;
  onNavigate: () => void;
}>) {
  return (
    <div className={cn('space-y-0.5', !isFirst && 'mt-3 border-t border-sidebar-border/60 pt-2')}>
      {group.items.map((item) => (
        <SidebarNavLink
          key={item.path}
          item={item}
          collapsed
          isRTL={isRTL}
          active={isActive(item.path)}
          groupLabel={group.sectionLabel}
          onNavigate={onNavigate}
        />
      ))}
    </div>
  );
}

/**
 * One expanded group: a disclosure whose trigger is the section header, except for a
 * single-item group (the dashboard) which is shown as a plain link — a header that
 * expands to reveal exactly one child is a click for nothing.
 */
export function ExpandedNavGroup({
  group,
  isFirst,
  isRTL,
  isActive,
  open,
  onOpenChange,
  onNavigate,
}: Readonly<{
  group: SidebarNavGroupData;
  isFirst: boolean;
  isRTL: boolean;
  isActive: (path: string) => boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: () => void;
}>) {
  const hasActiveChild = group.items.some((item) => isActive(item.path));
  const GroupIcon = group.groupIcon;

  if (group.items.length === 1) {
    return (
      <div className={cn(!isFirst && 'mt-1')}>
        <SidebarNavLink
          item={group.items[0]}
          collapsed={false}
          isRTL={isRTL}
          active={isActive(group.items[0].path)}
          groupLabel={group.sectionLabel}
          onNavigate={onNavigate}
        />
      </div>
    );
  }

  const accentClass = hasActiveChild ? 'text-sidebar-primary-foreground' : 'text-[var(--ds-primary)]';

  return (
    <Collapsible open={open} onOpenChange={onOpenChange} className={cn(!isFirst && 'mt-2.5')}>
      <CollapsibleTrigger
        type="button"
        className={cn(
          'flex h-11 w-full items-center gap-2.5 rounded-lg px-3 text-start transition-colors duration-150',
          'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
          hasActiveChild
            ? 'bg-sidebar-primary text-sidebar-primary-foreground'
            : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-primary',
        )}
        style={{ fontWeight: 700 }}
      >
        {GroupIcon ? <GroupIcon size={16} className={cn('flex-shrink-0', accentClass)} /> : null}
        <span className="min-w-0 flex-1 truncate text-sm">{group.sectionLabel}</span>
        <ChevronDown
          size={16}
          className={cn('flex-shrink-0 transition-transform duration-200', accentClass, open && '-rotate-180')}
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden">
        <div className={cn('mt-1.5 space-y-0.5 border-s border-sidebar-border/70 ps-2.5', isRTL ? 'me-3' : 'ms-3')}>
          {group.items.map((item) => (
            <SidebarNavLink
              key={item.path}
              item={item}
              collapsed={false}
              isRTL={isRTL}
              active={isActive(item.path)}
              nested
              groupLabel={group.sectionLabel}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function SidebarLogo({ logoSrc }: Readonly<{ logoSrc?: string }>) {
  const [failed, setFailed] = useState(false);
  if (logoSrc && !failed) {
    return (
      <img
        src={logoSrc}
        alt="logo"
        className="w-8 h-8 rounded-xl object-cover flex-shrink-0"
        width={32}
        height={32}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <div
      className="w-8 h-8 rounded-xl flex items-center justify-center text-white flex-shrink-0"
      style={{ background: 'var(--ds-primary)' }}
    >
      <Sparkles size={18} aria-hidden />
    </div>
  );
}
