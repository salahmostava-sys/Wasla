import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { useMemo, useState } from 'react';
import { Send, Save, Loader2, MessageSquare, Bot, Sparkles, AlertTriangle, ListChecks, LayoutDashboard, ClipboardList, Radio, UserCheck, Boxes, Megaphone, History, Eye } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { Label } from '@shared/components/ui/label';
import { Badge } from '@shared/components/ui/badge';
import { ResponsiveTabBar } from '@shared/components/ResponsiveTabBar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useToast } from '@shared/hooks/use-toast';
import {
  formatRiderMessage,
  DEFAULT_RIDER_TEMPLATE,
  sendTelegramTestToMe,
  configureTelegramRiderMenu,
  type TelegramSettings,
} from '@services/telegramService';
import { getErrorMessage } from '@services/serviceError';
import { cn } from '@shared/lib/utils';
import {
  RIDER_TEMPLATE_PLACEHOLDERS,
  describeTemplateIssue,
  findRiderTemplateIssues,
} from '@modules/settings/lib/riderTemplateIssues';
import { useTl } from '@app/i18n/literals';

const TEMPLATE_ISSUES_ID = 'rider-template-issues';

type TestMessageType = 'rider_menu' | 'generic' | 'campaign_preview' | 'operations_alert' | 'executive_summary';
type TemplateIssue = ReturnType<typeof findRiderTemplateIssues>[number];
type SettingsUpdater = Dispatch<SetStateAction<TelegramSettings>>;

export function TelegramSettingsTabsList({ pendingRequests, activeTab, onTabChange }: Readonly<{ pendingRequests: number; activeTab: string; onTabChange: (value: string) => void }>) {
  const tl = useTl();
  const { t } = useTranslation();
  const tab = (Icon: typeof Boxes, label: string, extra?: ReactNode) => (
    <span className="flex items-center gap-2 text-xs font-bold"><Icon className="h-4 w-4" aria-hidden /><span>{label}</span>{extra}</span>
  );
  const requestsLabel = tl('طلبات المندوبين');
  // Eight tabs wrap into three rows on a phone, so below md the shared bar swaps them
  // for a section picker, as Orders and Maintenance do.
  return (
    <ResponsiveTabBar
      value={activeTab}
      onValueChange={onTabChange}
      tabsListClassName="h-auto w-full flex-wrap justify-start gap-1 rounded-lg border border-border bg-muted/40 p-1"
      options={[
        { value: 'bots', label: tab(Boxes, tl('البوتات والإعداد')), selectLabel: tl('البوتات والإعداد') },
        { value: 'overview', label: tab(LayoutDashboard, tl('ملخص العمليات')), selectLabel: tl('ملخص العمليات') },
        {
          value: 'requests',
          label: tab(ClipboardList, requestsLabel, pendingRequests > 0 && (
            <Badge className="bg-warning text-warning-foreground text-xs px-1.5 py-0 h-5 min-w-5 justify-center rounded-full">
              {pendingRequests}
            </Badge>
          )),
          selectLabel: pendingRequests > 0 ? `${requestsLabel} (${pendingRequests})` : requestsLabel,
        },
        { value: 'broadcast', label: tab(Radio, tl('البث الجماعي والجمهور')), selectLabel: tl('البث الجماعي والجمهور') },
        { value: 'campaigns', label: tab(Megaphone, tl('حملات تحديث البيانات')), selectLabel: tl('حملات تحديث البيانات') },
        { value: 'history', label: tab(History, t('telegramSentHistory')), selectLabel: t('telegramSentHistory') },
        { value: 'access', label: tab(UserCheck, tl('العمليات والإدارة')), selectLabel: tl('العمليات والإدارة') },
        { value: 'simulator', label: tab(Eye, t('telegramSimulatorTab')), selectLabel: t('telegramSimulatorTab') },
      ]}
    />
  );
}

type TelegramBotSettingsTabProps = Readonly<{
  settings: TelegramSettings;
  onSettingsChange: SettingsUpdater;
  canEdit: boolean;
  /** Settings are still loading or failed to load — saving would overwrite them with defaults. */
  saveBlocked: boolean;
  saving: boolean;
  onSave: () => void;
  isRTL: boolean;
  onStatsChanged: () => void;
}>;

