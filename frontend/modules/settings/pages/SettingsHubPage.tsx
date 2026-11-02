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
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  FileText,
  History,
  Settings2,
  User,
  Users,
  Wallet,
} from 'lucide-react';

import { useLanguage } from '@app/providers/LanguageContext';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { cn } from '@shared/lib/utils';
import { usePermissions } from '@shared/hooks/usePermissions';
import { PageHeader } from '@shared/components/layout/PageScaffold';
import { Skeleton } from '@shared/components/ui/skeleton';

type TabKey = 'general' | 'company' | 'schemes' | 'payslip' | 'users' | 'activity' | 'profile';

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
  { key: 'schemes', labelAr: 'مخططات الرواتب', labelEn: 'Salary Schemes', icon: Wallet },
  { key: 'payslip', labelAr: 'تخصيص كشف الراتب', labelEn: 'Payslip Template', icon: FileText },
  { key: 'users', labelAr: 'المستخدمون والصلاحيات', labelEn: 'Users & Permissions', icon: Users },
  { key: 'activity', labelAr: 'سجل النشاطات', labelEn: 'Activity Log', icon: History },
  { key: 'profile', labelAr: 'الملف الشخصي', labelEn: 'My Profile', icon: User },
];

const TAB_TITLES: Record<TabKey, { ar: string; en: string }> = {
  general: { ar: 'إعدادات النظام', en: 'System Settings' },
  company: { ar: 'بيانات المنشأة', en: 'Organization Info' },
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
  schemes: () => import('@modules/settings/pages/SalarySchemesPage'),
  payslip: () => import('@modules/settings/components/PayslipTemplateContent'),
  users: () => import('@modules/settings/components/UsersContent'),
  activity: () => import('@modules/settings/components/ActivityLogContent'),
  profile: () => import('@modules/settings/components/ProfileSettingsContent'),
};

