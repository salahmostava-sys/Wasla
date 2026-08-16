import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MobileSidebarProvider, useMobileSidebar } from '@app/providers/MobileSidebarContext';
import { setSidebarCollapsedPreference } from '@shared/hooks/useSidebarCollapsed';

const SECTIONS_KEY = 'sidebar_nav_sections_open_v1';

/**
 * Only genuinely external things are mocked. The mobile-drawer provider and the
 * collapse-preference store are the real ones, driven through their real APIs, so the
 * open/collapsed states under test are the states the app actually produces.
 */
const { language } = vi.hoisted(() => ({ language: { isRTL: false, lang: 'en' as 'ar' | 'en' } }));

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
  return { usePermissionMap: () => ({ permissionsByPage, loading: false }) };
});

const { default: AppSidebar } = await import('./AppSidebar');

/** Stands in for AppLayout's hamburger, which lives outside this component. */
function DrawerHandle() {
  const { toggle } = useMobileSidebar();
  return <button type="button" onClick={toggle}>drawer-handle</button>;
}

const renderAt = (path = '/employees') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <MobileSidebarProvider>
        <DrawerHandle />
        <AppSidebar />
      </MobileSidebarProvider>
    </MemoryRouter>,
  );

const toggleDrawer = () => fireEvent.click(screen.getByRole('button', { name: 'drawer-handle' }));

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

const sidebar = () => screen.getByRole('complementary');

beforeEach(() => {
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

  it('labels the sidebar and its navigation landmark', () => {
    renderAt('/employees');

    expect(screen.getByRole('complementary', { name: 'Sidebar' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument();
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

  it('places the active-item marker on the inline-start edge for each direction', () => {
    // Dashboard is the one single-item group, so its link is the top-level (non-nested)
    // variant that carries the marker.
    const { unmount } = renderAt('/');
    const ltrMarker = screen.getByRole('link', { name: 'Dashboard' }).querySelector('span[style]');
    expect(ltrMarker).toHaveStyle({ left: '-2px' });
    unmount();

    language.isRTL = true;
    language.lang = 'ar';
    renderAt('/');
    const rtlMarker = screen.getByRole('link', { name: 'لوحة التحكم' }).querySelector('span[style]');
    expect(rtlMarker).toHaveStyle({ right: '-2px' });
  });

  it('carries direction onto the nav and localises the landmark names', () => {
    language.isRTL = true;
    language.lang = 'ar';
    renderAt('/employees');

    expect(screen.getByRole('navigation', { name: 'التنقل الرئيسي' })).toHaveAttribute('dir', 'rtl');
    expect(screen.getByRole('complementary', { name: 'القائمة الجانبية' })).toBeInTheDocument();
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
