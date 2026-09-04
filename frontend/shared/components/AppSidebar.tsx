import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard, Users, Clock, Package, Wallet, CreditCard,
  Bike, FileDown, Bell, Smartphone,
  Fuel, Settings2, X, FileWarning,
  Layers, ChevronsLeft, ChevronsRight, ShieldCheck, Sparkles, Wrench,
  ChevronDown, Activity, Car, CalendarDays
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@shared/components/ui/collapsible';
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared/components/ui/tooltip';
import { useLanguage } from '@app/providers/LanguageContext';
import { useSystemSettings } from '@app/providers/SystemSettingsContext';
import { useMobileSidebar } from '@app/providers/MobileSidebarContext';
import { cn } from '@shared/lib/utils';
import { brandLogoSrc } from '@shared/lib/brandLogo';
import {
  getRouteTitle,
  routeGroupTitleAr,
  routeGroupTitleEn,
  routesManifest,
  toPagePermissionKey,
  type RouteGroup,
} from '@app/routesManifest';
import { Button } from '@shared/components/ui/button';
import {
  setSidebarCollapsedPreference,
  useSidebarCollapsed,
} from '@shared/hooks/useSidebarCollapsed';

const SIDEBAR_SECTIONS_STORAGE_KEY = 'sidebar_nav_sections_open_v1';

