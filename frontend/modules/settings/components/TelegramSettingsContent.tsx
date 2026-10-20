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
  saveTelegramBotToken,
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

export default function TelegramSettingsContent() {
  const tl = useTl();
  const { toast } = useToast();
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { permissions } = usePermissions('settings');
  const canEdit = permissions.can_edit;

  // The bot roles land first: the whole point of the tab is that an operator should not
  // have to go looking to discover that there are three Telegram experiences.
  const [activeTab, setActiveTab] = useState<string>('bots');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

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

  const handleSave = async () => {
    if (!canEdit || loading || settingsError) return;
    setSaving(true);
    try {
      // A new token is stored through the write-only `save_bot_token` action — this
      // field is the rider bot's legacy `bot_token` column — and never rides along with
      // `update_settings`. Clear it locally once stored so a retry does not resend it.
      const newBotToken = settings.bot_token.trim();
      if (newBotToken) {
        await saveTelegramBotToken('rider', newBotToken);
        setSettings((prev) => ({ ...prev, bot_token: '', bot_token_configured: true }));
      }
      const updated = await updateTelegramSettings(settings);
      setSettings(updated);
      toast({
        title: tl('تم حفظ الإعدادات'),
        description: tl('تم تحديث إعدادات وقالب التليجرام بنجاح.'),
      });
      fetchStats();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : tl('تعذر حفظ الإعدادات، يرجى المحاولة مرة أخرى.');
      toast({
        title: tl('خطأ في الحفظ'),
        description: message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };


  if (loading) {
    return (
      <SkeletonPage label={tl('جارٍ تحميل داشبورد التليجرام...')} variant="section" />
    );
  }

  // Direction follows the app language, as every other settings tab does. The parent
  // shell already sets it from the same source; pinning this one to RTL was an override
  // that left the tab reading right-to-left while the app was in English.
  return (
    <div className="mx-auto max-w-6xl space-y-5" dir={isRTL ? 'rtl' : 'ltr'}>
      {settingsError && (
        <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <span>{t('telegramSettingsLoadError')}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void retrySettings()}>{t('retry')}</Button>
        </div>
      )}
      {statsError && (
        <div role="alert" className="flex items-center gap-2 text-sm text-warning">
          <span>{t('telegramStatsPartialError')}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void fetchStats()}>{t('retry')}</Button>
        </div>
      )}
      {/* Header Banner */}
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Bot size={20} />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
              <span>{t('telegramPageTitle')}</span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('telegramPageDescription')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => setInspectorOpen(true)}
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs font-bold bg-card shadow-sm"
          >
            <Search className="h-4 w-4 text-primary" />
            {tl('فحص واستعلام بوت')}
          </Button>

          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
            <Switch
              id="telegram-enabled"
              checked={settings.enabled}
              onCheckedChange={(val) => setSettings((prev) => ({ ...prev, enabled: val }))}
              disabled={!canEdit}
            />
            <Label htmlFor="telegram-enabled" className="text-xs font-bold cursor-pointer">
              {settings.enabled ? tl('خدمة الإشعارات مفعّلة') : tl('الخدمة معطلة')}
            </Label>
          </div>
        </div>
      </header>

      <TelegramBotInspectorModal open={inspectorOpen} onOpenChange={setInspectorOpen} />

      {/* Main Tabs Architecture */}
      <Tabs defaultValue="bots" value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TelegramSettingsTabsList pendingRequests={stats?.pending_rider_requests ?? 0} />

        {/* Tab 1: Bot roles */}
        <TabsContent value="bots" className="space-y-6">
          <TelegramBotRolesPanel canEdit={canEdit} />
        </TabsContent>

        {/* Tab 2: Overview */}
        <TabsContent value="overview" className="space-y-6">
          <TelegramDashboardOverview
            stats={stats}
            loading={loadingStats}
            onNavigateRequests={() => setActiveTab('requests')}
          />
        </TabsContent>

        <TabsContent value="history"><TelegramSentHistoryPanel canEdit={canEdit} /></TabsContent>
        <TabsContent value="simulator"><TelegramRiderSimulatorPanel /></TabsContent>
        <TabsContent value="operations"><TelegramOperationsPanel canEdit={canEdit} /></TabsContent>
        <TabsContent value="executive"><TelegramExecutiveAccessPanel canEdit={canEdit} /></TabsContent>

        {/* Tab 2: Rider Requests */}
        <TabsContent value="requests" className="space-y-6">
          <TelegramRequestsTable
            canEdit={canEdit}
            onRequestResolved={fetchStats}
            onPendingCountChange={handlePendingCountChange}
          />
        </TabsContent>

        {/* Tab: Profile & document-renewal campaigns (T3) */}
        <TabsContent value="campaigns" className="space-y-6">
          <TelegramCampaignsPanel canEdit={canEdit} canView={permissions.can_view} />
        </TabsContent>

        {/* Tab 3: Broadcast & Audience */}
        <TabsContent value="broadcast" className="space-y-6">
          <TelegramAudiencePanel
            canEdit={canEdit}
            canSend={settings.bot_token_configured && !settings.bot_token.trim() && settings.enabled}
          />
        </TabsContent>

        {/* Tab 4: Settings & Templates */}
        <TabsContent value="settings" className="space-y-6">
          <TelegramBotSettingsTab
            settings={settings}
            onSettingsChange={setSettings}
            canEdit={canEdit}
            saveBlocked={loading || settingsError}
            saving={saving}
            onSave={handleSave}
            isRTL={isRTL}
            onStatsChanged={fetchStats}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
