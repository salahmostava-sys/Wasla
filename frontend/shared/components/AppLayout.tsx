import { ReactNode, useState, type CSSProperties } from 'react';
import AppSidebar from './AppSidebar';
import { ErrorBoundary } from './ErrorBoundary';
import { useLanguage } from '@app/providers/LanguageContext';
import { useSystemSettings } from '@app/providers/SystemSettingsContext';
import { MobileSidebarProvider } from '@app/providers/MobileSidebarContext';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { ThemeToggle } from '@shared/components/ThemeToggle';
import { LanguageToggle } from '@shared/components/LanguageToggle';
import NotificationCenter from '@shared/components/NotificationCenter';
import GlobalSearch from '@shared/components/GlobalSearch';
import { cn } from '@shared/lib/utils';
import { brandLogoSrc } from '@shared/lib/brandLogo';
import GlobalMonthPicker from '@shared/components/Temporal/GlobalMonthPicker';
import { GlobalPresenceAvatars } from '@shared/components/GlobalPresenceAvatars';
import { AppSidebarTrigger } from '@shared/components/AppSidebarTrigger';
import { useSidebarCollapsed } from '@shared/hooks/useSidebarCollapsed';
import { AppUserMenu } from '@shared/components/AppUserMenu';
import { useAppRouteFrame } from '@shared/hooks/useAppRouteFrame';

interface AppLayoutProps {
  children: ReactNode;
}

const SIDEBAR_WIDTH_CLASS = 'lg:mr-[var(--app-sidebar-width)]';
const SIDEBAR_WIDTH_CLASS_LTR = 'lg:ml-[var(--app-sidebar-width)]';
const SIDEBAR_WIDTH_EXPANDED = '250px';
const SIDEBAR_WIDTH_COLLAPSED = '64px';

const AppLayoutInner = ({ children }: Readonly<AppLayoutProps>) => {
  const { isRTL, lang } = useLanguage();
  const { projectName, projectSubtitle, settings } = useSystemSettings();
  const { t } = useTranslation();
  const location = useLocation();
  const sidebarCollapsed = useSidebarCollapsed();
  const { pageKey } = useAppRouteFrame(
    location.pathname,
    lang,
    projectName,
    t('dashboard'),
  );

  const sidebarOffsetCls = isRTL ? SIDEBAR_WIDTH_CLASS : SIDEBAR_WIDTH_CLASS_LTR;
  const sidebarWidth = sidebarCollapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED;

  return (
    <div
      className="min-h-dvh relative"
      dir={isRTL ? 'rtl' : 'ltr'}
      style={{ background: 'var(--ds-canvas)', '--app-sidebar-width': sidebarWidth } as CSSProperties}
    >
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-[100] focus:rounded-lg focus:bg-background focus:px-4 focus:py-2 focus:font-semibold focus:text-primary focus:shadow-lg focus:outline-hidden focus:ring-2 focus:ring-primary">
        {t('skipToContent')}
      </a>
      <ErrorBoundary>
        <AppSidebar />
      </ErrorBoundary>

      <main className={cn(
        'flex flex-col',
        // h-dvh, not h-screen — the same correction the sidebar already carries. On mobile
        // browsers `100vh` measures past the address bar, so the last rows of every page
        // sat under it and the page itself could not scroll to reach them (`main` is the
        // overflow-hidden frame; the scroller is the content div below).
        'h-dvh overflow-hidden',
        sidebarOffsetCls
      )}>

        {/* ── Application header ─────────────────────────────
            Desktop: one 56px row — search on the start side, the month and the
            utilities on the end side. Below lg: the brand row, then search and the
            month side by side, so the page starts ~110px down instead of ~220px.
            The page names itself in its own header, so no breadcrumb here. */}
        <header
          className="sticky top-0 z-40 flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-border bg-[var(--ds-canvas)] px-3 py-2 sm:px-4 lg:h-14 lg:flex-nowrap lg:px-6 lg:py-0"
        >
          <div className="flex items-center gap-2 lg:hidden">
            <AppSidebarTrigger />
            <Link
              to="/"
              className="flex min-w-0 items-center gap-2.5 rounded-lg py-1 hover:opacity-90 transition-opacity"
              aria-label={projectName}
              title={projectSubtitle || projectName}
            >
              <MobileLogo
                logoSrc={brandLogoSrc(settings?.logo_url, settings?.updated_at)}
                projectName={projectName}
              />
              <span className="hidden max-w-[12rem] truncate text-sm font-semibold text-foreground sm:block">
                {projectName}
              </span>
            </Link>
          </div>

          <div className="order-last flex w-full min-w-0 items-center gap-2 lg:order-none lg:w-auto lg:flex-1">
            <div className="min-w-0 flex-1 lg:max-w-md">
              <GlobalSearch />
            </div>
            <div className="shrink-0 lg:hidden">
              <GlobalMonthPicker />
            </div>
          </div>

          <div className="ms-auto flex min-w-0 items-center gap-1 sm:gap-1.5">
            <div className="hidden xl:flex items-center me-1">
              <GlobalPresenceAvatars />
            </div>
            <div className="hidden lg:block me-1">
              <GlobalMonthPicker />
            </div>
            <NotificationCenter />
            <ThemeToggle />
            <LanguageToggle />
            <span className="mx-1 hidden h-6 w-px bg-border lg:block" aria-hidden />
            <AppUserMenu />
          </div>
        </header>

        {/* ── Page content ─────────────────────────────────── */}
        <div
          key={pageKey}
          id="main-content"
          tabIndex={-1}
          className="app-content-shell flex-1 overflow-auto min-h-0 flex flex-col page-enter focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
          style={{ background: 'var(--ds-canvas)' }}
        >
          {children}
        </div>
      </main>
    </div>
  );
};

const AppLayout = ({ children }: Readonly<AppLayoutProps>) => (
  <MobileSidebarProvider>
    <AppLayoutInner>{children}</AppLayoutInner>
  </MobileSidebarProvider>
);

function MobileLogo({ logoSrc, projectName }: Readonly<{ logoSrc?: string; projectName: string }>) {
  const [failed, setFailed] = useState(false);
  if (logoSrc && !failed) {
    return (
      <img
        src={logoSrc}
        // Below `sm` the brand text beside this image is hidden, so the alt text is the
        // whole accessible name of the link home. It was the literal "وصلة" — the project's
        // own name, in Arabic, regardless of the tenant or the language.
        alt={projectName}
        className="h-9 w-9 object-contain border border-border bg-card shrink-0 rounded-lg"
        width={44}
        height={44}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <div className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0 bg-primary text-primary-foreground">
      <Sparkles size={20} aria-hidden />
    </div>
  );
}

export default AppLayout;
