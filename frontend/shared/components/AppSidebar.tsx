import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LayoutDashboard, Users, Clock, Package, Wallet, CreditCard, Bike, FileDown, Bell, Smartphone, Fuel, Settings2, X, FileWarning, Layers, ChevronsLeft, ChevronsRight, ShieldCheck, Sparkles, Wrench, Activity, Car, CalendarDays } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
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
import { usePermissionMap } from '@shared/hooks/usePermissions';
import { useTl } from '@app/i18n/literals';
import { useMobileDrawerFocusTrap, useMobileDrawerDismissal } from '@shared/components/sidebar/useMobileDrawer';
import { loadSectionOpenState, persistSectionOpenState, mergeNewGroupsSectionDefaults, ensureSectionOpenForActiveRoute } from '@shared/components/sidebar/sidebarSectionState';
import { CollapsedNavGroup, ExpandedNavGroup, SidebarLogo } from '@shared/components/sidebar/SidebarNav';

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

/**
 * The id the header's menu button points `aria-controls` at. Exported rather than typed
 * out twice: the attribute is only true if it names this exact element.
 */
export const APP_SIDEBAR_ID = 'app-sidebar';

/**
 * Stacking, spelled out because these values are forced rather than chosen.
 *
 * Everything relevant shares the root stacking context — verified, not assumed: react-aria's
 * `[data-overlay-container]`, which wraps the whole routed tree, computes to
 * `position: static; z-index: auto` and so forms no context of its own, and neither does
 * AppLayout's `relative` root (no z-index). The participants are therefore:
 *
 *   - the app header — `sticky z-40`, rendered *after* the sidebar,
 *   - the offline banner — `fixed z-50`, rendered *before* it and outside the layout entirely.
 *
 * At equal z-index the later element in tree order paints on top, which pins the mobile
 * scrim from both sides: it must be **above 40** or the header shows through it and stays
 * clickable, and **below 50** or it buries the offline banner and its Retry button. 45 is
 * the whole of the available band. It is a local value in one component, not a new rung on
 * a shared scale, and it is not interchangeable with 40 or 50.
 *
 * The panel sits at the same level as its own scrim and paints over it by source order.
 * That comparison is safe in a way the cross-tree ones are not: the two are siblings
 * rendered by this file, ten lines apart.
 *
 * Desktop needs none of this — `<main>` is margin-offset by the rail's width, so the rail
 * and the header never overlap — so the rail drops to z-30, below the banner. That also
 * settles a defect older than this work: at z-50 the permanently-visible desktop rail
 * covered whatever strip of the offline banner ran behind it.
 */
const MOBILE_DRAWER_Z = 'z-[45]';
const DESKTOP_RAIL_Z = 'lg:z-30';

/**
 * A manifest path may carry a query (`/orders?tab=wallet`), which makes it a distinct
 * sidebar entry from its bare path. It matches when the pathname is equal and every
 * parameter it names is present with the same value; extra parameters on the location
 * are ignored.
 */
function routeMatchesLocation(path: string, pathname: string, search: string): boolean {
  const [pathPart, queryPart] = path.split('?');
  if (pathPart !== pathname) return false;
  if (!queryPart) return true;

  const locationParams = new URLSearchParams(search);
  return [...new URLSearchParams(queryPart).entries()].every(
    ([key, value]) => locationParams.get(key) === value,
  );
}

