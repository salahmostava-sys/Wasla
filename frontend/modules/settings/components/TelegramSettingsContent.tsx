import { useState, useEffect, useCallback } from 'react';
import { Bot, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Switch } from '@shared/components/ui/switch';
import { Label } from '@shared/components/ui/label';
import { Tabs, TabsContent } from '@shared/components/ui/tabs';
import { useToast } from '@shared/hooks/use-toast';
import {
  getTelegramSettings,
  updateTelegramSettings,
  DEFAULT_RIDER_TEMPLATE,
  getTelegramDashboardStats,
  type TelegramSettings,
  type TelegramDashboardStats,
} from '@services/telegramService';
import { usePermissions } from '@shared/hooks/usePermissions';
import { getErrorMessage } from '@services/serviceError';
import TelegramAudiencePanel from '@modules/settings/components/TelegramAudiencePanel';
import TelegramDashboardOverview from '@modules/settings/components/TelegramDashboardOverview';
import TelegramRequestsTable from '@modules/settings/components/TelegramRequestsTable';
import TelegramCampaignsPanel from '@modules/settings/components/TelegramCampaignsPanel';
import TelegramBotInspectorModal from '@modules/settings/components/TelegramBotInspectorModal';
import TelegramBotRolesPanel from '@modules/settings/components/TelegramBotRolesPanel';
import { useLanguage } from '@app/providers/LanguageContext';
import { withPendingRequestCount } from '@modules/settings/lib/telegramRequestStats';
import {
  TelegramExecutiveAccessPanel,
  TelegramOperationsPanel,
  TelegramRiderSimulatorPanel,
  TelegramSentHistoryPanel,
} from './TelegramControlCenterPanels';
import { useTl } from '@app/i18n/literals';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { TelegramBotSettingsTab, TelegramSettingsTabsList } from '@modules/settings/components/TelegramBotSettingsTab';

const errorText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);
const canBroadcast = (settings: TelegramSettings) => settings.bot_token_configured && settings.enabled;

