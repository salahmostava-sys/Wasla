import {
  Suspense,
  lazy,
  startTransition,
  useEffect,
  useState,
  type ComponentType,
  type ElementType,
  type LazyExoticComponent,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  FileText,
  History,
  Settings2,
  User,
  Users,
  Wallet,
  Bot,
} from 'lucide-react';

import { useLanguage } from '@app/providers/LanguageContext';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { cn } from '@shared/lib/utils';
import { usePermissions } from '@shared/hooks/usePermissions';
import { PageHeader } from '@shared/components/layout/PageScaffold';
import { Skeleton } from '@shared/components/ui/skeleton';

type TabKey = 'general' | 'company' | 'schemes' | 'payslip' | 'users' | 'activity' | 'profile' | 'telegram';

type Tab = {
  key: TabKey;
  labelAr: string;
  labelEn: string;
  icon: ElementType;
};

type TabModule = {
  default: ComponentType;
};

const TABS: Tab[] = [
  { key: 'general', labelAr: 'إعدادات النظام', labelEn: 'System Settings', icon: Settings2 },
  { key: 'company', labelAr: 'بيانات المنشأة', labelEn: 'Organization Info', icon: Building2 },
  { key: 'telegram', labelAr: 'تيليجرام', labelEn: 'Telegram', icon: Bot },
  { key: 'schemes', labelAr: 'مخططات الرواتب', labelEn: 'Salary Schemes', icon: Wallet },
  { key: 'payslip', labelAr: 'تخصيص كشف الراتب', labelEn: 'Payslip Template', icon: FileText },
  { key: 'users', labelAr: 'المستخدمون والصلاحيات', labelEn: 'Users & Permissions', icon: Users },
  { key: 'activity', labelAr: 'سجل النشاطات', labelEn: 'Activity Log', icon: History },
  { key: 'profile', labelAr: 'الملف الشخصي', labelEn: 'My Profile', icon: User },
];

const TAB_TITLES: Record<TabKey, { ar: string; en: string }> = {
  general: { ar: 'إعدادات النظام', en: 'System Settings' },
  company: { ar: 'بيانات المنشأة', en: 'Organization Info' },
  telegram: { ar: 'تيليجرام', en: 'Telegram' },
  schemes: { ar: 'مخططات الرواتب', en: 'Salary Schemes' },
  payslip: { ar: 'تخصيص كشف الراتب', en: 'Payslip Template' },
  users: { ar: 'المستخدمون والصلاحيات', en: 'Users & Permissions' },
  activity: { ar: 'سجل النشاطات', en: 'Activity Log' },
  profile: { ar: 'الملف الشخصي', en: 'My Profile' },
};

const SETTINGS_SHELL_MAX_WIDTH = '1600px';

const tabLoaders: Record<TabKey, () => Promise<TabModule>> = {
  general: () => import('@modules/settings/components/GeneralSettingsContent'),
  company: () => import('@modules/settings/components/CompanySettingsContent'),
  telegram: () => import('@modules/settings/components/TelegramSettingsContent'),
  schemes: () => import('@modules/settings/pages/SalarySchemesPage'),
  payslip: () => import('@modules/settings/components/PayslipTemplateContent'),
  users: () => import('@modules/settings/components/UsersContent'),
  activity: () => import('@modules/settings/components/ActivityLogContent'),
  profile: () => import('@modules/settings/components/ProfileSettingsContent'),
};

const tabComponents: Record<TabKey, LazyExoticComponent<ComponentType>> = {
  general: lazy(tabLoaders.general),
  company: lazy(tabLoaders.company),
  telegram: lazy(tabLoaders.telegram),
  schemes: lazy(tabLoaders.schemes),
  payslip: lazy(tabLoaders.payslip),
  users: lazy(tabLoaders.users),
  activity: lazy(tabLoaders.activity),
  profile: lazy(tabLoaders.profile),
};

const SECTION_SKELETON_KEYS = ['sk-1', 'sk-2', 'sk-3', 'sk-4'] as const;

function SettingsContentFallback() {
  return (
    <div className="space-y-5" aria-busy="true">
      <Skeleton className="h-7 w-56 rounded-xl bg-muted/40" />
      <Skeleton className="h-4 w-80 max-w-full rounded-lg bg-muted/30" />
      <div className="border border-border/50 bg-card p-5 space-y-4 rounded-2xl">
        <Skeleton className="h-4 w-32 rounded bg-muted/40" />
        {SECTION_SKELETON_KEYS.map((key) => (
          <Skeleton key={key} className="h-11 rounded-xl bg-muted/40" />
        ))}
      </div>
      <div className="border border-border/50 bg-card p-5 space-y-4 rounded-2xl">
        <Skeleton className="h-4 w-40 rounded bg-muted/40" />
        <Skeleton className="h-32 rounded-xl bg-muted/30" />
      </div>
    </div>
  );
}

