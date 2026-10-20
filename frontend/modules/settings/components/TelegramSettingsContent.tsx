import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Send, Save, Loader2, MessageSquare, Bot, Sparkles, AlertTriangle, ListChecks, LayoutDashboard, ClipboardList, Radio, Settings2, Search, UserCheck, Boxes, Megaphone, History, Eye } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { Switch } from '@shared/components/ui/switch';
import { Label } from '@shared/components/ui/label';
import { Badge } from '@shared/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@shared/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useToast } from '@shared/hooks/use-toast';
import {
  getTelegramSettings,
  updateTelegramSettings,
  formatRiderMessage,
  DEFAULT_RIDER_TEMPLATE,
  sendTelegramTestToMe,
  configureTelegramRiderMenu,
  getTelegramDashboardStats,
  type TelegramSettings,
  type TelegramDashboardStats,
} from '@services/telegramService';
import { usePermissions } from '@shared/hooks/usePermissions';
import { getErrorMessage } from '@services/serviceError';
import { cn } from '@shared/lib/utils';
import {
  RIDER_TEMPLATE_PLACEHOLDERS,
  describeTemplateIssue,
  findRiderTemplateIssues,
} from '@modules/settings/lib/riderTemplateIssues';
import { findBotTokenIssue } from '@modules/settings/lib/botTokenIssues';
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

