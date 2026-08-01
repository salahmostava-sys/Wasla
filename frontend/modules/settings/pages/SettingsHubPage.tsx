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
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@shared/components/ui/button';
import {
  Building2,
  ChevronLeft,
  ChevronRight,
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

type TabKey = 'general' | 'company' | 'schemes' | 'payslip' | 'users' | 'activity' | 'profile' | 'telegram';

type Tab = {
  key: TabKey;
  labelAr: string;
  labelEn: string;
  icon: ElementType;
  group: 'organization' | 'finance' | 'access';
};

type TabModule = {
  default: ComponentType;
};

const TABS: Tab[] = [
  { key: 'general', labelAr: 'إعدادات النظام', labelEn: 'System Settings', icon: Settings2, group: 'organization' },
  { key: 'company', labelAr: 'بيانات المنشأة', labelEn: 'Organization Info', icon: Building2, group: 'organization' },
  { key: 'telegram', labelAr: 'تكامل التليجرام', labelEn: 'Telegram Integration', icon: Bot, group: 'organization' },
  { key: 'schemes', labelAr: 'مخططات الرواتب', labelEn: 'Salary Schemes', icon: Wallet, group: 'finance' },
  { key: 'payslip', labelAr: 'تخصيص كشف الراتب', labelEn: 'Payslip Template', icon: FileText, group: 'finance' },
  { key: 'users', labelAr: 'المستخدمون والصلاحيات', labelEn: 'Users & Permissions', icon: Users, group: 'access' },
  { key: 'activity', labelAr: 'سجل النشاطات', labelEn: 'Activity Log', icon: History, group: 'access' },
  { key: 'profile', labelAr: 'الملف الشخصي', labelEn: 'My Profile', icon: User, group: 'access' },
];

const SETTINGS_GROUPS = [
  { key: 'organization', ar: 'المنشأة والتكاملات', en: 'Organization & Integrations' },
  { key: 'finance', ar: 'الرواتب والمالية', en: 'Payroll & Finance' },
  { key: 'access', ar: 'الحسابات والرقابة', en: 'Accounts & Governance' },
] as const;

const TAB_TITLES: Record<TabKey, { ar: string; en: string }> = {
  general: { ar: 'إعدادات النظام', en: 'System Settings' },
  company: { ar: 'بيانات المنشأة', en: 'Organization Info' },
  telegram: { ar: 'تكامل إشعارات التليجرام', en: 'Telegram Integration' },
  schemes: { ar: 'مخططات الرواتب', en: 'Salary Schemes' },
  payslip: { ar: 'تخصيص كشف الراتب', en: 'Payslip Template' },
  users: { ar: 'المستخدمون والصلاحيات', en: 'Users & Permissions' },
  activity: { ar: 'سجل النشاطات', en: 'Activity Log' },
  profile: { ar: 'الملف الشخصي', en: 'My Profile' },
};

const TAB_SHELL_MAX_WIDTH: Record<TabKey, string> = {
  profile: '860px',
  company: '960px',
  general: '1200px',
  telegram: '1200px',
  schemes: '1600px',
  payslip: '1600px',
  users: '1600px',
  activity: '1600px',
};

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
    <div className="space-y-5 animate-pulse">
      <div className="h-7 w-56 rounded-xl bg-muted/40" />
      <div className="h-4 w-80 max-w-full rounded-lg bg-muted/30" />
      <div className="-2xl border border-border/50 bg-card p-5 space-y-4 rounded-2xl">
        <div className="h-4 w-32 rounded bg-muted/40" />
        {SECTION_SKELETON_KEYS.map((key) => (
          <div key={key} className="h-11 rounded-xl bg-muted/40" />
        ))}
      </div>
      <div className="-2xl border border-border/50 bg-card p-5 space-y-4 rounded-2xl">
        <div className="h-4 w-40 rounded bg-muted/40" />
        <div className="h-32 rounded-xl bg-muted/30" />
      </div>
    </div>
  );
}

