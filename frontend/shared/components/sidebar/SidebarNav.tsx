import { Link } from 'react-router-dom';
import '@fontsource-variable/alexandria/wght.css';
import { ChevronDown } from 'lucide-react';
import { memo, useState, type ComponentType } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@shared/components/ui/collapsible';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@shared/components/ui/tooltip';
import { cn } from '@shared/lib/utils';
import { RouteMark } from '@shared/components/RouteMark';
import { preloadRouteChunk } from '@app/routeChunks';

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
  dotted = false,
}: Readonly<{ collapsed: boolean; nested: boolean; active: boolean; dotted?: boolean }>) =>
  cn(
    'relative flex min-h-11 items-center gap-[var(--space-sm)] rounded-lg px-3 text-sm motion-safe:transition-[background-color,color] motion-safe:duration-150 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sidebar-ring lg:min-h-0 pointer-coarse:min-h-11',
    dotted ? 'h-11' : 'h-[38px]',
    collapsed && 'justify-center px-0',
    nested && 'ps-4',
    active && !dotted && 'before:absolute before:inset-y-3 before:start-0 before:w-0.5 before:rounded-full before:bg-sidebar-ring',
    active
      ? 'bg-sidebar-active font-semibold text-sidebar-active-foreground'
      : 'font-medium text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
  );

export const SidebarNavLink = memo(function SidebarNavLink({
  item,
  collapsed,
  isRTL,
  active,
  nested = false,
  dotted = false,
  groupLabel,
  onNavigate,
}: Readonly<{
  item: SidebarNavItemData;
  collapsed: boolean;
  isRTL: boolean;
  active: boolean;
  nested?: boolean;
  dotted?: boolean;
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
      className={navLinkClassName({ collapsed, nested, active, dotted })}
      onClick={onNavigate}
      // Start the page's code download on intent, so the click finds it (mostly) loaded.
      onPointerEnter={() => preloadRouteChunk(item.path)}
      onFocus={() => preloadRouteChunk(item.path)}
    >
      {dotted ? (
        <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', active ? 'bg-sidebar-ring' : 'bg-sidebar-muted/45')} />
      ) : (
        <Icon size={collapsed ? 18 : 15} aria-hidden className={cn('flex-shrink-0', !active && 'opacity-65')} />
      )}
      {!collapsed && <span className="sidebar-nav-label min-w-0 truncate">{item.label}</span>}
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
  dotted?: boolean;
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
    <div className={cn('space-y-0.5', !isFirst && 'mt-3')}>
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
 * Expanded sections keep their disclosure controls. Standalone links such as the
 * dashboard go straight to their page.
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

  if (group.items.length === 1 && !group.dotted) {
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

  return (
    <Collapsible open={open} onOpenChange={onOpenChange} className={cn(!isFirst && 'mt-3')}>
      {/* The section header is a quiet label, not a second "selected" row: the active
          link inside it already says where you are. */}
      <CollapsibleTrigger
        type="button"
        className={cn(
          'flex h-8 min-h-11 w-full items-center gap-2 rounded-md px-3 text-start text-xs font-medium transition-colors duration-150 lg:min-h-0 pointer-coarse:min-h-11',
          'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sidebar-ring',
          !group.dotted && hasActiveChild ? 'text-sidebar-foreground' : 'text-sidebar-muted hover:text-sidebar-foreground',
        )}
      >
        {GroupIcon && !group.dotted ? <GroupIcon size={12} className="flex-shrink-0 opacity-55" /> : null}
        <span className="sidebar-nav-label min-w-0 flex-1 truncate">{group.sectionLabel}</span>
        <ChevronDown
          size={14}
          className={cn('flex-shrink-0 opacity-70 transition-transform duration-200', open && '-rotate-180')}
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden">
        <div className="mt-0.5 space-y-0.5">
          {group.items.map((item) => (
            <SidebarNavLink
              key={item.path}
              item={item}
              collapsed={false}
              isRTL={isRTL}
              active={isActive(item.path)}
              nested
              dotted={group.dotted}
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
        className="w-9 h-9 rounded-lg bg-white object-contain p-0.5 flex-shrink-0"
        width={32}
        height={32}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 bg-primary text-primary-foreground">
      <RouteMark size={22} />
    </div>
  );
}