/** The "bot settings and templates" tab: credentials, the rider template, a live preview and test sends. */
export function TelegramBotSettingsTab({
  settings,
  onSettingsChange,
  canEdit,
  saveBlocked,
  saving,
  onSave,
  isRTL,
  onStatsChanged,
}: TelegramBotSettingsTabProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <TemplateSettingsCard
        settings={settings}
        onSettingsChange={onSettingsChange}
        canEdit={canEdit}
        saveBlocked={saveBlocked}
        saving={saving}
        onSave={onSave}
      />
      {/* Live Preview & Actions Card */}
      <div className="space-y-4">
        <LivePreviewCard template={settings.rider_message_template} />
        <TestSenderCard botConfigured={settings.bot_token_configured} canEdit={canEdit} isRTL={isRTL} onStatsChanged={onStatsChanged} />
        <RiderMenuCard botConfigured={settings.bot_token_configured} canEdit={canEdit} />
      </div>
    </div>
  );
}

function SettingsCard({ icon, title, spacing, children }: Readonly<{
  icon: ReactNode;
  title: string;
  spacing: 'space-y-3' | 'space-y-4';
  children: ReactNode;
}>) {
  return (
    <div className={`bg-card p-5 rounded-2xl border border-border/50 shadow-card ${spacing}`}>
      <h3 className="text-sm font-bold text-foreground flex items-center gap-2 pb-2 border-b border-border/40">
        {icon}
        <span>{title}</span>
      </h3>
      {children}
    </div>
  );
}