function loadSectionOpenState(): Record<string, boolean> | null {
  try {
    const raw = localStorage.getItem(SIDEBAR_SECTIONS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, boolean>;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function persistSectionOpenState(next: Record<string, boolean>) {
  try {
    localStorage.setItem(SIDEBAR_SECTIONS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

type NavGroupForSections = { key: string; items: readonly { path: string }[] };

function mergeNewGroupsSectionDefaults(
  prev: Record<string, boolean>,
  navGroups: readonly NavGroupForSections[],
  stored: Record<string, boolean> | null,
): Record<string, boolean> {
  const next = { ...prev };
  let changed = false;
  navGroups.forEach((g) => {
    if (next[g.key] === undefined) {
      next[g.key] = stored?.[g.key] ?? true;
      changed = true;
    }
  });
  return changed ? next : prev;
}

export function ensureSectionOpenForActiveRoute(
  prev: Record<string, boolean>,
  navGroups: readonly NavGroupForSections[],
  isActive: (path: string) => boolean,
): Record<string, boolean> {
  const activeGroup = navGroups.find((group) => group.items.some((item) => isActive(item.path)));
  if (!activeGroup || prev[activeGroup.key] === true) return prev;

  const next = { ...prev, [activeGroup.key]: true };
  persistSectionOpenState(next);
  return next;
}
import { usePermissionMap } from '@shared/hooks/usePermissions';

const iconByRouteId: Record<string, ComponentType<{ size?: string | number; className?: string }>> = {
  dashboard: LayoutDashboard,
  employees: Users,
  attendance: Clock,
  leaves: CalendarDays,
  alerts: Bell,
  apps: Smartphone,
  salaries: Wallet,
  wallet: Wallet,
  advances: CreditCard,
  orders: Package,
  ai_analytics: Sparkles,
  motorcycles: Bike,
  vehicle_assignment: FileDown,
  fuel: Fuel,
  maintenance: Wrench,
  violation_resolver: FileWarning,
  employee_tiers: Layers,
  platform_accounts: ShieldCheck,
  settings: Settings2,
  stitch_preview: Sparkles,
};

const groupIcons: Record<RouteGroup, ComponentType<{ size?: string | number; className?: string }>> = {
  dashboard: LayoutDashboard,
  hr: Users,
  finance: Wallet,
  operations: Activity,
  fleet: Car,
  system: Settings2,
};

type SidebarNavItemData = {
  label: string;
  icon: ComponentType<{ size?: string | number; className?: string }>;
  path: string;
};

const SidebarNavLink = memo(function SidebarNavLink({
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
  const navLink = (
    <Link
      to={item.path}
      className={cn(
        'relative flex h-11 items-center gap-2.5 px-3 rounded-lg text-sm font-medium motion-safe:transition-[background-color,color] motion-safe:duration-200 motion-safe:ease-out overflow-hidden',
        collapsed && 'justify-center px-0',
        nested && !active && 'text-sidebar-muted font-medium',
        active
          ? nested
            ? 'text-sidebar-primary font-bold'
            : 'bg-sidebar-primary text-sidebar-primary-foreground font-bold'
          : !nested && 'text-sidebar-foreground font-semibold hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
        nested && !active && 'hover:text-sidebar-primary',
      )}
      onClick={onNavigate}
    >
      {active && !nested && !collapsed && (
        <span
          className={cn(
            'absolute top-1/2 -translate-y-1/2 h-5 w-1 rounded-full',
            nested ? 'bg-sidebar-primary' : 'bg-white/80',
          )}
          style={{ [isRTL ? 'right' : 'left']: '-2px' }}
        />
      )}
      <Icon size={nested ? 15 : 16} className="flex-shrink-0" />
      {!collapsed && <span className="min-w-0 truncate">{item.label}</span>}
    </Link>
  );

  if (!collapsed) return navLink;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{navLink}</TooltipTrigger>
      <TooltipContent side={isRTL ? 'left' : 'right'} sideOffset={10} dir={isRTL ? 'rtl' : 'ltr'}>
        {groupLabel ? `${groupLabel} — ${item.label}` : item.label}
      </TooltipContent>
    </Tooltip>
  );
});

const AppSidebar = () => {
  const location = useLocation();
  const { isRTL, lang } = useLanguage();
  const { t } = useTranslation();
  const { permissionsByPage } = usePermissionMap();
  const { projectName, projectSubtitle, settings } = useSystemSettings();
  const { isOpen, close } = useMobileSidebar();
  const collapsed = useSidebarCollapsed();
  // The compact preference is desktop-only; an open mobile drawer must stay usable.
  const sidebarCollapsed = collapsed && !isOpen;

  const toggleCollapse = () => {
    setSidebarCollapsedPreference(!collapsed);
  };

  const isActive = useCallback((path: string) => {
    const [pathPart, queryPart] = path.split('?');
    if (pathPart !== location.pathname) return false;
    if (!queryPart) return true;
    const params = new URLSearchParams(queryPart);
    const locationParams = new URLSearchParams(location.search);
    for (const [key, value] of params.entries()) {
      if (locationParams.get(key) !== value) return false;
    }
    return true;
  }, [location.pathname, location.search]);

  const canViewRoute = useCallback((permission?: string) => {
    const pageKey = toPagePermissionKey(permission);
    if (!pageKey) return true;
    return permissionsByPage[pageKey]?.can_view ?? false;
  }, [permissionsByPage]);

  const navGroups = useMemo(() => {
    const groupsOrder: RouteGroup[] = [
      'dashboard',
      'hr',
      'operations',
      'finance',
      'fleet',
      'system',
    ];
    return groupsOrder.map((groupKey) => {
      const items = routesManifest
        .filter((route) => route.group === groupKey && route.sidebar)
        .filter((route) => canViewRoute(route.permission))
        .map((route) => ({
          label: getRouteTitle(route, lang),
          icon: iconByRouteId[route.id] ?? LayoutDashboard,
          path: route.path,
        }));
      return {
        key: groupKey,
        sectionLabel: lang === 'ar' ? routeGroupTitleAr[groupKey] : routeGroupTitleEn[groupKey],
        groupIcon: groupIcons[groupKey],
        items,
      };
    }).filter((group) => group.items.length > 0);
  }, [canViewRoute, lang]);

  const [sectionOpen, setSectionOpen] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSectionOpen((prev) =>
      mergeNewGroupsSectionDefaults(prev, navGroups, loadSectionOpenState()),
    );
  }, [navGroups]);

  useEffect(() => {
    setSectionOpen((prev) => ensureSectionOpenForActiveRoute(prev, navGroups, isActive));
  }, [navGroups, isActive, location.pathname, location.search]);

  const mobileTranslateClass = (
    {
      rtl: {
        true: 'translate-x-0',
        false: 'translate-x-full',
      },
      ltr: {
        true: 'translate-x-0',
        false: '-translate-x-full',
      },
    } as const
  )[isRTL ? 'rtl' : 'ltr'][isOpen ? 'true' : 'false'] as string;

  const CollapseChevronIcon = (
    {
      true: {
        rtl: ChevronsLeft,
        ltr: ChevronsRight,
      },
      false: {
        rtl: ChevronsRight,
        ltr: ChevronsLeft,
      },
    } as const
  )[collapsed ? 'true' : 'false'][isRTL ? 'rtl' : 'ltr'];

  return (
    <>
      {/* Backdrop — mobile only */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/45 z-50 lg:hidden"
          onClick={close}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          'fixed top-0 h-dvh flex flex-col z-[60]',
          'transition-[transform,width] duration-300 ease-in-out',
          sidebarCollapsed ? 'w-[min(86vw,320px)] lg:w-[64px]' : 'w-[min(86vw,320px)] lg:w-[260px]',
          mobileTranslateClass,
          isRTL ? 'right-0' : 'left-0',
          'lg:translate-x-0',
        )}
        style={{
          background: 'hsl(var(--sidebar-background))',
          boxShadow: 'none',
          borderInlineStart: isRTL ? '6px solid hsl(var(--sidebar-border))' : undefined,
          borderInlineEnd: isRTL ? undefined : '6px solid hsl(var(--sidebar-border))',
        }}
      >

        {/* ── Logo / Brand ───────────────────────────────────── */}
        <div className={cn(
          'h-[62px] flex items-center justify-between flex-shrink-0',
          sidebarCollapsed ? 'px-3 justify-center' : 'px-5',
        )}>
          <Link to="/" onClick={close} className="flex items-center gap-3 min-w-0">
            <SidebarLogo logoSrc={brandLogoSrc(settings?.logo_url, settings?.updated_at)} />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span
                  className="text-sm font-bold leading-tight block truncate text-sidebar-foreground"
                >
                  {projectName || 'شركة مهمة التوصيل'}
                </span>
                <span className="text-xs block truncate leading-tight mt-0.5 text-sidebar-muted">
                  {projectSubtitle || 'إدارة المناديب'}
                </span>
              </div>
            )}
          </Link>

          {/* Mobile close */}
          {!sidebarCollapsed && (
            <Button type="button" variant="ghost" size="icon"
              onClick={close}
              aria-label={t('close')}
              className="lg:hidden h-11 w-11 rounded-lg flex items-center justify-center transition-colors flex-shrink-0 text-sidebar-primary hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <X size={15} />
            </Button>
          )}
        </div>

        {/* ── Nav ──────────────────────────────────────────── */}
        <nav 
          dir={isRTL ? 'rtl' : 'ltr'}
          className={cn('flex-1 overflow-y-auto overscroll-contain py-2.5 space-y-0.5 custom-sidebar-scroll', sidebarCollapsed ? 'px-2' : 'px-3')}
        >

          {navGroups.map((group, groupIdx) => {
            if (sidebarCollapsed) {
              return (
                <div key={group.key} className={cn('space-y-0.5', groupIdx > 0 && 'mt-3 border-t border-sidebar-border/60 pt-2')}>
                  {group.items.map((item) => (
                    <SidebarNavLink
                      key={item.path}
                      item={item}
                      collapsed={sidebarCollapsed}
                      isRTL={isRTL}
                      active={isActive(item.path)}
                      groupLabel={group.sectionLabel}
                      onNavigate={close}
                    />
                  ))}
                </div>
              );
            }

            const isOpen = sectionOpen[group.key] ?? true;
            const hasActiveChild = group.items.some((item) => isActive(item.path));

            // مجموعة تحتوي على عنصر واحد فقط (مثل لوحة التحكم) — تُعرض مباشرةً بدون header قابل للطي
            if (group.items.length === 1) {
              return (
                <div key={group.key} className={cn(groupIdx > 0 && 'mt-1')}>
                  <SidebarNavLink
                    key={group.items[0].path}
                    item={group.items[0]}
                    collapsed={sidebarCollapsed}
                    isRTL={isRTL}
                    active={isActive(group.items[0].path)}
                    groupLabel={group.sectionLabel}
                    onNavigate={close}
                  />
                </div>
              );
            }

            return (
              <Collapsible
                key={group.key}
                open={isOpen}
                onOpenChange={(open) => {
                  setSectionOpen((s) => {
                    const n = { ...s, [group.key]: open };
                    persistSectionOpenState(n);
                    return n;
                  });
                }}
                className={cn(groupIdx > 0 && 'mt-2.5')}
              >
                <CollapsibleTrigger
                  type="button"
                  className={cn(
                    'flex h-11 w-full items-center gap-2.5 rounded-lg px-3 text-start transition-colors duration-150',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                    hasActiveChild
                      ? 'bg-sidebar-primary text-sidebar-primary-foreground'
                      : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-primary',
                  )}
                  style={{ fontWeight: 700 }}
                >
                  {group.groupIcon && <group.groupIcon size={16} className={cn(
                    'flex-shrink-0',
                    hasActiveChild ? 'text-sidebar-primary-foreground' : 'text-[var(--ds-primary)]',
                  )} />}
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {group.sectionLabel}
                  </span>
                  <ChevronDown
                    size={16}
                    className={cn(
                      'flex-shrink-0 transition-transform duration-200',
                      hasActiveChild ? 'text-sidebar-primary-foreground' : 'text-[var(--ds-primary)]',
                      isOpen && '-rotate-180',
                    )}
                    aria-hidden
                  />
                </CollapsibleTrigger>
                <CollapsibleContent className="overflow-hidden">
                  <div className={cn(
                    'mt-1.5 space-y-0.5 border-s border-sidebar-border/70 ps-2.5',
                    isRTL ? 'me-3' : 'ms-3',
                  )}>
                    {group.items.map((item) => (
                      <SidebarNavLink
                        key={item.path}
                        item={item}
                        collapsed={sidebarCollapsed}
                        isRTL={isRTL}
                        active={isActive(item.path)}
                        nested
                        groupLabel={group.sectionLabel}
                        onNavigate={close}
                      />
                    ))}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </nav>

        {/* ── Collapse toggle — desktop only ────────────────── */}
        <div
          className="hidden lg:flex px-3 py-2.5 flex-shrink-0 justify-end"
          style={{ borderTop: '1px solid hsl(var(--sidebar-border))' }}
        >
          <Button type="button" variant="ghost" size="icon"
            onClick={toggleCollapse}
            title={sidebarCollapsed ? t('expandSidebar') : t('collapseSidebar')}
            aria-label={sidebarCollapsed ? t('expandSidebar') : t('collapseSidebar')}
            className="w-11 h-11 rounded-lg flex items-center justify-center transition-colors text-sidebar-primary hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <CollapseChevronIcon size={16} />
          </Button>
        </div>

      </aside>
    </>
  );
};

function SidebarLogo({ logoSrc }: Readonly<{ logoSrc?: string }>) {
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

export default AppSidebar;