export default function SettingsHub() {
  const { isRTL } = useLanguage();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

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
  const SeparatorIcon = isRTL ? ChevronLeft : ChevronRight;
  const ActiveContent = tabComponents[active];

  return (
    <div className="flex flex-col gap-0 animate-fade-in" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="mb-5">
        <div className="flex items-center gap-1 text-xs mb-1" style={{ color: 'var(--ds-on-surface-variant)' }}>
          <span>{isRTL ? 'الإعدادات' : 'Settings'}</span>
          <SeparatorIcon size={12} className="opacity-40" />
          <span className="font-semibold" style={{ color: 'var(--ds-on-surface)' }}>
            {isRTL ? title.ar : title.en}
          </span>
        </div>

        <h1 className="text-2xl font-bold" style={{ color: 'var(--ds-on-surface)' }}>
          {isRTL ? 'إعدادات النظام المتقدمة' : 'Advanced System Settings'}
        </h1>

        <p className="text-sm mt-1" style={{ color: 'var(--ds-on-surface-variant)' }}>
          {isRTL
            ? 'تحكم في هوية مؤسستك، صلاحيات الموظفين، وبوابات الربح من مكان واحد.'
            : 'Control your organization identity, employee permissions, and integrations from one place.'}
        </p>
      </div>

      <div className="mb-3 w-full md:hidden">
        <Select value={active} onValueChange={(selectedTab) => switchTab(selectedTab as TabKey)}>
          <SelectTrigger className="h-11 w-full text-start font-semibold" aria-label={isRTL ? 'اختر قسم الإعدادات' : 'Choose settings section'}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TABS.map((tab) => (
              <SelectItem key={tab.key} value={tab.key}>
                {isRTL ? tab.labelAr : tab.labelEn}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div
        data-settings-shell={active}
        className="mx-auto grid w-full grid-cols-1 overflow-hidden rounded-2xl md:grid-cols-[220px_minmax(0,1fr)]"
        style={{ boxShadow: 'var(--shadow-card)', maxWidth: TAB_SHELL_MAX_WIDTH[active] }}
      >
        <aside
          className={cn(
            'hidden min-w-0 flex-col px-3 py-4 md:flex',
            isRTL ? 'border-l' : 'border-r',
          )}
          style={{
            background: 'var(--ds-surface-low)',
            borderColor: 'var(--ds-surface-container)',
          }}
        >
          <p
            className="text-[10px] font-semibold uppercase tracking-widest px-3 mb-3"
            style={{ color: 'var(--ds-on-surface-variant)' }}
          >
            {isRTL ? 'الأقسام' : 'Sections'}
          </p>

          <nav className="flex-1 space-y-4" aria-label={isRTL ? 'أقسام الإعدادات' : 'Settings sections'}>
            {SETTINGS_GROUPS.map((group) => (
              <div key={group.key} className="space-y-1">
                <p className="px-3 text-[10px] font-semibold text-muted-foreground">
                  {isRTL ? group.ar : group.en}
                </p>
                {TABS.filter((tab) => tab.group === group.key).map((tab) => {
                  const isActive = active === tab.key;

                  return (
                <Button variant="ghost"
                  key={tab.key}
                  type="button"
                  onClick={() => switchTab(tab.key)}
                  onFocus={() => prefetchTab(tab.key)}
                  onMouseEnter={() => prefetchTab(tab.key)}
                  onTouchStart={() => prefetchTab(tab.key)}
                  className="w-full min-h-11 flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-[background-color,color,box-shadow] duration-150 text-start"
                  style={
                    isActive
                      ? {
                          background: '#1f54ad',
                          color: '#ffffff',
                          fontWeight: 600,
                          boxShadow: '0 4px 12px rgba(38,66,230,0.20)',
                        }
                      : { color: 'var(--ds-on-surface-variant)', fontWeight: 400 }
                  }
                  onMouseOver={(event) => {
                    if (isActive) return;
                    event.currentTarget.style.background = 'var(--ds-surface-container)';
                    event.currentTarget.style.color = 'var(--ds-on-surface)';
                  }}
                  onMouseLeave={(event) => {
                    if (isActive) return;
                    event.currentTarget.style.background = 'transparent';
                    event.currentTarget.style.color = 'var(--ds-on-surface-variant)';
                  }}
                >
                  <tab.icon size={16} className="flex-shrink-0" />
                  <span className="truncate">{isRTL ? tab.labelAr : tab.labelEn}</span>
                </Button>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="pt-4 px-3" style={{ borderTop: '1px solid var(--ds-surface-container)' }}>
            <p className="text-[11px] font-semibold mb-1" style={{ color: 'var(--ds-on-surface-variant)' }}>
              {isRTL ? 'المساعدة' : 'Help'}
            </p>
            <Button variant="ghost"
              type="button"
              className="text-[11px] flex items-center gap-1 hover:underline bg-transparent p-0"
              style={{ color: 'var(--ds-primary)' }}
            >
              {isRTL ? '? وثائق المساعدة' : '? Help Docs'}
            </Button>
          </div>
        </aside>

        <main
          className="min-w-0 p-4 md:p-5 lg:p-6"
          style={{ background: 'var(--ds-surface-lowest)' }}
        >
          <Suspense fallback={<SettingsContentFallback />}>
            <ActiveContent />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