function ChatIdField({ label, value, placeholder, hint, disabled, onChange }: Readonly<{
  label: ReactNode;
  value?: string | number | null;
  placeholder: string;
  hint: string;
  disabled: boolean;
  onChange: (value: string) => void;
}>) {
  return (
    <div className="space-y-2">
      {label}
      <Input
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="text-xs font-mono bg-muted/20"
        disabled={disabled}
      />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function TemplateSettingsCard({ settings, onSettingsChange, canEdit, saveBlocked, saving, onSave }: Readonly<Omit<TelegramBotSettingsTabProps, 'isRTL' | 'onStatsChanged'>>) {
  const tl = useTl();
  const templateIssues = useMemo(
    () => findRiderTemplateIssues(settings.rider_message_template),
    [settings.rider_message_template],
  );
  const templateBlocksSave = templateIssues.length > 0 && settings.enabled;
  const canSave = canEdit && !saveBlocked && !templateBlocksSave;
  const patch = (change: Partial<TelegramSettings>) => onSettingsChange((prev) => ({ ...prev, ...change }));

  return (
    <SettingsCard icon={<Bot size={16} className="text-primary" />} title={tl('مجموعة الإدارة والقالب')} spacing="space-y-4">
      {/* The rider bot's token is entered once, in the bot setup on this same tab
          (write-only, with a connection test). It used to be editable here too and
          both fields wrote the same column through the same action. */}
      <ChatIdField
        label={<Label className="text-xs font-bold">{tl('معرّف جروب الإدارة (Admin Group Chat ID)')}</Label>}
        value={settings.admin_group_id}
        onChange={(admin_group_id) => patch({ admin_group_id })}
        placeholder={tl('مثال: -100123456789')}
        hint={tl('معرّف الجروب الخاص بالمشرفين والإدارة لتلقي الإشعارات الفورية وحسم الطلبات.')}
        disabled={!canEdit}
      />
      <ChatIdField
        label={(
          <Label className="text-xs font-bold flex items-center gap-1">
            <UserCheck className="h-3.5 w-3.5 text-primary" />
            {tl('المعرف الشخصي للمدير التنفيذي (Super-Admin Personal Chat ID)')}
          </Label>
        )}
        value={settings.admin_personal_chat_id}
        onChange={(admin_personal_chat_id) => patch({ admin_personal_chat_id })}
        placeholder={tl('مثال: 987654321')}
        hint={tl('معرّف محادثتك الشخصية الخاصة مع البوت لتلقي الإشعارات الفردية والسرية الفورية لك بصفتك المدير.')}
        disabled={!canEdit}
      />
      <TemplateEditor
        template={settings.rider_message_template}
        issues={templateIssues}
        canEdit={canEdit}
        onChange={(rider_message_template) => patch({ rider_message_template })}
        onInsert={(tag) => onSettingsChange((prev) => ({ ...prev, rider_message_template: `${prev.rider_message_template} ${tag}` }))}
      />
      <SaveSettingsButton canSave={canSave} saving={saving} onSave={onSave} />
    </SettingsCard>
  );
}

function TemplateEditor({ template, issues, canEdit, onChange, onInsert }: Readonly<{
  template: string;
  issues: readonly TemplateIssue[];
  canEdit: boolean;
  onChange: (template: string) => void;
  onInsert: (tag: string) => void;
}>) {
  const tl = useTl();
  const hasIssues = issues.length > 0;
  return (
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
          onClick={() => onChange(DEFAULT_RIDER_TEMPLATE)}
          disabled={!canEdit}
        >
          {tl('استعادة القالب الافتراضي')}
        </Button>
      </div>

      <ResizableTextarea
        value={template}
        onChange={(e) => onChange(e.target.value)}
        minHeight={150}
        resizeMode="vertical"
        className={cn(
          'bg-muted/20 text-xs font-sans leading-relaxed',
          hasIssues && 'border-destructive data-[focused]:border-destructive focus:border-destructive data-[focused]:ring-destructive focus:ring-destructive',
        )}
        disabled={!canEdit}
        aria-invalid={hasIssues}
        aria-describedby={hasIssues ? TEMPLATE_ISSUES_ID : undefined}
      />

      {hasIssues && <TemplateIssues issues={issues} />}
      <PlaceholderChips canEdit={canEdit} onInsert={onInsert} />
    </div>
  );
}

function TemplateIssues({ issues }: Readonly<{ issues: readonly TemplateIssue[] }>) {
  const tl = useTl();
  return (
    <div
      id={TEMPLATE_ISSUES_ID}
      role="alert"
      className="rounded-lg border border-destructive/40 bg-destructive/5 p-2.5 space-y-1"
    >
      <p className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
        <AlertTriangle size={12} />
        {tl('في القالب')}{' '}{issues.length === 1 ? tl('مشكلة') : tl('{{templateIssuesCount}} مشاكل', { templateIssuesCount: issues.length })}
      </p>
      <ul className="space-y-0.5 ps-4 list-disc">
        {issues.map((issue) => (
          <li key={describeTemplateIssue(issue)} className="text-xs leading-relaxed text-destructive">
            {describeTemplateIssue(issue)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Quick-insert chips for the template's placeholders. */
function PlaceholderChips({ canEdit, onInsert }: Readonly<{ canEdit: boolean; onInsert: (tag: string) => void }>) {
  const tl = useTl();
  return (
    <div className="space-y-1.5 pt-1">
      <p className="text-xs font-semibold text-muted-foreground">{tl('إدراج المتغيرات التلقائية:')}</p>
      <div className="flex flex-wrap gap-1">
        {RIDER_TEMPLATE_PLACEHOLDERS.map(({ tag, label }) => (
          <Button variant="ghost"
            key={tag}
            type="button"
            onClick={() => onInsert(tag)}
            disabled={!canEdit}
            className="px-2 py-0.5 rounded-md text-xs font-medium bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
          >
            + {label}
          </Button>
        ))}
      </div>
    </div>
  );
}

function SaveSettingsButton({ canSave, saving, onSave }: Readonly<{ canSave: boolean; saving: boolean; onSave: () => void }>) {
  const tl = useTl();
  return (
    <div className="pt-2">
      <Button onClick={onSave} disabled={!canSave || saving} className="w-full gap-2 font-bold h-9 text-xs">
        {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
        <span>{saving ? tl('جارٍ الحفظ...') : tl('حفظ التغييرات والقالب')}</span>
      </Button>
    </div>
  );
}

function LivePreviewCard({ template }: Readonly<{ template: string }>) {
  const tl = useTl();
  const samplePreview = formatRiderMessage(template, {
    employeeName: 'أحمد علي',
    dateStr: new Date().toLocaleDateString('en-CA'),
    dailyOrders: 24,
    monthTotal: 480,
    target: 500,
    remaining: 20,
  });
  return (
    <SettingsCard icon={<Sparkles size={16} className="text-warning" />} title={tl('معاينة حية للرسالة (Live Telegram Preview)')} spacing="space-y-3">
      <div className="bg-[hsl(var(--telegram-chat))] text-white p-4 rounded-xl shadow-inner font-sans text-xs whitespace-pre-wrap leading-relaxed border border-info/40 min-h-[160px]">
        {samplePreview}
      </div>
      <p className="text-xs text-muted-foreground">
        {tl('هكذا ستظهر الرسالة تماماً في حساب التليجرام الخاص بالمندوب عند الضغط على زر الإرسال.')}
      </p>
    </SettingsCard>
  );
}

function TestMessageTypeSelect({ value, onChange }: Readonly<{ value: TestMessageType; onChange: (value: TestMessageType) => void }>) {
  const { t } = useTranslation();
  return (
    <Select value={value} onValueChange={(next) => onChange(next as TestMessageType)}>
      <SelectTrigger aria-label={t('telegramTestMessageType')}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="rider_menu">{t('telegramTestRiderMenu')}</SelectItem>
        <SelectItem value="generic">{t('telegramTestGeneric')}</SelectItem>
        <SelectItem value="campaign_preview">{t('telegramTestCampaignPreview')}</SelectItem>
        <SelectItem value="operations_alert">{t('telegramTestOperationsAlert')}</SelectItem>
        <SelectItem value="executive_summary">{t('telegramTestExecutiveSummary')}</SelectItem>
      </SelectContent>
    </Select>
  );
}

function SendTestButton({ testing, disabled, onClick }: Readonly<{ testing: boolean; disabled: boolean; onClick: () => void }>) {
  const { t } = useTranslation();
  return (
    <Button onClick={onClick} disabled={disabled} variant="secondary" size="sm" className="gap-1.5 h-9 text-xs font-bold shrink-0">
      {testing ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
      <span>{testing ? t('telegramTestSending') : t('telegramSendTestToMe')}</span>
    </Button>
  );
}

type BotActionCardProps = Readonly<{ botConfigured: boolean; canEdit: boolean }>;

function TestSenderCard({ botConfigured, canEdit, isRTL, onStatsChanged }: BotActionCardProps & Readonly<{ isRTL: boolean; onStatsChanged: () => void }>) {
  const tl = useTl();
  const { t } = useTranslation();
  const { toast } = useToast();
  const [testing, setTesting] = useState(false);
  const [testMessageType, setTestMessageType] = useState<TestMessageType>('rider_menu');

  const handleSendTest = async () => {
    if (!botConfigured) {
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
      onStatsChanged();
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

  return (
    <SettingsCard icon={<Send size={16} className="text-primary" />} title={t('telegramDirectTestTitle')} spacing="space-y-3">
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">{t('telegramDirectTestDescription')}</p>
        <div className="flex gap-2">
          <TestMessageTypeSelect value={testMessageType} onChange={setTestMessageType} />
          <SendTestButton testing={testing} disabled={testing || !canEdit} onClick={handleSendTest} />
        </div>
      </div>
    </SettingsCard>
  );
}

function RiderMenuCard({ botConfigured, canEdit }: BotActionCardProps) {
  const tl = useTl();
  const { toast } = useToast();
  const [configuringMenu, setConfiguringMenu] = useState(false);

  const handleConfigureRiderMenu = async () => {
    if (!botConfigured) {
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

  return (
    <SettingsCard icon={<ListChecks size={16} className="text-primary" />} title={tl('قائمة خدمات المندوب')} spacing="space-y-3">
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
    </SettingsCard>
  );
}
