import { ReactNode, useState, type CSSProperties } from 'react';
import AppSidebar from './AppSidebar';
import ErrorBoundary from './ErrorBoundary';
import { useLanguage } from '@app/providers/LanguageContext';
import { useSystemSettings } from '@app/providers/SystemSettingsContext';
import { useMobileSidebar, MobileSidebarProvider } from '@app/providers/MobileSidebarContext';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { Menu, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { ThemeToggle } from '@shared/components/ThemeToggle';
import { LanguageToggle } from '@shared/components/LanguageToggle';
import NotificationCenter from '@shared/components/NotificationCenter';
import GlobalSearch from '@shared/components/GlobalSearch';
import { cn } from '@shared/lib/utils';
import { brandLogoSrc } from '@shared/lib/brandLogo';
import GlobalMonthPicker from '@shared/components/Temporal/GlobalMonthPicker';
import { GlobalPresenceAvatars } from '@shared/components/GlobalPresenceAvatars';
import { Button } from '@shared/components/ui/button';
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
  const { toggle } = useMobileSidebar();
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
      className="min-h-screen relative"
      dir={isRTL ? 'rtl' : 'ltr'}
      style={{ background: 'var(--ds-canvas)', '--app-sidebar-width': sidebarWidth } as CSSProperties}
    >
      <ErrorBoundary>
        <AppSidebar />
      </ErrorBoundary>

      <main className={cn(
        'flex flex-col transition-[margin,padding,width] duration-300',
        'h-screen overflow-hidden',
        sidebarOffsetCls
      )}>

        {/* ── Application header ───────────────────────────── */}
        <header
          className="min-h-[60px] lg:min-h-[62px] flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3 px-3 sm:px-4 lg:px-5 py-2 sticky top-0 z-40 bg-card/95 backdrop-blur-md shadow-sm border-b border-border/70"
        >

          {/* Mobile brand + sidebar toggle (avoid desktop logo duplication with sidebar) */}
          <div className="lg:hidden flex items-center gap-2.5 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggle}
              className="h-11 w-11 flex items-center justify-center border border-border/60 bg-card/80 flex-shrink-0 rounded-xl"
              style={{ color: 'var(--ds-on-surface-variant)' }}
              aria-label={t('toggleSidebar')}
            >
              <Menu size={18} />
            </Button>

            <Link
              to="/"
              className="flex items-center gap-2.5 min-w-0 rounded-xl py-1 ps-1 -ms-1 hover:opacity-90 transition-opacity"
              title={projectSubtitle || projectName}
            >
              <MobileLogo logoSrc={brandLogoSrc(settings?.logo_url, settings?.updated_at)} />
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
          <div className="order-last sm:order-none w-full sm:w-auto flex-1 flex items-center justify-center gap-2 lg:gap-3 min-w-0 basis-full sm:basis-auto px-0 sm:px-2 pt-1 sm:pt-0 pb-1 sm:pb-0">
            <div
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
            </div>
            <div className="w-full max-w-xl lg:max-w-2xl mx-auto flex-1 min-w-0">
              <GlobalSearch />
            </div>
          </div>

          {/* إشعارات + المتواجدون + ثيم + مستخدم */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0 ms-auto sm:ms-0">
            <div className="hidden sm:flex items-center me-2">
              <GlobalPresenceAvatars />
            </div>
            
            <div className="hidden sm:block">
              <GlobalMonthPicker />
            </div>
            <NotificationCenter />

            <ThemeToggle />
            <LanguageToggle />

            <AppUserMenu />
          </div>
        </header>

        {/* ── Page content ─────────────────────────────────── */}
        <div
          key={pageKey}
          className="app-content-shell flex-1 overflow-auto min-h-0 flex flex-col page-enter"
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

function MobileLogo({ logoSrc }: Readonly<{ logoSrc?: string }>) {
  const [failed, setFailed] = useState(false);
  if (logoSrc && !failed) {
    return (
      <img
        src={logoSrc}
        alt="وصلة"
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