export default function SettingsHub() {
  const { isRTL } = useLanguage();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { permissions: settingsPermissions, loading: settingsLoading } = usePermissions('settings');
  const visibleTabs = settingsPermissions.can_view ? TABS : TABS.filter((tab) => tab.key === 'schemes');

  const tabParam = searchParams.get('tab') as TabKey | null;
  const validTab = TABS.find((tab) => tab.key === tabParam)?.key ?? 'general';
  const [active, setActive] = useState<TabKey>(validTab);

  useEffect(() => {
    const nextTabParam = searchParams.get('tab') as TabKey | null;
    const nextValidTab = TABS.find((tab) => tab.key === nextTabParam)?.key ?? 'general';
    setActive(nextValidTab);
  }, [searchParams]);

  const prefetchTab = (key: TabKey) => {
    tabLoaders[key]().catch(() => {});
  };

  const switchTab = (key: TabKey) => {
    prefetchTab(key);
    navigate(`/settings?tab=${key}`, { replace: true });
    startTransition(() => {
      setActive(key);
    });
  };

  const title = TAB_TITLES[active];
  const ActiveContent = tabComponents[active];

  if (settingsLoading) return <SettingsContentFallback />;

  return (
    <div className="flex flex-col gap-0 animate-fade-in" dir={isRTL ? 'rtl' : 'ltr'}>
      <PageHeader
        className="mb-5"
        breadcrumbs={[
          isRTL ? 'الإعدادات' : 'Settings',
          isRTL ? title.ar : title.en,
        ]}
        breadcrumbLabel={isRTL ? 'مسار الصفحة' : 'Current page path'}
        title={isRTL ? 'إعدادات النظام المتقدمة' : 'Advanced System Settings'}
        description={isRTL
          ? 'تحكم في هوية مؤسستك، صلاحيات الموظفين، وبوابات الربح من مكان واحد.'
          : 'Control your organization identity, employee permissions, and integrations from one place.'}
      />

      <div className="mb-3 w-full md:hidden">
        <Select value={active} onValueChange={(selectedTab) => switchTab(selectedTab as TabKey)}>
          <SelectTrigger className="h-11 w-full text-start font-semibold" aria-label={isRTL ? 'اختر قسم الإعدادات' : 'Choose settings section'}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {visibleTabs.map((tab) => (
              <SelectItem key={tab.key} value={tab.key}>
                {isRTL ? tab.labelAr : tab.labelEn}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div
        data-settings-shell={active}
        className="mx-auto grid w-full grid-cols-1 rounded-xl border border-border/60 bg-card md:grid-cols-[240px_minmax(0,1fr)]"
        style={{ maxWidth: SETTINGS_SHELL_MAX_WIDTH }}
      >
        <aside
          className={cn(
            'hidden min-w-0 flex-col px-3 py-4 md:sticky md:top-4 md:flex md:max-h-[calc(100dvh-2rem)] md:self-start md:overflow-y-auto',
            isRTL ? 'border-l' : 'border-r',
          )}
          style={{
            background: 'var(--ds-surface-low)',
            borderColor: 'var(--ds-surface-container)',
          }}
        >
          <nav className="flex-1 space-y-1" aria-label={isRTL ? 'أقسام الإعدادات' : 'Settings sections'}>
            {visibleTabs.map((tab) => {
              const isActive = active === tab.key;

              return (
                // HeroUI's "ghost" look (variant="light" color="default") renders a
                // deliberately pale neutral background — forcing bg-primary on top of
                // it via className fights the component instead of using it, and loses
                // the contrast. The active tab switches to the "default" app variant
                // (HeroUI variant="solid" color="primary"), which renders solid primary
                // + white foreground by construction — no color override needed.
                <Link
                  to={`/settings?tab=${tab.key}`}
                  key={tab.key}
                  onFocus={() => prefetchTab(tab.key)}
                  onMouseEnter={() => prefetchTab(tab.key)}
                  onTouchStart={() => prefetchTab(tab.key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'flex min-h-11 w-full items-center justify-start gap-3 rounded-lg px-3 py-2.5 text-start text-sm transition-colors duration-150',
                    isActive
                      ? 'bg-primary font-semibold text-primary-foreground'
                      : 'font-semibold text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <tab.icon size={16} className="flex-shrink-0" />
                  <span className="truncate">{isRTL ? tab.labelAr : tab.labelEn}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        <section
          aria-label={isRTL ? 'محتوى الإعدادات' : 'Settings content'}
          className="min-w-0 p-4 md:p-5 lg:p-6"
          style={{ background: 'var(--ds-surface-lowest)' }}
        >
          <Suspense fallback={<SettingsContentFallback />}>
            <ActiveContent />
          </Suspense>
        </section>
      </div>
    </div>
  );
}