/** Loads the shared settings and the dashboard stats together; either can fail alone. */
function useTelegramSettingsData() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<TelegramDashboardStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState(false);
  const [settingsError, setSettingsError] = useState(false);
  const [settings, setSettings] = useState<TelegramSettings>({
    bot_token: '',
    bot_token_configured: false,
    admin_group_id: '',
    rider_message_template: DEFAULT_RIDER_TEMPLATE,
    enabled: true,
  });

  const handlePendingCountChange = useCallback((count: number) => {
    setStats((current) => withPendingRequestCount(current, count));
  }, []);

  const fetchStats = async () => {
    setLoadingStats(true);
    try {
      const data = await getTelegramDashboardStats();
      setStats(data);
      setStatsError(false);
    } catch {
      setStatsError(true);
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.allSettled([getTelegramSettings(), getTelegramDashboardStats()])
      .then(([settingsResult, statsResult]) => {
        if (!active) return;
        if (settingsResult.status === 'fulfilled') {
          setSettings(settingsResult.value);
          setSettingsError(false);
        } else {
          setSettingsError(true);
          toast({
            title: t('telegramSettingsLoadError'),
            description: getErrorMessage(settingsResult.reason),
            variant: 'destructive',
          });
        }
        if (statsResult.status === 'fulfilled') {
          setStats(statsResult.value);
          setStatsError(false);
        } else {
          setStatsError(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [toast, t]);

  const retrySettings = async () => {
    setLoading(true);
    try {
      const loaded = await getTelegramSettings();
      setSettings(loaded);
      setSettingsError(false);
    } catch (error) {
      setSettingsError(true);
      toast({ title: t('telegramSettingsLoadError'), description: getErrorMessage(error), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  return {
    settings,
    setSettings,
    loading,
    settingsError,
    /** Saving over settings that failed to load would overwrite them with defaults. */
    saveBlocked: loading || settingsError,
    retrySettings,
    stats,
    pendingRequests: stats?.pending_rider_requests ?? 0,
    loadingStats,
    statsError,
    fetchStats,
    handlePendingCountChange,
  };
}

export default function TelegramSettingsContent() {
  const tl = useTl();
  const { toast } = useToast();
  const { isRTL } = useLanguage();
  const { permissions } = usePermissions('settings');
  const canEdit = permissions.can_edit;
  const data = useTelegramSettingsData();
  const { settings, setSettings, fetchStats } = data;

  // The bot roles land first: the whole point of the tab is that an operator should not
  // have to go looking to discover that there are three Telegram experiences.
  const [activeTab, setActiveTab] = useState<string>('bots');
  const [saving, setSaving] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const handleSave = async () => {
    if (!canEdit || data.saveBlocked) return;
    setSaving(true);
    try {
      // Tokens are saved only from the bot setup dialog (write-only `save_bot_token`),
      // never through `update_settings`.
      const updated = await updateTelegramSettings(settings);
      setSettings(updated);
      toast({
        title: tl('تم حفظ الإعدادات'),
        description: tl('تم تحديث إعدادات وقالب التليجرام بنجاح.'),
      });
      fetchStats();
    } catch (err: unknown) {
      toast({
        title: tl('خطأ في الحفظ'),
        description: errorText(err, tl('تعذر حفظ الإعدادات، يرجى المحاولة مرة أخرى.')),
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  if (data.loading) {
    return (
      <SkeletonPage label={tl('جارٍ تحميل داشبورد التليجرام...')} variant="section" />
    );
  }

  // Direction follows the app language, as every other settings tab does. The parent
  // shell already sets it from the same source; pinning this one to RTL was an override
  // that left the tab reading right-to-left while the app was in English.
  return (
    <div className="w-full space-y-5" dir={isRTL ? 'rtl' : 'ltr'}>
      <TelegramLoadAlerts
        settingsError={data.settingsError}
        statsError={data.statsError}
        onRetrySettings={data.retrySettings}
        onRetryStats={fetchStats}
      />
      <TelegramPageHeader
        enabled={settings.enabled}
        canEdit={canEdit}
        onEnabledChange={(enabled) => setSettings((prev) => ({ ...prev, enabled }))}
      />

      <TelegramBotInspectorModal open={inspectorOpen} onOpenChange={setInspectorOpen} />

      {/* Main Tabs Architecture */}
      <Tabs defaultValue="bots" value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TelegramSettingsTabsList pendingRequests={data.pendingRequests} activeTab={activeTab} onTabChange={setActiveTab} />

        {/* Bots and setup: each bot's token and connection, then the shared admin
            group, the rider message template, the rider menu and test sends. These
            were two tabs and the rider token could be entered in both. */}
        <TabsContent value="bots" className="space-y-6">
          <TelegramBotRolesPanel canEdit={canEdit} onSaved={() => data.retrySettings()} />
          <TelegramBotSettingsTab
            settings={settings}
            onSettingsChange={setSettings}
            canEdit={canEdit}
            saveBlocked={data.saveBlocked}
            saving={saving}
            onSave={handleSave}
            isRTL={isRTL}
            onStatsChanged={fetchStats}
          />
          <InspectBotButton onClick={() => setInspectorOpen(true)} />
        </TabsContent>

        <TabsContent value="overview" className="space-y-6">
          <TelegramDashboardOverview
            stats={data.stats}
            loading={data.loadingStats}
            onNavigateRequests={() => setActiveTab('requests')}
          />
        </TabsContent>

        <TabsContent value="requests" className="space-y-6">
          <TelegramRequestsTable
            canEdit={canEdit}
            onRequestResolved={fetchStats}
            onPendingCountChange={data.handlePendingCountChange}
          />
        </TabsContent>

        <TabsContent value="broadcast" className="space-y-6">
          <TelegramAudiencePanel canEdit={canEdit} canSend={canBroadcast(settings)} />
        </TabsContent>

        <TabsContent value="campaigns" className="space-y-6">
          <TelegramCampaignsPanel canEdit={canEdit} canView={permissions.can_view} />
        </TabsContent>

        <TabsContent value="history"><TelegramSentHistoryPanel canEdit={canEdit} /></TabsContent>

        {/* Operations alerts and executive access both decide who in management hears
            from which bot, so they share one tab. */}
        <TabsContent value="access" className="space-y-6">
          <TelegramOperationsPanel canEdit={canEdit} />
          <TelegramExecutiveAccessPanel canEdit={canEdit} />
        </TabsContent>

        <TabsContent value="simulator"><TelegramRiderSimulatorPanel /></TabsContent>
      </Tabs>
    </div>
  );
}

function TelegramLoadAlerts({ settingsError, statsError, onRetrySettings, onRetryStats }: Readonly<{
  settingsError: boolean;
  statsError: boolean;
  onRetrySettings: () => Promise<void>;
  onRetryStats: () => Promise<void>;
}>) {
  const { t } = useTranslation();
  return (
    <>
      {settingsError && (
        <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <span>{t('telegramSettingsLoadError')}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => onRetrySettings()}>{t('retry')}</Button>
        </div>
      )}
      {statsError && (
        <div role="alert" className="flex items-center gap-2 text-sm text-warning">
          <span>{t('telegramStatsPartialError')}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => onRetryStats()}>{t('retry')}</Button>
        </div>
      )}
    </>
  );
}

function TelegramPageTitle() {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3.5">
      <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Bot size={20} />
      </div>
      <div>
        <h1 className="page-title flex items-center gap-2">
          <span>{t('telegramPageTitle')}</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          {t('telegramPageDescription')}
        </p>
      </div>
    </div>
  );
}

function TelegramPageHeader({ enabled, canEdit, onEnabledChange }: Readonly<{
  enabled: boolean;
  canEdit: boolean;
  onEnabledChange: (enabled: boolean) => void;
}>) {
  const tl = useTl();
  return (
    <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
      <TelegramPageTitle />
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
          <Switch id="telegram-enabled" checked={enabled} onCheckedChange={onEnabledChange} disabled={!canEdit} />
          <Label htmlFor="telegram-enabled" className="text-xs font-bold cursor-pointer">
            {enabled ? tl('خدمة الإشعارات مفعّلة') : tl('الخدمة معطلة')}
          </Label>
        </div>
      </div>
    </header>
  );
}

function InspectBotButton({ onClick }: Readonly<{ onClick: () => void }>) {
  const tl = useTl();
  return (
    <div className="flex justify-end">
      <Button onClick={onClick} variant="outline" size="sm" className="gap-1.5 text-xs font-bold">
        <Search className="h-4 w-4 text-primary" aria-hidden />
        {tl('فحص واستعلام بوت')}
      </Button>
    </div>
  );
}
