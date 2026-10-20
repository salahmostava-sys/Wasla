import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard, Users, Clock, Package, Wallet, CreditCard,
  Bike, FileDown, Bell, Smartphone,
  Fuel, Settings2, X, FileWarning,
  Layers, ChevronsLeft, ChevronsRight, ShieldCheck, Sparkles, Wrench,
  ChevronDown, Activity, Car, CalendarDays
} from 'lucide-react';
import {
  memo, useCallback, useEffect, useMemo, useRef, useState,
  type ComponentType, type RefObject,
} from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@shared/components/ui/collapsible';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@shared/components/ui/tooltip';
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

/**
 * Opens the group that contains the active route and leaves every other group alone.
 *
 * The previous version force-closed all non-active groups on each navigation and
 * persisted that, so a user who deliberately opened two sections lost the second one on
 * their next click. Open sections are user state; routing may only reveal where you
 * currently are, never fold away what you chose to open.
 *
 * Returns `prev` untouched — and writes nothing — when there is no active group or it is
 * already open, so moving between pages inside one section never hits localStorage.
 */
function ensureSectionOpenForActiveRoute(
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
import { useTl } from '@app/i18n/literals';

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

/**
 * Short enough that an icon-only rail still feels responsive, long enough not to fire on
 * a pointer merely crossing the rail. Passed per-instance rather than by changing the
 * shared adapter's 700ms default, which every other tooltip in the app relies on.
 */
const COLLAPSED_TOOLTIP_DELAY_MS = 150;

const navLinkClassName = ({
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

/**
 * The id the header's menu button points `aria-controls` at. Exported rather than typed
 * out twice: the attribute is only true if it names this exact element.
 */
export const APP_SIDEBAR_ID = 'app-sidebar';

/**
 * Tab order inside the drawer, as the browser would compute it, minus the elements that
 * are removed from it.
 *
 * Deliberately *not* filtered by visibility. `getClientRects()` and `offsetParent` are the
 * only ways to ask, and jsdom answers "invisible" for every element in the document, so a
 * visibility filter would empty this list under test while behaving differently in a real
 * browser. `focusFirstAvailable` below asks the question that actually matters — does this
 * element take focus — which needs no environment-specific guess.
 */
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusableWithin(panel: HTMLElement): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
    (element) => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true',
  );
}

/**
 * Focuses the first candidate that will actually accept focus, and reports whether any did.
 *
 * The drawer's own markup contains one control that is `display:none` at mobile widths —
 * the desktop collapse toggle — and `focus()` on a hidden element is a silent no-op that
 * leaves focus on `<body>`. Trying each candidate in turn and checking `activeElement`
 * afterwards handles that without the component having to know which of its children the
 * current breakpoint hides.
 */
function focusFirstAvailable(candidates: readonly HTMLElement[]): boolean {
  return candidates.some((candidate) => {
    candidate.focus();
    return document.activeElement === candidate;
  });
}

/**
 * The focus half of the drawer's modal contract, and the reason the panel may claim
 * `role="dialog"` / `aria-modal="true"` at all: on open focus moves into the drawer, Tab
 * and Shift+Tab cycle within it instead of reaching the page behind, and on close focus
 * returns to the control that opened it.
 *
 * Restoration prefers the header's menu button over whatever happened to be focused when
 * the drawer opened, because a pointer user may have opened it without ever focusing that
 * button — a click does not focus a `<button>` in every browser. The remembered element is
 * the fallback for the keyboard path and for the sidebar's own close control.
 *
 * Focus is only taken back if it is still inside the drawer; if something else has claimed
 * it in the meantime — a toast, a navigation — that wins.
 */
function useMobileDrawerFocusTrap(
  isOpen: boolean,
  panelRef: RefObject<HTMLElement>,
  triggerRef: RefObject<HTMLButtonElement | null> | undefined,
) {
  useEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !panel) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    // Read once here rather than in the cleanup: the header's menu button is mounted for
    // the whole life of the shell, so this is the same node either way, and the effect
    // reads its own captured value instead of a ref that could have moved on.
    const trigger = triggerRef?.current ?? null;
    if (!focusFirstAvailable(focusableWithin(panel))) panel.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;

      const candidates = focusableWithin(panel);
      const active = document.activeElement as HTMLElement | null;
      const index = active ? candidates.indexOf(active) : -1;
      // index === -1 covers focus having escaped the drawer entirely (or never entered),
      // in which case either direction has to be pulled back in.
      const leavingBackwards = event.shiftKey && index <= 0;
      const leavingForwards = !event.shiftKey && (index === -1 || index === candidates.length - 1);
      if (!leavingBackwards && !leavingForwards) return;

      event.preventDefault();
      const wrapOrder = leavingBackwards ? [...candidates].reverse() : candidates;
      if (!focusFirstAvailable(wrapOrder)) panel.focus();
    };

    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (!panel.contains(document.activeElement)) return;

      const restoreTarget = trigger?.isConnected ? trigger : previouslyFocused;
      if (restoreTarget?.isConnected) restoreTarget.focus();
    };
  }, [isOpen, panelRef, triggerRef]);
}

/**
 * The two things an open mobile drawer owes the page behind it: Escape dismisses it, and
 * that page holds still. Both are bound only while the drawer is open — Escape stays
 * available to dialogs, popovers and the global search the rest of the time.
 */
function useMobileDrawerDismissal(isOpen: boolean, close: () => void) {
  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKeyDown);

    // Restoring the previous value (usually '') hands scrolling back to the stylesheet's
    // `body { overflow-y: scroll }` instead of pinning a literal here.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, close]);
}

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

type SidebarNavGroupData = {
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
function CollapsedNavGroup({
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
function ExpandedNavGroup({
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
          className={cn('fixed inset-0 bg-black/45 lg:hidden', MOBILE_DRAWER_Z)}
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
          'transition-[transform,width] duration-300 ease-in-out',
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
