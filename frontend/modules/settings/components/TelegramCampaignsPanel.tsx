import { Fragment, useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, Loader2, Megaphone, Plus, RefreshCw, Send, XCircle } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Badge } from '@shared/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@shared/components/ui/card';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { Checkbox } from '@shared/components/ui/checkbox';
import { MultiSelect, type SelectOption } from '@shared/components/ui/multi-select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { useToast } from '@shared/hooks/use-toast';
import { getErrorMessage } from '@services/serviceError';
import { employeeService } from '@services/employeeService';
import {
  getTelegramCampaigns,
  createTelegramCampaign,
  sendTelegramCampaign,
  getTelegramCampaignProgress,
  type TelegramCampaign,
  type TelegramCampaignRequestedField,
  type TelegramCampaignRequestedDocument,
  type TelegramCampaignProgress,
} from '@services/telegramService';
import { cn } from '@shared/lib/utils';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { tl, useTl, tl as tlNow } from '@app/i18n/literals';

interface Props {
  canEdit: boolean;
  canView: boolean;
}

const FIELD_OPTIONS: { value: TelegramCampaignRequestedField; label: string }[] = [
  { value: 'name', get label() { return tl('الاسم'); } },
  { value: 'phone', get label() { return tl('رقم الجوال'); } },
  { value: 'language', get label() { return tl('لغة البوت'); } },
  { value: 'iban', get label() { return tl('الآيبان'); } },
];

const DOCUMENT_OPTIONS: { value: TelegramCampaignRequestedDocument; label: string }[] = [
  { value: 'id', get label() { return tl('الهوية'); } },
  { value: 'iqama', get label() { return tl('الإقامة'); } },
  { value: 'license', get label() { return tl('رخصة القيادة'); } },
  { value: 'personal', get label() { return tl('الصورة الشخصية'); } },
];

const STATUS_LABELS: Record<TelegramCampaign['status'], string> = {
  get draft() { return tl('مسودة'); },
  get sending() { return tl('جارٍ الإرسال'); },
  get completed() { return tl('مكتملة'); },
  get cancelled() { return tl('ملغاة'); },
};

const STATUS_CLASS: Record<TelegramCampaign['status'], string> = {
  draft: 'border-muted-foreground/30 text-muted-foreground',
  sending: 'border-warning/30 bg-warning/10 text-warning',
  completed: 'border-success/30 bg-success/10 text-success',
  cancelled: 'border-destructive/30 bg-destructive/10 text-destructive',
};

function describeCampaignScope(campaign: TelegramCampaign): string {
  const parts: string[] = [];
  for (const opt of FIELD_OPTIONS) {
    if (campaign.requested_fields.includes(opt.value)) parts.push(opt.label);
  }
  for (const opt of DOCUMENT_OPTIONS) {
    if (campaign.requested_documents.includes(opt.value)) parts.push(opt.label);
  }
  return parts.length > 0 ? parts.join('، ') : tl('لا يوجد');
}

