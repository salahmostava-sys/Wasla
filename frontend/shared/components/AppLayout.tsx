import { ReactNode, useState, type CSSProperties } from 'react';
import AppSidebar from './AppSidebar';
import ErrorBoundary from './ErrorBoundary';
import { useLanguage } from '@app/providers/LanguageContext';
import { useSystemSettings } from '@app/providers/SystemSettingsContext';
import { MobileSidebarProvider } from '@app/providers/MobileSidebarContext';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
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
const SIDEBAR_WIDTH_EXPANDED = '260px';
const SIDEBAR_WIDTH_COLLAPSED = '64px';

const AppLayoutInner = ({ children }: Readonly<AppLayoutProps>) => {
  const { isRTL, lang } = useLanguage();
  const { projectName, projectSubtitle, settings } = useSystemSettings();
  const { t } = useTranslation();
  const location = useLocation();
  const sidebarCollapsed = useSidebarCollapsed();
  const { pageKey, pageTitle, isDashboardRoute } = useAppRouteFrame(
    location.pathname,
    lang,
    projectName,
    t('dashboard'),
  );

  const Sep = isRTL ? ChevronLeft : ChevronRight;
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

        {/* ── Application header ───────────────────────────── */}
        <header
          className="min-h-[60px] lg:min-h-[62px] flex flex-wrap lg:flex-nowrap items-center gap-2 sm:gap-3 px-3 sm:px-4 lg:px-5 py-2 sticky top-0 z-40 bg-card/95 backdrop-blur-md shadow-sm border-b border-border/70"
        >

          {/* Mobile brand + sidebar toggle (avoid desktop logo duplication with sidebar) */}
          <div className="lg:hidden flex items-center gap-2.5 shrink-0">
            <AppSidebarTrigger />

            <Link
              to="/"
              className="flex items-center gap-2.5 min-w-0 rounded-xl py-1 ps-1 -ms-1 hover:opacity-90 transition-opacity"
              title={projectSubtitle || projectName}
            >
              <MobileLogo
                logoSrc={brandLogoSrc(settings?.logo_url, settings?.updated_at)}
                projectName={projectName}
              />
              <div className="hidden sm:flex flex-col min-w-0 text-start leading-tight">
                <span className="font-bold text-foreground text-sm sm:text-base truncate max-w-[9rem] sm:max-w-[14rem]">
                  {projectName}
                </span>
                {projectSubtitle ? (
                  <span className="text-xs text-muted-foreground truncate max-w-[9rem] sm:max-w-[14rem]">
                    {projectSubtitle}
                  </span>
                ) : null}
              </div>
            </Link>
          </div>

          {/* مسار الصفحة + بحث */}
          <div className="order-4 lg:order-none w-auto flex-1 flex items-center justify-center gap-2 lg:gap-3 min-w-0 basis-40 lg:basis-auto px-0 lg:px-2 pt-1 lg:pt-0 pb-1 lg:pb-0">
            {/*
              A `nav`, not a `div`: `aria-label` on a plain generic element is dropped by
              screen readers, so this trail was labelled only in the markup. As a landmark
              the name is exposed, and it no longer competes with the sidebar's navigation
              landmark for the unnamed slot.
            */}
            <nav
              className="hidden lg:flex h-9 items-center gap-1.5 text-xs min-w-0 max-w-[220px] lg:max-w-[260px] px-3 rounded-xl bg-muted border border-border/50 shrink-0"
              style={{ color: 'var(--ds-on-surface-variant)' }}
              aria-label={t('currentPagePath')}
            >
              {isDashboardRoute ? null : (
                <>
                  <Link
                    to="/"
                    className="truncate opacity-80 hover:opacity-100 hover:text-foreground transition-colors shrink-0"
                  >
                    {t('dashboard')}
                  </Link>
                  <Sep size={11} className="opacity-40 flex-shrink-0" aria-hidden />
                </>
              )}
              <span className="font-semibold truncate" style={{ color: 'var(--ds-on-surface)' }}>
                {pageTitle}
              </span>
            </nav>
            <div className="w-full max-w-xl lg:max-w-2xl mx-auto flex-1 min-w-0">
              <GlobalSearch />
            </div>
          </div>

          {/* إشعارات + المتواجدون + ثيم + مستخدم */}
          <div className="contents lg:flex lg:items-center lg:gap-2 lg:min-w-0 lg:shrink-0">
            <div className="hidden lg:flex items-center me-2">
              <GlobalPresenceAvatars />
            </div>

            {/*
              Visible at every width. The global month drives every module's data,
              so hiding it below `sm` left mobile users with no way to leave the
              current month; the picker abbreviates its own label instead.
            */}
            {/*
              Below `lg` the month picker and the search share one row under the logo
              row (the break below forces it). Stacked on separate rows they took about
              a fifth of a phone screen before any page content.
            */}
            <div className="order-2 basis-full h-0 lg:hidden" aria-hidden />
            <div className="order-3 flex min-w-0 shrink-0 justify-center pt-1 lg:pt-0 lg:order-none lg:w-auto lg:shrink">
              <GlobalMonthPicker />
            </div>
            <div className="ms-auto flex min-w-0 items-center gap-1.5 sm:gap-2 lg:ms-0">
              <NotificationCenter />

              <ThemeToggle />
              <LanguageToggle />

              <AppUserMenu />
            </div>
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
        className="h-10 w-10 sm:h-11 sm:w-11 object-cover border-2 border-border/80 bg-card shadow-sm shrink-0 rounded-2xl"
        width={44}
        height={44}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <div className="h-10 w-10 sm:h-11 sm:w-11 rounded-full flex items-center justify-center shrink-0 border-2 border-border/80 shadow-sm bg-primary text-primary-foreground">
      <Sparkles size={20} aria-hidden />
    </div>
  );
}

export default AppLayout;