const AppSidebar = () => {
  const tl = useTl();
  const location = useLocation();
  const { isRTL, lang } = useLanguage();
  const { t } = useTranslation();
  const { permissionsByPage } = usePermissionMap();
  const { projectName, projectSubtitle, settings } = useSystemSettings();
  const { isOpen, close, triggerRef } = useMobileSidebar();
  const panelRef = useRef<HTMLElement>(null);
  const collapsedPreference = useSidebarCollapsed();
  /**
   * The compact rail is a desktop preference. An open mobile drawer must ignore it —
   * otherwise a user who collapsed the sidebar on desktop and then narrows the window
   * gets a 64px drawer with no labels and no close button. Everything the sidebar
   * *renders* keys off this; `collapsedPreference` is only the stored write path.
   */
  const collapsed = collapsedPreference && !isOpen;

  /**
   * Modal semantics are claimed only while the drawer is actually behaving as one: focus
   * is trapped inside it, Escape dismisses it, the scrim swallows pointer input and the
   * page behind is frozen. Closed — and on desktop, where the rail is a permanent part of
   * the page — it is the complementary landmark it looks like.
   *
   * One object rather than three attributes decided separately, because they are a single
   * claim and must never disagree. `tabIndex` is only a fallback target: the trap prefers
   * a real control and reaches for the panel itself only when the drawer holds none that
   * can take focus.
   */
  const modalDrawerProps = isOpen ? ({ role: 'dialog', 'aria-modal': true, tabIndex: -1 } as const) : null;

  const toggleCollapse = () => {
    setSidebarCollapsedPreference(!collapsedPreference);
  };

  useMobileDrawerDismissal(isOpen, close);
  useMobileDrawerFocusTrap(isOpen, panelRef, triggerRef);

  const isActive = useCallback(
    (path: string) => routeMatchesLocation(path, location.pathname, location.search),
    [location.pathname, location.search],
  );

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
      {/* Backdrop — mobile only. See MOBILE_DRAWER_Z for why this level and no other. */}
      {isOpen && (
        <div
          className={cn('fixed inset-0 bg-secondary/45 lg:hidden', MOBILE_DRAWER_Z)}
          onClick={close}
          aria-hidden="true"
        />
      )}

      <aside
        id={APP_SIDEBAR_ID}
        ref={panelRef}
        aria-label={t('sidebarRegion')}
        {...modalDrawerProps}
        className={cn(
          // h-dvh, not h-screen: `100vh` on mobile browsers measures past the address
          // bar, which pushed the collapse control below the fold.
          'fixed top-0 h-dvh flex flex-col',
          MOBILE_DRAWER_Z,
          DESKTOP_RAIL_Z,
          'transition-transform duration-300 ease-in-out',
          // The drawer is sized for the viewport on mobile; the 64/260px rail is a
          // desktop concern, so both widths are lg:-scoped.
          'w-[min(86vw,320px)]',
          collapsed ? 'lg:w-[64px]' : 'lg:w-[260px]',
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
          collapsed ? 'px-3 justify-center' : 'px-5',
        )}>
          <Link to="/" onClick={close} className="flex items-center gap-3 min-w-0">
            <SidebarLogo logoSrc={brandLogoSrc(settings?.logo_url, settings?.updated_at)} />
            {!collapsed && (
              <div className="min-w-0">
                <span
                  className="text-sm font-bold leading-tight block truncate text-sidebar-foreground"
                >
                  {projectName || tl('شركة مهمة التوصيل')}
                </span>
                <span className="text-xs block truncate leading-tight mt-0.5 text-sidebar-muted">
                  {projectSubtitle || tl('إدارة المناديب')}
                </span>
              </div>
            )}
          </Link>

          {/* Mobile close */}
          {!collapsed && (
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
          aria-label={t('mainNavigation')}
          // overscroll-contain stops a flick past the end of the nav from scrolling the
          // page underneath the open drawer.
          className={cn('flex-1 overflow-y-auto overscroll-contain py-2.5 space-y-0.5 custom-sidebar-scroll', collapsed ? 'px-2' : 'px-3')}
        >

          {navGroups.map((group, groupIdx) => {
            if (collapsed) {
              return (
                <CollapsedNavGroup
                  key={group.key}
                  group={group}
                  isFirst={groupIdx === 0}
                  isRTL={isRTL}
                  isActive={isActive}
                  onNavigate={close}
                />
              );
            }

            return (
              <ExpandedNavGroup
                key={group.key}
                group={group}
                isFirst={groupIdx === 0}
                isRTL={isRTL}
                isActive={isActive}
                open={sectionOpen[group.key] ?? true}
                onOpenChange={(open) => setSectionOpen((current) => {
                  const next = { ...current, [group.key]: open };
                  persistSectionOpenState(next);
                  return next;
                })}
                onNavigate={close}
              />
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
            title={collapsed ? t('expandSidebar') : t('collapseSidebar')}
            aria-label={collapsed ? t('expandSidebar') : t('collapseSidebar')}
            className="w-11 h-11 rounded-lg flex items-center justify-center transition-colors text-sidebar-primary hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <CollapseChevronIcon size={16} />
          </Button>
        </div>

      </aside>
    </>
  );
};

export default AppSidebar;
