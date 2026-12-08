import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MobileSidebarProvider } from '@app/providers/MobileSidebarContext';
import { AppSidebarTrigger } from '@shared/components/AppSidebarTrigger';
import { OfflineIndicator } from '@shared/components/OfflineIndicator';
import { setSidebarCollapsedPreference } from '@shared/hooks/useSidebarCollapsed';

const SECTIONS_KEY = 'sidebar_nav_sections_open_v1';

/**
 * Only genuinely external things are mocked. The mobile-drawer provider and the
 * collapse-preference store are the real ones, driven through their real APIs, so the
 * open/collapsed states under test are the states the app actually produces.
 */
const { language, access } = vi.hoisted(() => ({ language: { isRTL: false, lang: 'en' as 'ar' | 'en' }, access: { orders: true, wallet: true } }));

vi.mock('@app/providers/LanguageContext', () => ({
  useLanguage: () => ({ isRTL: language.isRTL, lang: language.lang, setLang: vi.fn() }),
}));

vi.mock('@app/providers/SystemSettingsContext', () => ({
  useSystemSettings: () => ({ projectName: 'Wasla', projectSubtitle: 'Riders', settings: null }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

// Every page visible, so the assertions are about layout rather than permissions.
vi.mock('@shared/hooks/usePermissions', async () => {
  const { routesManifest, toPagePermissionKey } = await import('@app/routesManifest');
  const permissionsByPage: Record<string, { can_view: boolean }> = {};
  routesManifest.forEach((route) => {
    const key = toPagePermissionKey(route.permission);
    if (key) permissionsByPage[key] = { can_view: true };
  });
  return { usePermissionMap: () => ({ permissionsByPage: { ...permissionsByPage, orders: { can_view: access.orders }, wallet: { can_view: access.wallet } }, loading: false }) };
});

// The real chunks would import every page module; only the preload call matters here.
const { preloadRouteChunk } = vi.hoisted(() => ({ preloadRouteChunk: vi.fn() }));
vi.mock('@app/routeChunks', () => ({ preloadRouteChunk }));

const { default: AppSidebar } = await import('./AppSidebar');

/**
 * The real header trigger, not a stand-in. It is the other half of the drawer's modal
 * contract — it owns `aria-expanded`, `aria-controls` and the ref focus returns to — so
 * the pair is rendered and driven exactly as AppLayout composes them.
 */
const renderAt = (path = '/employees') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <MobileSidebarProvider>
        <AppSidebarTrigger />
        <AppSidebar />
      </MobileSidebarProvider>
    </MemoryRouter>,
  );

const menuTrigger = () => screen.getByRole('button', { name: 'toggleSidebar' });

const toggleDrawer = () => fireEvent.click(menuTrigger());

const resizeTo = (width: number) => {
  Object.defineProperty(globalThis, 'innerWidth', { value: width, configurable: true, writable: true });
  fireEvent(window, new Event('resize'));
};

/**
 * The drawer holds the page still while it is open, which is the one piece of open/closed
 * state observable from outside the component in every configuration.
 */
const drawerIsOpen = () => document.body.style.overflow === 'hidden';

const seedSections = (state: Record<string, boolean>) =>
  localStorage.setItem(SECTIONS_KEY, JSON.stringify(state));

const readSections = () => JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? '{}') as Record<string, boolean>;

/**
 * Located by tag rather than by role: the panel is a `complementary` landmark while it is
 * closed and a `dialog` once it opens as a modal drawer, and most assertions here are
 * about geometry and stacking, which hold in both states. The role change itself is
 * asserted directly in "modal semantics" below.
 */
const sidebar = () => {
  const panel = document.querySelector('aside');
  if (!panel) throw new Error('sidebar panel not rendered');
  return panel;
};

/** Tab order as the trap computes it, restricted to the panel. */
const focusablesInSidebar = () => [
  ...sidebar().querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'),
];

const pressTab = (options: { shift?: boolean } = {}) =>
  fireEvent.keyDown(document.activeElement ?? document, { key: 'Tab', shiftKey: options.shift ?? false });

/** The numeric stacking level a Tailwind class list resolves to — `z-50` or `z-[45]`. */
const zLevel = (className: string) => {
  const match = /(?:^|\s)z-(?:\[)?(\d+)(?:\])?(?:\s|$)/.exec(className);
  if (!match) throw new Error(`no z-index class in "${className}"`);
  return Number(match[1]);
};

beforeEach(() => {
  access.orders = true;
  access.wallet = true;
  localStorage.clear();
  // The store keeps an in-memory fallback for when localStorage is unavailable; reset it
  // through the real setter so no preference leaks between tests.
  setSidebarCollapsedPreference(false);
  language.isRTL = false;
  language.lang = 'en';
  document.body.style.overflow = '';
  resizeTo(1280);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.style.overflow = '';
});

describe('AppSidebar — group sections', () => {
  it('opens the group holding the active route when it was closed', () => {
    seedSections({ hr: false, finance: false });
    renderAt('/employees');

    expect(screen.getByRole('link', { name: 'Employees' })).toBeInTheDocument();
    expect(readSections().hr).toBe(true);
  });

  it('leaves other user-opened groups open when navigating', () => {
    // The regression this guards: the sidebar used to force-close every group but the
    // active one on each navigation, so a second section a user opened deliberately
    // vanished on their next click.
    seedSections({ hr: false, finance: true, operations: true });
    renderAt('/employees');

    expect(screen.getByRole('link', { name: 'Employees' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Payroll' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Orders' })).toBeInTheDocument();
  });

  it('keeps other groups open in the persisted state too', () => {
    seedSections({ hr: false, finance: true, operations: true });
    renderAt('/employees');

    const stored = readSections();
    expect(stored.hr).toBe(true);
    expect(stored.finance).toBe(true);
    expect(stored.operations).toBe(true);
  });

  it('writes nothing when the active group is already open', () => {
    seedSections({ hr: true, finance: true, operations: true, fleet: true, system: true });
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    renderAt('/employees');

    expect(setItem).not.toHaveBeenCalledWith(SECTIONS_KEY, expect.anything());
  });

  it('preserves unrelated stored keys and the existing storage format', () => {
    localStorage.setItem('some_other_app_key', 'keep-me');
    seedSections({ hr: false });
    renderAt('/employees');

    expect(localStorage.getItem('some_other_app_key')).toBe('keep-me');
    // Same key, same shape: a flat object of group key -> boolean.
    const stored = readSections();
    expect(Object.values(stored).every((value) => typeof value === 'boolean')).toBe(true);
  });
});

describe('AppSidebar — active link semantics', () => {
  it('marks the active link with aria-current="page"', () => {
    renderAt('/employees');

    expect(screen.getByRole('link', { name: 'Employees' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Payroll' })).not.toHaveAttribute('aria-current');
  });

  it('labels the sidebar and its navigation landmark from the shared i18n keys', () => {
    // `t` is the identity mock, so these are the keys the component asks for. That both
    // keys carry a real Arabic and English string is asserted in app/i18n/index.test.ts —
    // the sidebar's job is only to stop spelling the landmark names out itself.
    renderAt('/employees');

    expect(screen.getByRole('complementary', { name: 'sidebarRegion' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'mainNavigation' })).toBeInTheDocument();
  });
});

describe('AppSidebar — collapsed rail', () => {
  it('names each icon "Group — Page" instead of leaning on a native title', () => {
    // The label is not rendered on the rail, so without this the link reaches a screen
    // reader as an unnamed link. A native `title` used to cover it; a tooltip does not,
    // because it contributes a description rather than a name.
    setSidebarCollapsedPreference(true);
    renderAt('/employees');

    const link = screen.getByRole('link', { name: 'Human Resources — Employees' });
    expect(link).not.toHaveAttribute('title');
  });

  // The tooltip's *visibility* is not asserted anywhere here: it is react-aria's overlay,
  // and it only opens off real pointer/focus modality that jsdom does not produce
  // (mouseEnter, pointerEnter with pointerType:'mouse' and focus were all tried). Forcing
  // it would test react-aria rather than this component. The text those tooltips carry is
  // the same string asserted above, and their side/direction derive from the same `isRTL`
  // that positions the panel, which the RTL block below does assert.
  it('keeps the full label on expanded links without an override', () => {
    renderAt('/employees');

    const link = screen.getByRole('link', { name: 'Employees' });
    expect(link).not.toHaveAttribute('aria-label');
    expect(link).not.toHaveAttribute('title');
  });
});

describe('AppSidebar — direction', () => {
  it('anchors the panel to the left and slides it out leftwards in LTR', () => {
    renderAt('/employees');

    expect(sidebar().className).toContain('left-0');
    expect(sidebar().className).not.toContain('right-0');
    expect(sidebar().className).toContain('-translate-x-full');
  });

  it('anchors the panel to the right and slides it out rightwards in RTL', () => {
    language.isRTL = true;
    language.lang = 'ar';
    renderAt('/employees');

    expect(sidebar().className).toContain('right-0');
    expect(sidebar().className).not.toContain('left-0');
    // Off-canvas is the mirrored direction: positive translate, not negative.
    expect(sidebar().className).toContain('translate-x-full');
    expect(sidebar().className).not.toContain('-translate-x-full');
  });

  it('slides the panel into view in RTL once the drawer opens', () => {
    language.isRTL = true;
    language.lang = 'ar';
    renderAt('/employees');

    toggleDrawer();

    expect(sidebar().className).toContain('translate-x-0');
    expect(sidebar().className).not.toContain('translate-x-full');
  });

  it('marks the current page with the pale pill alone, no edge bar', () => {
    renderAt('/');
    const current = screen.getByRole('link', { name: 'Dashboard' });
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current).toHaveClass('bg-sidebar-active', 'text-sidebar-active-foreground');
    expect(current.querySelector('span[style]')).toBeNull();
  });

  it('edges the white rail with a hairline on the content side', () => {
    const { unmount } = renderAt('/');
    expect(sidebar()).toHaveClass('border-r');
    unmount();
    language.isRTL = true;
    language.lang = 'ar';
    renderAt('/');
    expect(sidebar()).toHaveClass('border-l');
  });

  it('carries direction onto the nav', () => {
    language.isRTL = true;
    language.lang = 'ar';
    renderAt('/employees');

    expect(screen.getByRole('navigation', { name: 'mainNavigation' })).toHaveAttribute('dir', 'rtl');
  });

  it('names collapsed rail icons in Arabic when the language is Arabic', () => {
    language.isRTL = true;
    language.lang = 'ar';
    setSidebarCollapsedPreference(true);
    renderAt('/employees');

    expect(screen.getByRole('link', { name: 'الموارد البشرية — الموظفون' })).toBeInTheDocument();
  });
});

describe('AppSidebar — stacking', () => {
  it('keeps the mobile and desktop stacking levels distinct after class merging', () => {
    // Both levels are required and they are not interchangeable: the mobile pair has to
    // clear the sticky z-40 header, and the desktop rail has to stay under the z-50
    // offline banner. `cn` runs tailwind-merge, which drops same-property classes — this
    // guards against a merge quietly collapsing the two into one level.
    renderAt('/employees');

    expect(sidebar().className).toContain('z-[45]');
    expect(sidebar().className).toContain('lg:z-30');
    expect(sidebar().className).not.toContain('z-50');
  });

  it('keeps the offline banner above the open drawer', () => {
    // The one cross-component half of the stacking contract, asserted as the relationship
    // rather than as literals: whatever the two levels are, the banner and its Retry
    // button have to stay reachable over a drawer that covers the rest of the screen.
    const onLine = Object.getOwnPropertyDescriptor(globalThis.navigator, 'onLine');
    Object.defineProperty(globalThis.navigator, 'onLine', { value: false, configurable: true });

    try {
      renderAt('/employees');
      toggleDrawer();
      render(<OfflineIndicator />);

      const banner = screen.getByRole('alert');
      expect(zLevel(banner.className)).toBeGreaterThan(zLevel(sidebar().className));
    } finally {
      if (onLine) Object.defineProperty(globalThis.navigator, 'onLine', onLine);
    }
  });

  it('puts the mobile scrim on the same level as the panel it dims', () => {
    renderAt('/employees');
    toggleDrawer();

    const scrim = document.querySelector('[aria-hidden="true"].fixed.inset-0');
    expect(scrim).not.toBeNull();
    expect(scrim?.className).toContain('z-[45]');
    // The panel is rendered after the scrim, so equal levels leave it on top.
    expect(sidebar().compareDocumentPosition(scrim as Node) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });
});

describe('AppSidebar — desktop-to-mobile transition', () => {
  it('opens as a full drawer even when the desktop rail was left collapsed', () => {
    // Desktop: the user collapses the rail to icons.
    setSidebarCollapsedPreference(true);
    renderAt('/employees');
    expect(screen.getByRole('link', { name: 'Human Resources — Employees' })).toBeInTheDocument();

    // The window narrows to a phone, and they tap the hamburger.
    resizeTo(375);
    toggleDrawer();

    // The drawer must ignore the desktop preference: labels back, close control present.
    expect(screen.getByRole('link', { name: 'Employees' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'close' })).toBeInTheDocument();
    expect(drawerIsOpen()).toBe(true);
  });

  it('returns to the collapsed rail when the drawer closes again', () => {
    setSidebarCollapsedPreference(true);
    renderAt('/employees');
    resizeTo(375);
    toggleDrawer();

    fireEvent.click(screen.getByRole('button', { name: 'close' }));

    expect(screen.getByRole('link', { name: 'Human Resources — Employees' })).toBeInTheDocument();
    expect(drawerIsOpen()).toBe(false);
  });

  it('dismisses the drawer when the viewport widens back to desktop', () => {
    renderAt('/employees');
    resizeTo(375);
    toggleDrawer();
    expect(drawerIsOpen()).toBe(true);

    resizeTo(1280);

    expect(drawerIsOpen()).toBe(false);
  });
});

describe('AppSidebar — mobile drawer dismissal', () => {
  it('closes on Escape while open', () => {
    renderAt('/employees');
    toggleDrawer();
    expect(drawerIsOpen()).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(drawerIsOpen()).toBe(false);
  });

  it('ignores Escape while closed', () => {
    setSidebarCollapsedPreference(true);
    renderAt('/employees');

    fireEvent.keyDown(document, { key: 'Escape' });

    // Still the collapsed rail, never opened, nothing thrown.
    expect(screen.getByRole('link', { name: 'Human Resources — Employees' })).toBeInTheDocument();
  });

  it('closes when a navigation link is chosen', () => {
    renderAt('/employees');
    toggleDrawer();

    // The link for the page already showing: the route does not change, so this isolates
    // the link's own close wiring from the provider's close-on-route-change.
    fireEvent.click(screen.getByRole('link', { name: 'Employees' }));

    expect(drawerIsOpen()).toBe(false);
  });

  it('closes when the brand link is chosen', () => {
    renderAt('/employees');
    toggleDrawer();

    fireEvent.click(screen.getByRole('link', { name: /Wasla/ }));

    expect(drawerIsOpen()).toBe(false);
  });
});

describe('AppSidebarTrigger — menu button state', () => {
  it('opens the drawer', () => {
    renderAt('/employees');
    expect(drawerIsOpen()).toBe(false);

    toggleDrawer();

    expect(drawerIsOpen()).toBe(true);
  });

  it('reports the drawer state through aria-expanded rather than its own copy of it', () => {
    renderAt('/employees');
    expect(menuTrigger()).toHaveAttribute('aria-expanded', 'false');

    toggleDrawer();
    expect(menuTrigger()).toHaveAttribute('aria-expanded', 'true');

    // Closed by something other than the button — the state has to follow the drawer,
    // not the last click on the trigger.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(menuTrigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('points aria-controls at the element that actually opens', () => {
    renderAt('/employees');

    const controls = menuTrigger().getAttribute('aria-controls');
    expect(controls).toBeTruthy();
    expect(document.getElementById(controls as string)).toBe(sidebar());
  });
});

describe('AppSidebar — modal semantics', () => {
  it('is a complementary landmark while closed', () => {
    renderAt('/employees');

    expect(sidebar()).not.toHaveAttribute('role');
    expect(sidebar()).not.toHaveAttribute('aria-modal');
  });

  it('claims dialog semantics only once it behaves as a modal', () => {
    renderAt('/employees');
    toggleDrawer();

    expect(sidebar()).toHaveAttribute('role', 'dialog');
    expect(sidebar()).toHaveAttribute('aria-modal', 'true');
    // A dialog needs a name; the landmark label doubles as it.
    expect(screen.getByRole('dialog', { name: 'sidebarRegion' })).toBe(sidebar());
  });

  it('drops the modal claim again when the drawer closes', () => {
    renderAt('/employees');
    toggleDrawer();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(sidebar()).not.toHaveAttribute('aria-modal');
  });
});

describe('AppSidebar — focus trap', () => {
  it('moves focus into the drawer on open', () => {
    renderAt('/employees');
    menuTrigger().focus();

    toggleDrawer();

    expect(sidebar().contains(document.activeElement)).toBe(true);
  });

  it('leaves focus alone while the drawer is closed', () => {
    renderAt('/employees');
    menuTrigger().focus();

    expect(document.activeElement).toBe(menuTrigger());
  });

  it('wraps Tab from the last control back to the first instead of leaving the drawer', () => {
    renderAt('/employees');
    toggleDrawer();

    const focusables = focusablesInSidebar();
    const last = focusables.at(-1) as HTMLElement;
    last.focus();
    expect(document.activeElement).toBe(last);

    pressTab();

    expect(sidebar().contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(focusables[0]);
  });

  it('wraps Shift+Tab from the first control back to the last instead of leaving the drawer', () => {
    renderAt('/employees');
    toggleDrawer();

    const focusables = focusablesInSidebar();
    focusables[0].focus();

    pressTab({ shift: true });

    expect(sidebar().contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(focusables.at(-1));
  });

  it('pulls focus back in if it has escaped to the page behind', () => {
    renderAt('/employees');
    toggleDrawer();

    // The header trigger stands in for everything outside the drawer.
    menuTrigger().focus();
    pressTab();

    expect(sidebar().contains(document.activeElement)).toBe(true);
  });

  it('stops trapping Tab once the drawer is closed', () => {
    renderAt('/employees');
    toggleDrawer();
    fireEvent.keyDown(document, { key: 'Escape' });

    menuTrigger().focus();
    pressTab();

    // No preventDefault, no forced move: the browser's own tab order takes over again.
    expect(document.activeElement).toBe(menuTrigger());
  });
});

describe('AppSidebar — focus restoration', () => {
  it('returns focus to the menu trigger when Escape closes the drawer', () => {
    renderAt('/employees');
    toggleDrawer();
    expect(sidebar().contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(document.activeElement).toBe(menuTrigger());
  });

  it('returns focus to the menu trigger when the drawer’s own close button is used', () => {
    renderAt('/employees');
    toggleDrawer();

    fireEvent.click(screen.getByRole('button', { name: 'close' }));

    expect(document.activeElement).toBe(menuTrigger());
  });

  it('returns focus to the menu trigger when the backdrop is clicked', () => {
    renderAt('/employees');
    toggleDrawer();

    const scrim = document.querySelector('[aria-hidden="true"].fixed.inset-0');
    fireEvent.click(scrim as Element);

    expect(drawerIsOpen()).toBe(false);
    expect(document.activeElement).toBe(menuTrigger());
  });

  it('returns focus to the menu trigger when a navigation link closes the drawer', () => {
    renderAt('/employees');
    toggleDrawer();

    fireEvent.click(screen.getByRole('link', { name: 'Employees' }));

    expect(drawerIsOpen()).toBe(false);
    expect(document.activeElement).toBe(menuTrigger());
  });

  it('does not steal focus that something outside the drawer already took', () => {
    renderAt('/employees');
    toggleDrawer();

    // Focus has left the drawer by some other route; closing must not yank it back.
    (document.activeElement as HTMLElement).blur();
    expect(sidebar().contains(document.activeElement)).toBe(false);
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(document.activeElement).not.toBe(menuTrigger());
  });

  it('releases focus safely when the viewport widens back to desktop', () => {
    renderAt('/employees');
    resizeTo(375);
    toggleDrawer();
    expect(sidebar().contains(document.activeElement)).toBe(true);

    resizeTo(1280);

    expect(drawerIsOpen()).toBe(false);
    expect(sidebar()).not.toHaveAttribute('aria-modal');
    expect(document.activeElement).toBe(menuTrigger());
  });
});

describe('AppSidebar — focus trap direction', () => {
  const wrapsInBothDirections = () => {
    toggleDrawer();
    const focusables = focusablesInSidebar();

    (focusables.at(-1) as HTMLElement).focus();
    pressTab();
    expect(document.activeElement).toBe(focusables[0]);

    pressTab({ shift: true });
    expect(document.activeElement).toBe(focusables.at(-1));
  };

  it('traps focus in LTR', () => {
    renderAt('/employees');
    expect(sidebar().className).toContain('left-0');

    wrapsInBothDirections();
  });

  it('traps focus in RTL', () => {
    // Direction mirrors which edge the drawer flies in from; the tab cycle itself is DOM
    // order and must be identical in both.
    language.isRTL = true;
    language.lang = 'ar';
    renderAt('/employees');
    expect(sidebar().className).toContain('right-0');

    wrapsInBothDirections();
  });
});

describe('AppSidebar — page scroll lock', () => {
  it('locks scrolling while open and restores exactly what was there before', () => {
    // Not '' — a real page may already carry an inline overflow, and the drawer must give
    // back that value rather than blanking it and deferring to the stylesheet.
    document.body.style.overflow = 'auto';
    renderAt('/employees');

    toggleDrawer();
    expect(document.body.style.overflow).toBe('hidden');

    toggleDrawer();
    expect(document.body.style.overflow).toBe('auto');
  });

  it('restores the previous value on unmount as well', () => {
    document.body.style.overflow = 'auto';
    const { unmount } = renderAt('/employees');
    toggleDrawer();
    expect(document.body.style.overflow).toBe('hidden');

    unmount();

    expect(document.body.style.overflow).toBe('auto');
  });

  it('leaves scrolling alone when the drawer is never opened', () => {
    document.body.style.overflow = 'auto';
    renderAt('/employees');

    expect(document.body.style.overflow).toBe('auto');
  });
});

describe('AppSidebar — page code preloading', () => {
  it('starts downloading a page when its link is hovered or focused', () => {
    renderAt('/employees');
    preloadRouteChunk.mockClear();

    fireEvent.pointerEnter(screen.getByRole('link', { name: 'Payroll' }));
    expect(preloadRouteChunk).toHaveBeenLastCalledWith('/salaries');

    fireEvent.focus(screen.getByRole('link', { name: 'Employees' }));
    expect(preloadRouteChunk).toHaveBeenLastCalledWith('/employees');
  });
});

describe('AppSidebar — wallet access', () => {
  it.each([true, false])('exposes the wallet-only route exactly when permitted (%s)', (allowed) => {
    access.orders = false;
    access.wallet = allowed;
    renderAt('/orders?tab=wallet');
    const wallet = document.querySelector('a[href="/orders?tab=wallet"]');
    if (allowed) expect(wallet).toBeInTheDocument();
    else expect(wallet).toBeNull();
    expect(document.querySelector('a[href="/orders"]')).toBeNull();
  });
});