const TEMPLATE_ISSUES_ID = 'rider-template-issues';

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
  const [testing, setTesting] = useState(false);
  const [testMessageType, setTestMessageType] = useState<'rider_menu' | 'generic' | 'campaign_preview' | 'operations_alert' | 'executive_summary'>('rider_menu');
  const [configuringMenu, setConfiguringMenu] = useState(false);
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

  const handleSendTest = async () => {
    if (settings.bot_token.trim()) {
      toast({
        title: tl('تنبيه'),
        description: tl('احفظ التوكن الجديد أولاً قبل تجربة الإرسال.'),
        variant: 'destructive',
      });
      return;
    }
    if (!settings.bot_token_configured) {
      toast({
        title: tl('تنبيه'),
        description: tl('يرجى إعداد وحفظ توكن البوت أولاً.'),
        variant: 'destructive',
      });
      return;
    }
    setTesting(true);
    try {
      const res = await sendTelegramTestToMe(testMessageType, isRTL ? 'ar' : 'en');
      toast({
        title: t('telegramTestSentTitle'),
        description: t('telegramTestSentDescription', { id: res.messageId }),
      });
      fetchStats();
    } catch (error) {
      toast({
        title: t('telegramTestFailedTitle'),
        description: getErrorMessage(error, t('telegramTestLinkHint')),
        variant: 'destructive',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleConfigureRiderMenu = async () => {
    if (settings.bot_token.trim()) {
      toast({
        title: tl('احفظ التوكن أولاً'),
        description: tl('يوجد توكن جديد غير محفوظ. احفظه قبل تفعيل قائمة المندوبين.'),
        variant: 'destructive',
      });
      return;
    }
    if (!settings.bot_token_configured) {
      toast({
        title: tl('أضف توكن البوت أولاً'),
        description: tl('لا يمكن تفعيل القائمة قبل حفظ توكن البوت.'),
        variant: 'destructive',
      });
      return;
    }

    setConfiguringMenu(true);
    try {
      await configureTelegramRiderMenu();
      toast({
        title: tl('تم تفعيل قائمة المندوبين'),
        description: tl('يمكن للمندوب الآن معرفة طلباته وإجمالي الشهر والتارجت من داخل تيليجرام.'),
      });
    } catch (error) {
      toast({
        title: tl('تعذر تفعيل القائمة'),
        description: getErrorMessage(error, tl('تأكد أن النظام منشور على رابط HTTPS وأن توكن البوت صحيح.')),
        variant: 'destructive',
      });
    } finally {
      setConfiguringMenu(false);
    }
  };

  const templateIssues = useMemo(
    () => findRiderTemplateIssues(settings.rider_message_template),
    [settings.rider_message_template],
  );
  const botTokenIssue = useMemo(() => findBotTokenIssue(settings.bot_token), [settings.bot_token]);
  const templateBlocksSave = templateIssues.length > 0 && settings.enabled;

  const insertPlaceholder = (tag: string) => {
    setSettings((prev) => ({
      ...prev,
      rider_message_template: prev.rider_message_template + ' ' + tag,
    }));
  };

  const samplePreview = formatRiderMessage(settings.rider_message_template, {
    employeeName: 'أحمد علي',
    dateStr: new Date().toLocaleDateString('en-CA'),
    dailyOrders: 24,
    monthTotal: 480,
    target: 500,
    remaining: 20,
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
        <Loader2 className="animate-spin size-5 text-primary" />
        <span>{tl('جارٍ تحميل داشبورد التليجرام...')}</span>
      </div>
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
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-lg border border-border bg-muted/40 p-1">
          <TabsTrigger value="bots" className="gap-2 font-bold px-4 py-2 text-xs">
            <Boxes className="h-4 w-4" />
            <span>{t('telegramBotsTab')}</span>
          </TabsTrigger>

          <TabsTrigger value="overview" className="gap-2 font-bold px-4 py-2 text-xs">
            <LayoutDashboard className="h-4 w-4" />
            <span>{tl('ملخص العمليات')}</span>
          </TabsTrigger>

          <TabsTrigger value="history" className="gap-2 font-bold px-4 py-2 text-xs">
            <History className="h-4 w-4" /><span>{t('telegramSentHistory')}</span>
          </TabsTrigger>
          <TabsTrigger value="simulator" className="gap-2 font-bold px-4 py-2 text-xs">
            <Eye className="h-4 w-4" /><span>{t('telegramSimulatorTab')}</span>
          </TabsTrigger>
          <TabsTrigger value="operations" className="gap-2 font-bold px-4 py-2 text-xs">
            <AlertTriangle className="h-4 w-4" /><span>{t('telegramOperationsAlerts')}</span>
          </TabsTrigger>
          <TabsTrigger value="executive" className="gap-2 font-bold px-4 py-2 text-xs">
            <UserCheck className="h-4 w-4" /><span>{t('telegramExecutiveAccess')}</span>
          </TabsTrigger>

          <TabsTrigger value="requests" className="gap-2 font-bold px-4 py-2 text-xs relative">
            <ClipboardList className="h-4 w-4" />
            <span>{tl('طلبات المندوبين')}</span>
            {(stats?.pending_rider_requests ?? 0) > 0 && (
              <Badge className="bg-warning text-warning-foreground text-xs px-1.5 py-0 h-5 min-w-5 justify-center rounded-full">
                {stats?.pending_rider_requests}
              </Badge>
            )}
          </TabsTrigger>

          <TabsTrigger value="campaigns" className="gap-2 font-bold px-4 py-2 text-xs">
            <Megaphone className="h-4 w-4" />
            <span>{tl('حملات تحديث البيانات')}</span>
          </TabsTrigger>

          <TabsTrigger value="broadcast" className="gap-2 font-bold px-4 py-2 text-xs">
            <Radio className="h-4 w-4" />
            <span>{tl('البث الجماعي والجمهور')}</span>
          </TabsTrigger>

          <TabsTrigger value="settings" className="gap-2 font-bold px-4 py-2 text-xs">
            <Settings2 className="h-4 w-4" />
            <span>{tl('إعدادات البوت والقوالب')}</span>
          </TabsTrigger>
        </TabsList>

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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Settings Form */}
            <div className="bg-card p-5 rounded-2xl border border-border/50 shadow-card space-y-4">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2 pb-2 border-b border-border/40">
                <Bot size={16} className="text-primary" />
                <span>{tl('بيانات تليجرام وبوت النظام')}</span>
              </h3>

              <div className="space-y-2">
                <Label className="text-xs font-bold">{tl('توكن البوت (Bot Token)')}</Label>
                <Input
                  type="password"
                  autoComplete="new-password"
                  name="telegram-bot-token"
                  value={settings.bot_token}
                  onChange={(e) => setSettings((prev) => ({ ...prev, bot_token: e.target.value }))}
                  placeholder={settings.bot_token_configured ? tl('التوكن محفوظ بأمان — أدخل قيمة فقط لاستبداله') : tl('مثال: 123456789:ABCdefGHIjklMNOpqrsTUVwxyZ')}
                  className={cn(
                    'text-xs font-mono bg-muted/20',
                    botTokenIssue && 'border-destructive focus-visible:ring-destructive',
                  )}
                  disabled={!canEdit}
                  aria-invalid={Boolean(botTokenIssue)}
                />
                {botTokenIssue && (
                  <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
                    <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                    <span>{botTokenIssue}</span>
                  </p>
                )}
                {settings.bot_token_configured && !botTokenIssue && (
                  <p className="text-xs text-success font-semibold">{tl('تم إعداد التوكن ولن يُعرض مرة أخرى في المتصفح.')}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-bold">{tl('معرّف جروب الإدارة (Admin Group Chat ID)')}</Label>
                <Input
                  value={settings.admin_group_id || ''}
                  onChange={(e) => setSettings((prev) => ({ ...prev, admin_group_id: e.target.value }))}
                  placeholder={tl('مثال: -100123456789')}
                  className="text-xs font-mono bg-muted/20"
                  disabled={!canEdit}
                />
                <p className="text-xs text-muted-foreground">
                  {tl('معرّف الجروب الخاص بالمشرفين والإدارة لتلقي الإشعارات الفورية وحسم الطلبات.')}
                </p>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-bold flex items-center gap-1">
                  <UserCheck className="h-3.5 w-3.5 text-primary" />
                  {tl('المعرف الشخصي للمدير التنفيذي (Super-Admin Personal Chat ID)')}
                </Label>
                <Input
                  value={settings.admin_personal_chat_id || ''}
                  onChange={(e) => setSettings((prev) => ({ ...prev, admin_personal_chat_id: e.target.value }))}
                  placeholder={tl('مثال: 987654321')}
                  className="text-xs font-mono bg-muted/20"
                  disabled={!canEdit}
                />
                <p className="text-xs text-muted-foreground">
                  {tl('معرّف محادثتك الشخصية الخاصة مع البوت لتلقي الإشعارات الفردية والسرية الفورية لك بصفتك المدير.')}
                </p>
              </div>

              {/* Template Editor */}
              <div className="space-y-2 pt-2 border-t border-border/40">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold flex items-center gap-1.5">
                    <MessageSquare size={14} className="text-primary" />
                    <span>{tl('قالب رسالة الطلبات الموجهة للمندوب')}</span>
                  </Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => setSettings((prev) => ({ ...prev, rider_message_template: DEFAULT_RIDER_TEMPLATE }))}
                    disabled={!canEdit}
                  >
                    {tl('استعادة القالب الافتراضي')}
                  </Button>
                </div>

                <ResizableTextarea
                  value={settings.rider_message_template}
                  onChange={(e) => setSettings((prev) => ({ ...prev, rider_message_template: e.target.value }))}
                  minHeight={150}
                  resizeMode="vertical"
                  className={cn(
                    'bg-muted/20 text-xs font-sans leading-relaxed',
                    templateIssues.length > 0 && 'border-destructive focus-within:ring-destructive',
                  )}
                  disabled={!canEdit}
                  aria-invalid={templateIssues.length > 0}
                  aria-describedby={templateIssues.length > 0 ? TEMPLATE_ISSUES_ID : undefined}
                />

                {templateIssues.length > 0 && (
                  <div
                    id={TEMPLATE_ISSUES_ID}
                    role="alert"
                    className="rounded-lg border border-destructive/40 bg-destructive/5 p-2.5 space-y-1"
                  >
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                      <AlertTriangle size={12} />
                      {tl('في القالب')}{' '}{templateIssues.length === 1 ? tl('مشكلة') : tl('{{templateIssuesCount}} مشاكل', { templateIssuesCount: templateIssues.length })}
                    </p>
                    <ul className="space-y-0.5 ps-4 list-disc">
                      {templateIssues.map((issue) => (
                        <li key={describeTemplateIssue(issue)} className="text-xs leading-relaxed text-destructive">
                          {describeTemplateIssue(issue)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Placeholder Quick Insert Chips */}
                <div className="space-y-1.5 pt-1">
                  <p className="text-xs font-semibold text-muted-foreground">{tl('إدراج المتغيرات التلقائية:')}</p>
                  <div className="flex flex-wrap gap-1">
                    {RIDER_TEMPLATE_PLACEHOLDERS.map(({ tag, label }) => (
                      <Button variant="ghost"
                        key={tag}
                        type="button"
                        onClick={() => insertPlaceholder(tag)}
                        disabled={!canEdit}
                        className="px-2 py-0.5 rounded-md text-xs font-medium bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                      >
                        + {label}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <Button
                  onClick={handleSave}
                  disabled={loading || settingsError || saving || !canEdit || templateBlocksSave || Boolean(botTokenIssue)}
                  className="w-full gap-2 font-bold h-9 text-xs"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  <span>{saving ? tl('جارٍ الحفظ...') : tl('حفظ التغييرات والقالب')}</span>
                </Button>
              </div>
            </div>

            {/* Live Preview & Actions Card */}
            <div className="space-y-4">
              <div className="bg-card p-5 rounded-2xl border border-border/50 shadow-card space-y-3">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2 pb-2 border-b border-border/40">
                  <Sparkles size={16} className="text-warning" />
                  <span>{tl('معاينة حية للرسالة (Live Telegram Preview)')}</span>
                </h3>

                <div className="bg-[#17212b] text-white p-4 rounded-xl shadow-inner font-sans text-xs whitespace-pre-wrap leading-relaxed border border-info/40 min-h-[160px]">
                  {samplePreview}
                </div>

                <p className="text-xs text-muted-foreground">
                  {tl('هكذا ستظهر الرسالة تماماً في حساب التليجرام الخاص بالمندوب عند الضغط على زر الإرسال.')}
                </p>
              </div>

              {/* Test Sender */}
              <div className="bg-card p-5 rounded-2xl border border-border/50 shadow-card space-y-3">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2 pb-2 border-b border-border/40">
                  <Send size={16} className="text-primary" />
                  <span>{t('telegramDirectTestTitle')}</span>
                </h3>

                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">{t('telegramDirectTestDescription')}</p>
                  <div className="flex gap-2">
                    <Select value={testMessageType} onValueChange={(value) => setTestMessageType(value as typeof testMessageType)}><SelectTrigger aria-label={t('telegramTestMessageType')}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="rider_menu">{t('telegramTestRiderMenu')}</SelectItem><SelectItem value="generic">{t('telegramTestGeneric')}</SelectItem><SelectItem value="campaign_preview">{t('telegramTestCampaignPreview')}</SelectItem><SelectItem value="operations_alert">{t('telegramTestOperationsAlert')}</SelectItem><SelectItem value="executive_summary">{t('telegramTestExecutiveSummary')}</SelectItem></SelectContent></Select>
                    <Button
                      onClick={handleSendTest}
                      disabled={testing || !canEdit}
                      variant="secondary"
                      size="sm"
                      className="gap-1.5 h-9 text-xs font-bold shrink-0"
                    >
                      {testing ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                      <span>{testing ? t('telegramTestSending') : t('telegramSendTestToMe')}</span>
                    </Button>
                  </div>
                </div>
              </div>

              <div className="bg-card p-5 rounded-2xl border border-border/50 shadow-card space-y-3">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2 pb-2 border-b border-border/40">
                  <ListChecks size={16} className="text-primary" />
                  <span>{tl('قائمة خدمات المندوب')}</span>
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {tl('تضيف داخل البوت قائمة لمعرفة طلبات آخر يوم مسجّل، وطلبات تاريخ محدد، وإجمالي الشهر، والتارجت والمتبقي.')}
                </p>
                <Button
                  onClick={handleConfigureRiderMenu}
                  disabled={configuringMenu || !canEdit}
                  variant="secondary"
                  className="w-full gap-2 h-9 text-xs font-bold"
                >
                  {configuringMenu
                    ? <Loader2 size={14} className="animate-spin" />
                    : <ListChecks size={14} />}
                  <span>{configuringMenu ? tl('جارٍ التفعيل...') : tl('تفعيل أو تحديث قائمة المندوبين')}</span>
                </Button>
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