function StatBox({ label, value, className }: Readonly<{ label: string; value: number; className?: string }>) {
  return (
    <div className="rounded-lg border bg-card px-3 py-2.5">
      <div className={cn('font-mono text-xl font-bold tabular-nums', className)}>{value.toLocaleString('en-US')}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

export default function TelegramCampaignsPanel({ canEdit, canView }: Readonly<Props>) {
  const tl = useTl();
  const { toast } = useToast();

  const [campaigns, setCampaigns] = useState<TelegramCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // ── Create form ──────────────────────────────────────────────────────────
  const [title, setTitle] = useState('');
  const [fields, setFields] = useState<Set<TelegramCampaignRequestedField>>(() => new Set());
  const [documents, setDocuments] = useState<Set<TelegramCampaignRequestedDocument>>(() => new Set());
  const [targetMode, setTargetMode] = useState<'all' | 'selected'>('all');
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [employeeOptions, setEmployeeOptions] = useState<SelectOption[]>([]);
  const [employeeLoadState, setEmployeeLoadState] = useState<'idle' | 'loading' | 'loaded' | 'failed'>('idle');
  const employeesLoading = employeeLoadState === 'loading';
  const [creating, setCreating] = useState(false);
  const [createResult, setCreateResult] = useState<{ targeted: number; eligible: number } | null>(null);

  // ── Progress ─────────────────────────────────────────────────────────────
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [progress, setProgress] = useState<TelegramCampaignProgress | null>(null);
  const [progressLoading, setProgressLoading] = useState(false);
  const [progressError, setProgressError] = useState<string | null>(null);

  // ── Send confirmation ────────────────────────────────────────────────────
  const [sendTarget, setSendTarget] = useState<TelegramCampaign | null>(null);
  const [sending, setSending] = useState(false);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getTelegramCampaigns();
      setCampaigns(data);
    } catch (err) {
      setLoadError(getErrorMessage(err, tlNow('تعذر تحميل الحملات.')));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canView) void loadCampaigns();
    else setLoading(false);
  }, [canView, loadCampaigns]);

  const loadEmployees = useCallback(async () => {
    setEmployeeLoadState('loading');
    try {
      const rows = await employeeService.getActiveEmployees();
      setEmployeeOptions(rows.map((row) => ({ value: row.id, label: row.name })));
      setEmployeeLoadState('loaded');
    } catch {
      setEmployeeLoadState('failed');
    }
  }, []);

  useEffect(() => {
    if (targetMode === 'selected' && canEdit && employeeLoadState === 'idle') void loadEmployees();
  }, [targetMode, canEdit, employeeLoadState, loadEmployees]);

  const toggleField = (value: TelegramCampaignRequestedField) => {
    setFields((current) => {
      const next = new Set(current);
      if (next.has(value)) next.delete(value); else next.add(value);
      return next;
    });
  };

  const toggleDocument = (value: TelegramCampaignRequestedDocument) => {
    setDocuments((current) => {
      const next = new Set(current);
      if (next.has(value)) next.delete(value); else next.add(value);
      return next;
    });
  };

  const canSubmitCreate = title.trim().length > 0
    && (fields.size > 0 || documents.size > 0)
    && (targetMode === 'all' || selectedEmployeeIds.length > 0);

  const handleCreate = async () => {
    if (!canEdit || !canSubmitCreate) return;
    setCreating(true);
    setCreateResult(null);
    try {
      const result = await createTelegramCampaign({
        title: title.trim(),
        requestedFields: fields.size > 0 ? [...fields] : undefined,
        requestedDocuments: documents.size > 0 ? [...documents] : undefined,
        targetMode,
        employeeIds: targetMode === 'selected' ? selectedEmployeeIds : undefined,
      });
      setCreateResult({ targeted: result.targeted, eligible: result.eligible });
      toast({
        title: tl('تم إنشاء الحملة'),
        description: tl('استهدفت الحملة {{value}} موظف، منهم {{value2}} مؤهل لتلقي الرسالة.', { value: result.targeted.toLocaleString('en-US'), value2: result.eligible.toLocaleString('en-US') }),
      });
      setTitle('');
      setFields(new Set());
      setDocuments(new Set());
      setTargetMode('all');
      setSelectedEmployeeIds([]);
      void loadCampaigns();
    } catch (err) {
      toast({
        title: tl('تعذر إنشاء الحملة'),
        description: getErrorMessage(err),
        variant: 'destructive',
      });
    } finally {
      setCreating(false);
    }
  };

  const loadProgress = async (campaignId: string) => {
    setProgress(null);
    setProgressError(null);
    setProgressLoading(true);
    try {
      const result = await getTelegramCampaignProgress(campaignId);
      setProgress(result);
    } catch (err) {
      setProgressError(getErrorMessage(err, tl('تعذر تحميل تقدّم الحملة.')));
    } finally {
      setProgressLoading(false);
    }
  };

  const handleToggleExpand = (campaign: TelegramCampaign) => {
    if (!canView) return;
    if (expandedId === campaign.id) {
      setExpandedId(null);
      setProgress(null);
      return;
    }
    setExpandedId(campaign.id);
    void loadProgress(campaign.id);
  };

  const handleSend = async () => {
    if (!sendTarget || !canEdit) return;
    const campaignId = sendTarget.id;
    setSending(true);
    try {
      const result = await sendTelegramCampaign(campaignId);
      toast({
        title: tl('تم إرسال الحملة إلى {{value}} موظف', { value: result.sent.toLocaleString('en-US') }),
        description: result.failed || result.skipped
          ? tl('فشل {{value}} وتخطى النظام {{value2}} حساب غير مؤهل.', { value: result.failed.toLocaleString('en-US'), value2: result.skipped.toLocaleString('en-US') })
          : tl('وصلت الرسائل إلى جميع المستهدفين المؤهلين.'),
        variant: result.failed ? 'destructive' : undefined,
      });
      setSendTarget(null);
      await loadCampaigns();
      if (expandedId === campaignId) await loadProgress(campaignId);
    } catch (err) {
      toast({
        title: tl('تعذر إرسال الحملة'),
        description: getErrorMessage(err),
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  if (loadError) {
    return (
      <section role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
        <p className="text-sm font-bold text-destructive">{tl('تعذر عرض حملات التليجرام')}</p>
        <p className="mt-1 text-sm text-foreground">{loadError}</p>
        <Button className="mt-3" size="sm" variant="outline" onClick={() => void loadCampaigns()}>
          <RefreshCw />{' '}{tl('إعادة المحاولة')}
        </Button>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {canEdit && (
        <Card className="shadow-sm border">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <Plus className="h-5 w-5 text-primary" />{' '}{tl('إنشاء حملة جديدة')}
            </CardTitle>
            <CardDescription>
              {tl('اطلب من مجموعة من الموظفين تأكيد أو تحديث بياناتهم ومستنداتهم عبر البوت.')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="campaign-title" className="text-xs font-bold">{tl('عنوان الحملة')}</Label>
              <Input
                id="campaign-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={tl('مثال: تحديث بيانات المناديب لعام 2026')}
                className="text-sm"
              />
            </div>

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-xs font-bold">{tl('الحقول المطلوب تأكيدها')}</legend>
              <div className="flex flex-wrap gap-3">
                {FIELD_OPTIONS.map((opt) => (
                  <Checkbox
                    key={opt.value}
                    checked={fields.has(opt.value)}
                    onCheckedChange={() => toggleField(opt.value)}
                  >
                    {opt.label}
                  </Checkbox>
                ))}
              </div>
            </fieldset>

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-xs font-bold">{tl('المستندات المطلوب تجديدها')}</legend>
              <div className="flex flex-wrap gap-3">
                {DOCUMENT_OPTIONS.map((opt) => (
                  <Checkbox
                    key={opt.value}
                    checked={documents.has(opt.value)}
                    onCheckedChange={() => toggleDocument(opt.value)}
                  >
                    {opt.label}
                  </Checkbox>
                ))}
              </div>
            </fieldset>

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-xs font-bold">{tl('نطاق المستهدفين')}</legend>
              <div className="flex gap-2" role="group" aria-label={tl('اختيار نطاق المستهدفين')}>
                <Button
                  type="button"
                  size="sm"
                  variant={targetMode === 'all' ? 'default' : 'outline'}
                  onClick={() => setTargetMode('all')}
                  className="flex-1"
                >
                  {tl('الكل')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={targetMode === 'selected' ? 'default' : 'outline'}
                  onClick={() => setTargetMode('selected')}
                  className="flex-1"
                >
                  {tl('محددون')}
                </Button>
              </div>
            </fieldset>

            {targetMode === 'selected' && (
              <div className="space-y-2">
                <Label className="text-xs font-bold">{tl('الموظفون المستهدفون')}</Label>
                {employeeLoadState === 'failed' && (
                  <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
                    {tl('تعذر تحميل الموظفين.')}
                    <Button type="button" size="sm" variant="outline" onClick={() => void loadEmployees()}>{tl('إعادة المحاولة')}</Button>
                  </div>
                )}
                <MultiSelect
                  options={employeeOptions}
                  value={selectedEmployeeIds}
                  onChange={setSelectedEmployeeIds}
                  placeholder={employeesLoading ? tl('جارِ تحميل الموظفين...') : tl('اختر موظفًا واحدًا أو أكثر')}
                  searchPlaceholder={tl('ابحث باسم الموظف')}
                  emptyText={tl('لا توجد نتائج')}
                  disabled={employeesLoading}
                  bulkActions={{ selectAll: tl('تحديد الكل'), clear: tl('مسح التحديد') }}
                />
              </div>
            )}

            {createResult && (
              <div className="flex flex-wrap gap-3 rounded-lg bg-muted/55 px-3 py-2.5 text-sm">
                <span className="font-semibold text-foreground">
                  {tl('استهدفت الحملة')}{' '}<span className="font-mono">{createResult.targeted.toLocaleString('en-US')}</span>{' '}{tl('موظف')}
                </span>
                <span className="text-muted-foreground">
                  {tl('منهم')}{' '}<span className="font-mono">{createResult.eligible.toLocaleString('en-US')}</span>{' '}{tl('مؤهل للإرسال')}
                </span>
              </div>
            )}

            <Button
              className="w-full gap-2"
              disabled={!canSubmitCreate || creating}
              onClick={() => void handleCreate()}
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {creating ? tl('جارٍ الإنشاء...') : tl('إنشاء الحملة')}
            </Button>
          </CardContent>
        </Card>
      )}

      <Card className="shadow-sm border">
        <CardHeader className="flex flex-row items-center justify-between gap-4 pb-4">
          <div>
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-primary" />{' '}{tl('الحملات الحالية')}
            </CardTitle>
            <CardDescription>{tl('تابع تسليم كل حملة واستجابة المناديب لها.')}</CardDescription>
          </div>
          <Button variant="outline" size="icon" aria-label={tl('تحديث حملات البيانات')} onClick={() => void loadCampaigns()} disabled={loading}>
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          </Button>
        </CardHeader>
        <CardContent>
          {loading ? (
            <SkeletonPage label={tl('جارِ تحميل الحملات...')} variant="section" />
          ) : campaigns.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground border-2 border-dashed rounded-xl bg-slate-50/50 dark:bg-slate-900/50">
              <Megaphone className="h-10 w-10 mx-auto mb-2 opacity-60" />
              <p className="font-semibold text-base">{tl('لا توجد حملات بعد')}</p>
              <p className="text-sm">{tl('أنشئ حملة جديدة لطلب تحديث بيانات المناديب.')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm border-collapse">
                <thead>
                  <tr className="border-b bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 font-semibold">
                    <th className="py-3 px-4">{tl('العنوان')}</th>
                    <th className="py-3 px-4">{tl('النطاق المطلوب')}</th>
                    <th className="py-3 px-4">{tl('المستهدفون')}</th>
                    <th className="py-3 px-4">{tl('الحالة')}</th>
                    <th className="py-3 px-4 text-center">{tl('الإجراءات')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {campaigns.map((campaign) => (
                    <Fragment key={campaign.id}>
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-3.5 px-4 font-bold">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-auto gap-1.5 p-0 text-start font-bold hover:bg-transparent hover:text-primary"
                            onClick={() => handleToggleExpand(campaign)}
                          >
                            <ChevronDown
                              className={cn('h-3.5 w-3.5 shrink-0 transition-transform', expandedId === campaign.id && 'rotate-180')}
                            />
                            {campaign.title}
                          </Button>
                        </td>
                        <td className="py-3.5 px-4 max-w-xs text-xs text-muted-foreground">
                          {describeCampaignScope(campaign)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-muted-foreground">
                          {campaign.target_mode === 'all' ? tl('الكل') : tl('محددون')}
                        </td>
                        <td className="py-3.5 px-4">
                          <Badge variant="outline" className={cn('gap-1', STATUS_CLASS[campaign.status])}>
                            {campaign.status === 'completed' && <CheckCircle2 className="h-3 w-3" />}
                            {campaign.status === 'cancelled' && <XCircle className="h-3 w-3" />}
                            {STATUS_LABELS[campaign.status]}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {canEdit && campaign.status === 'draft' && (
                            <Button
                              size="sm"
                              className="h-8 gap-1 px-3 text-xs font-bold"
                              onClick={() => setSendTarget(campaign)}
                            >
                              <Send className="h-3.5 w-3.5" />{' '}{tl('إرسال')}
                            </Button>
                          )}
                        </td>
                      </tr>
                      {expandedId === campaign.id && (
                        <tr>
                          <td colSpan={5} className="bg-muted/25 px-4 py-4">
                            {progressLoading ? (
                              <SkeletonPage label={tl('جارِ تحميل التقدّم...')} variant="section" className="p-0" />
                            ) : progressError ? (
                              <p role="alert" className="text-sm font-semibold text-destructive">{progressError}</p>
                            ) : progress ? (
                              <div className="grid grid-cols-1 gap-2 md:grid-cols-4 lg:grid-cols-8">
                                <StatBox label={tl('مستهدف')} value={progress.targeted} />
                                <StatBox label={tl('تم التسليم')} value={progress.delivery.sent ?? 0} className="text-success" />
                                <StatBox label={tl('فشل التسليم')} value={progress.delivery.failed ?? 0} className="text-destructive" />
                                <StatBox label={tl('تخطّي')} value={progress.delivery.skipped ?? 0} className="text-muted-foreground" />
                                <StatBox label={tl('بانتظار التسليم')} value={progress.delivery.pending ?? 0} />
                                <StatBox label={tl('استجاب')} value={progress.responded} />
                                <StatBox label={tl('بانتظار القرار')} value={progress.responses.pending ?? 0} className="text-warning" />
                                <StatBox label={tl('مقبول')} value={progress.responses.resolved ?? 0} className="text-success" />
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={sendTarget !== null} onOpenChange={(open) => !open && setSendTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tl('تأكيد إرسال الحملة')}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  {tl('سيُرسل النظام رسالة إلى كل مستهدف مؤهل في حملة{{value}}', { value: ' ' })}
                  <strong className="font-bold text-foreground">{sendTarget?.title}</strong>{tl('. لا يمكن سحب الرسائل بعد وصولها.')}
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>{tl('إلغاء')}</AlertDialogCancel>
            <AlertDialogAction disabled={sending} onClick={() => void handleSend()}>
              <Send />{' '}{tl('تأكيد الإرسال')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