const tabComponents: Record<TabKey, LazyExoticComponent<ComponentType>> = {
  general: lazy(tabLoaders.general),
  company: lazy(tabLoaders.company),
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

type HubLanguage = 'ar' | 'en';

const HUB_COPY = {
  ar: {
    lang: 'ar',
    dir: 'rtl',
    settings: 'الإعدادات',
    breadcrumbLabel: 'مسار الصفحة',
    title: 'إعدادات النظام المتقدمة',
    description: 'تحكم في هوية مؤسستك، صلاحيات الموظفين، وبوابات الربح من مكان واحد.',
    chooseSection: 'اختر قسم الإعدادات',
    sections: 'أقسام الإعدادات',
    content: 'محتوى الإعدادات',
    asideBorder: 'border-l',
  },
  en: {
    lang: 'en',
    dir: 'ltr',
    settings: 'Settings',
    breadcrumbLabel: 'Current page path',
    title: 'Advanced System Settings',
    description: 'Control your organization identity, employee permissions, and integrations from one place.',
    chooseSection: 'Choose settings section',
    sections: 'Settings sections',
    content: 'Settings content',
    asideBorder: 'border-r',
  },
} as const satisfies Record<HubLanguage, { lang: HubLanguage } & Record<string, string>>;
type HubCopy = (typeof HUB_COPY)[HubLanguage];

const tabFromParam = (param: string | null): TabKey => TABS.find((tab) => tab.key === param)?.key ?? 'general';
const tabLabel = (tab: Tab, lang: HubLanguage) => (lang === 'ar' ? tab.labelAr : tab.labelEn);
/** Without the settings permission only the salary schemes tab (its own permission) shows. */
const visibleSettingsTabs = (canViewSettings: boolean) => (canViewSettings ? TABS : TABS.filter((tab) => tab.key === 'schemes'));

const prefetchTab = (key: TabKey) => {
  // Best effort: a failed prefetch just means the tab loads when it is opened.
  tabLoaders[key]().catch(() => undefined);
};

export default function SettingsHub() {
  const { isRTL } = useLanguage();
  const copy = HUB_COPY[isRTL ? 'ar' : 'en'];
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { permissions: settingsPermissions, loading: settingsLoading } = usePermissions('settings');
  const visibleTabs = visibleSettingsTabs(settingsPermissions.can_view);

  const [active, setActive] = useState<TabKey>(tabFromParam(searchParams.get('tab')));

  useEffect(() => {
    setActive(tabFromParam(searchParams.get('tab')));
  }, [searchParams]);

  const switchTab = (key: TabKey) => {
    prefetchTab(key);
    navigate(`/settings?tab=${key}`, { replace: true });
    startTransition(() => {
      setActive(key);
    });
  };

  // Telegram moved to its own page; keep old bookmarks and links working.
  if (searchParams.get('tab') === 'telegram') return <Navigate to="/telegram" replace />;
  if (settingsLoading) return <SettingsContentFallback />;

  return (
    <div className="flex flex-col gap-0" dir={copy.dir}>
      <PageHeader
        className="mb-5"
        breadcrumbs={[copy.settings, TAB_TITLES[active][copy.lang]]}
        breadcrumbLabel={copy.breadcrumbLabel}
        title={copy.title}
        description={copy.description}
      />

      <SettingsSectionSelect active={active} tabs={visibleTabs} copy={copy} onSelect={switchTab} />

      <div
        data-settings-shell={active}
        className="mx-auto grid w-full grid-cols-1 rounded-xl border border-border/60 bg-card md:grid-cols-[240px_minmax(0,1fr)]"
        style={{ maxWidth: SETTINGS_SHELL_MAX_WIDTH }}
      >
        <SettingsSidebar active={active} tabs={visibleTabs} copy={copy} />
        <SettingsContent active={active} copy={copy} />
      </div>
    </div>
  );
}

type SectionNavProps = Readonly<{ active: TabKey; tabs: readonly Tab[]; copy: HubCopy }>;

/** Below md the sidebar is hidden and a section picker takes its place. */
function SettingsSectionSelect({ active, tabs, copy, onSelect }: SectionNavProps & Readonly<{ onSelect: (key: TabKey) => void }>) {
  return (
    <div className="mb-3 w-full md:hidden">
      <Select value={active} onValueChange={(selectedTab) => onSelect(selectedTab as TabKey)}>
        <SelectTrigger className="h-11 w-full text-start font-semibold" aria-label={copy.chooseSection}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {tabs.map((tab) => (
            <SelectItem key={tab.key} value={tab.key}>
              {tabLabel(tab, copy.lang)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function SettingsSidebar({ active, tabs, copy }: SectionNavProps) {
  return (
    <aside
      className={cn(
        'hidden min-w-0 flex-col px-3 py-4 md:sticky md:top-4 md:flex md:max-h-[calc(100dvh-2rem)] md:self-start md:overflow-y-auto',
        copy.asideBorder,
      )}
      style={{
        background: 'var(--ds-surface-low)',
        borderColor: 'var(--ds-surface-container)',
      }}
    >
      <nav className="flex-1 space-y-1" aria-label={copy.sections}>
        {tabs.map((tab) => (
          <SettingsNavLink key={tab.key} tab={tab} isActive={active === tab.key} lang={copy.lang} />
        ))}
      </nav>
    </aside>
  );
}

function SettingsNavLink({ tab, isActive, lang }: Readonly<{ tab: Tab; isActive: boolean; lang: HubLanguage }>) {
  const Icon = tab.icon;
  return (
    // React Aria's "ghost" look (variant="light" color="default") renders a
    // deliberately pale neutral background — forcing bg-primary on top of
    // it via className fights the component instead of using it, and loses
    // the contrast. The active tab switches to the "default" app variant
    // (React Aria variant="solid" color="primary"), which renders solid primary
    // + white foreground by construction — no color override needed.
    <Link
      to={`/settings?tab=${tab.key}`}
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
      <Icon size={16} className="flex-shrink-0" />
      <span className="truncate">{tabLabel(tab, lang)}</span>
    </Link>
  );
}

function SettingsContent({ active, copy }: Readonly<{ active: TabKey; copy: HubCopy }>) {
  const ActiveContent = tabComponents[active];
  return (
    <section
      aria-label={copy.content}
      className="min-w-0 p-4 md:p-5 lg:p-6"
      style={{ background: 'var(--ds-surface-lowest)' }}
    >
      <Suspense fallback={<SettingsContentFallback />}>
        <ActiveContent />
      </Suspense>
    </section>
  );
}
