import { scrollRegionProps } from '@shared/components/ui/table-scroll-region';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  MessageCircleMore,
  RefreshCw,
  Search,
  Send,
  Users,
} from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Input } from '@shared/components/ui/input';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { Badge } from '@shared/components/ui/badge';
import { Skeleton } from '@shared/components/ui/skeleton';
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
import {
  getTelegramAudience,
  sendTelegramBroadcast,
  type TelegramAudienceResult,
  type TelegramAudienceRow,
} from '@services/telegramService';
import { cn } from '@shared/lib/utils';
import { ARABIC_LOCALE } from '@shared/lib/formatters';
import { tl, useTl, tl as tlNow } from '@app/i18n/literals';

const EMPLOYEE_NAME_PLACEHOLDER = '{EMPLOYEE_NAME}';
const DEFAULT_BROADCAST = `مرحبًا ${EMPLOYEE_NAME_PLACEHOLDER}،\n`;

const ACTION_LABELS: Record<string, string> = {
  get menu() { return tl('فتح القائمة'); },
  get orders() { return tl('استعلام عن الطلبات'); },
  get month() { return tl('ملخص الشهر'); },
  get target() { return tl('التارجت والمتبقي'); },
  get attendance() { return tl('الحضور والانصراف'); },
  get attendance_correction() { return tl('طلب تصحيح حضور'); },
  get vehicle() { return tl('بيانات المركبة'); },
  get vehicle_fault() { return tl('إبلاغ عن عطل'); },
  get documents() { return tl('المستندات'); },
  get violations() { return tl('المخالفات'); },
  get performance() { return tl('الأداء'); },
  get iban_update() { return tl('طلب تعديل الآيبان'); },
  get violation_acknowledgement() { return tl('تأكيد الاطلاع على مخالفة'); },
};

const usageDateFormatter = new Intl.DateTimeFormat(ARABIC_LOCALE, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatUsageDate(value: string | null) {
  if (!value) return tl('لم يستخدم البوت بعد');
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? tl('غير متاح') : usageDateFormatter.format(date);
}

function usageLabel(row: TelegramAudienceRow) {
  if (!row.last_action) return tl('لا يوجد نشاط مسجل');
  return ACTION_LABELS[row.last_action] ?? row.last_action.replaceAll('_', ' ');
}

function isValidBroadcastMessage(message: string) {
  return message.trim().length > 0
    && message.length <= 3_900
    && message.includes(EMPLOYEE_NAME_PLACEHOLDER);
}

function AudienceSkeleton() {
  const tl = useTl();
  return (
    <div className="space-y-3" aria-label={tl('جارٍ تحميل مستخدمي تليجرام')}>
      <Skeleton className="h-16 w-full rounded-xl" />
      <Skeleton className="h-10 w-full rounded-lg" />
      <Skeleton className="h-32 w-full rounded-xl" />
    </div>
  );
}

interface TelegramAudiencePanelProps {
  canEdit: boolean;
  canSend: boolean;
}

export default function TelegramAudiencePanel({ canEdit, canSend }: TelegramAudiencePanelProps) {
  const tl = useTl();
  const { toast } = useToast();
  const [audience, setAudience] = useState<TelegramAudienceResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectionMode, setSelectionMode] = useState<'all' | 'selected'>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [message, setMessage] = useState(DEFAULT_BROADCAST);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const loadAudience = useCallback(async (background = false) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);
    try {
      const loadedAudience = await getTelegramAudience();
      setAudience(loadedAudience);
      setSelectedIds((current) => {
        const availableIds = new Set(loadedAudience.rows.filter((row) => row.eligible).map((row) => row.employee_id));
        return new Set([...current].filter((id) => availableIds.has(id)));
      });
    } catch (error) {
      setLoadError(getErrorMessage(error, tlNow('تعذر تحميل مستخدمي بوت التليجرام.')));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAudience();
  }, [loadAudience]);

  const filteredRows = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('ar');
    if (!normalized) return audience?.rows ?? [];
    return (audience?.rows ?? []).filter((row) => (
      row.employee_name.toLocaleLowerCase('ar').includes(normalized)
      || row.telegram_username?.toLocaleLowerCase('en').includes(normalized)
    ));
  }, [audience?.rows, query]);

  const eligibleRows = useMemo(
    () => (audience?.rows ?? []).filter((row) => row.eligible),
    [audience?.rows],
  );
  const selectedRows = useMemo(
    () => eligibleRows.filter((row) => selectedIds.has(row.employee_id)),
    [eligibleRows, selectedIds],
  );
  const recipientRows = selectionMode === 'all' ? eligibleRows : selectedRows;
  const previewEmployee = recipientRows[0]?.employee_name ?? 'أحمد محمد';
  const previewMessage = message.replaceAll(EMPLOYEE_NAME_PLACEHOLDER, previewEmployee);
  const hasNamePlaceholder = message.includes(EMPLOYEE_NAME_PLACEHOLDER);
  const messageValid = isValidBroadcastMessage(message);

  const toggleEmployee = (employeeId: string, checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(employeeId);
      else next.delete(employeeId);
      return next;
    });
  };

  const toggleVisible = (checked: boolean) => {
    const visibleIds = filteredRows.filter((row) => row.eligible).map((row) => row.employee_id);
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const id of visibleIds) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  const visibleEligible = filteredRows.filter((row) => row.eligible);
  const visibleSelected = visibleEligible.filter((row) => selectedIds.has(row.employee_id)).length;
  const allVisibleSelected = visibleEligible.length > 0 && visibleSelected === visibleEligible.length;
  const someVisibleSelected = visibleSelected > 0 && !allVisibleSelected;

  const handleBroadcast = async () => {
    setSending(true);
    try {
      const broadcastOutcome = await sendTelegramBroadcast({
        text: message.trim(),
        ...(selectionMode === 'selected'
          ? { employeeIds: selectedRows.map((row) => row.employee_id) }
          : {}),
      });
      const skipped = Object.values(broadcastOutcome.skipped).reduce((sum, value) => sum + value, 0);
      toast({
        title: tl('تم إرسال الرسالة إلى {{value}} موظف', { value: broadcastOutcome.sent.toLocaleString('en-US') }),
        description: broadcastOutcome.failed || skipped
          ? tl('فشل {{value}} وتخطى النظام {{value2}} حساب غير مؤهل.', { value: broadcastOutcome.failed.toLocaleString('en-US'), value2: skipped.toLocaleString('en-US') })
          : tl('وصلت الرسالة الشخصية إلى جميع المستلمين المحددين.'),
        variant: broadcastOutcome.failed ? 'destructive' : 'default',
      });
    } catch (error) {
      toast({
        title: tl('تعذر إرسال الرسالة الجماعية'),
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  if (loading) return <AudienceSkeleton />;

  if (loadError || !audience) {
    return (
      <section className="rounded-xl border border-destructive/30 bg-destructive/5 p-4" aria-live="polite">
        <p className="text-sm font-bold text-destructive">{tl('تعذر عرض مستخدمي بوت التليجرام')}</p>
        <p className="mt-1 text-sm text-foreground">{loadError}</p>
        <Button className="mt-3" size="sm" variant="outline" onClick={() => void loadAudience()}>
          <RefreshCw />{' '}{tl('إعادة المحاولة')}
        </Button>
      </section>
    );
  }

  return (
    <section className="space-y-5 rounded-xl border border-border bg-card p-4 sm:p-5" aria-labelledby="telegram-audience-title">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="telegram-audience-title" className="flex items-center gap-2 text-base font-bold text-foreground">
            <Users className="size-5 text-primary" />
            {tl('الموظفون المرتبطون بالبوت')}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {tl('تابع من استخدم البوت، وحدد المستلمين، ثم أرسل لكل موظف رسالة باسمه.')}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={refreshing}
          onClick={() => void loadAudience(true)}
          aria-label={tl('تحديث مستخدمي بوت التليجرام')}
        >
          <RefreshCw className={cn(refreshing && 'animate-spin')} />
          {tl('تحديث')}
        </Button>
      </header>

      <div className="flex flex-wrap divide-x divide-x-reverse divide-border rounded-xl bg-muted/55 px-2 py-3">
        <div className="min-w-32 flex-1 px-3">
          <p className="font-mono text-xl font-bold text-foreground">{audience.linked.toLocaleString('en-US')}</p>
          <p className="text-xs text-muted-foreground">{tl('حساب مرتبط')}</p>
        </div>
        <div className="min-w-32 flex-1 px-3">
          <p className="font-mono text-xl font-bold text-success">{audience.used.toLocaleString('en-US')}</p>
          <p className="text-xs text-muted-foreground">{tl('استخدموا البوت')}</p>
        </div>
        <div className="min-w-32 flex-1 px-3">
          <p className="font-mono text-xl font-bold text-primary">{audience.used_last_30_days.toLocaleString('en-US')}</p>
          <p className="text-xs text-muted-foreground">{tl('نشطوا خلال 30 يومًا')}</p>
        </div>
        <div className="min-w-32 flex-1 px-3">
          <p className="font-mono text-xl font-bold text-foreground">{audience.eligible.toLocaleString('en-US')}</p>
          <p className="text-xs text-muted-foreground">{tl('متاحون للإرسال')}</p>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute end-3 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={tl('ابحث باسم الموظف أو اسم مستخدم تليجرام')}
                className="pe-9"
              />
            </div>
            <Checkbox
              checked={allVisibleSelected ? true : someVisibleSelected ? 'indeterminate' : false}
              onCheckedChange={toggleVisible}
              disabled={!canEdit || visibleEligible.length === 0}
            >
              {tl('تحديد الظاهر ({{value}})', { value: visibleSelected.toLocaleString('en-US') })}
            </Checkbox>
          </div>

          <div className="max-h-[390px] overflow-auto rounded-xl border border-border" {...scrollRegionProps(tl('قائمة الموظفين المرتبطين بالتليجرام'))}>
            {filteredRows.length === 0 ? (
              <div className="grid min-h-32 place-items-center px-4 text-center text-sm text-muted-foreground">
                {tl('لا توجد حسابات مرتبطة تطابق البحث.')}
              </div>
            ) : (
              <ul className="divide-y divide-border" aria-label={tl('قائمة الموظفين المرتبطين بالتليجرام')}>
                {filteredRows.map((row) => (
                  <li key={row.employee_id} className="flex items-center gap-3 px-3 py-3 hover:bg-muted/35">
                    <Checkbox
                      checked={selectedIds.has(row.employee_id)}
                      onCheckedChange={(checked) => toggleEmployee(row.employee_id, checked)}
                      disabled={!canEdit || !row.eligible}
                      aria-label={tl('اختيار {{employee_name}}', { employee_name: row.employee_name })}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold text-foreground">{row.employee_name}</p>
                        {row.usage_count > 0 ? (
                          <Badge variant="outline" className="border-success/30 bg-success/10 text-success">
                            <CheckCircle2 className="size-3" />{' '}{tl('يستخدم البوت')}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground">{tl('لم يستخدم بعد')}</Badge>
                        )}
                        {!row.eligible && (
                          <Badge variant="outline" className="border-warning/35 bg-warning/10 text-foreground">
                            {tl('غير متاح للإرسال')}
                          </Badge>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span>{formatUsageDate(row.last_used_at)}</span>
                        <span>{usageLabel(row)}</span>
                        {row.telegram_username && <span dir="ltr">@{row.telegram_username}</span>}
                      </div>
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="font-mono text-sm font-bold text-foreground">{row.usage_count.toLocaleString('en-US')}</p>
                      <p className="text-xs text-muted-foreground">{tl('تفاعل')}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="space-y-4 border-t border-border pt-4 xl:border-s xl:border-t-0 xl:ps-5 xl:pt-0">
          <div>
            <h4 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <MessageCircleMore className="size-4 text-primary" />{' '}{tl('رسالة شخصية جماعية')}
            </h4>
            <p className="mt-1 text-xs text-muted-foreground">
              {tl('يستبدل النظام متغيّر الاسم باسم كل موظف قبل الإرسال.')}
            </p>
          </div>

          <div className="flex gap-2" role="group" aria-label={tl('اختيار نطاق المستلمين')}>
            <Button
              size="sm"
              variant={selectionMode === 'all' ? 'default' : 'outline'}
              onClick={() => setSelectionMode('all')}
              className="flex-1"
            >
              {tl('الجميع ({{value}})', { value: audience.eligible.toLocaleString('en-US') })}
            </Button>
            <Button
              size="sm"
              variant={selectionMode === 'selected' ? 'default' : 'outline'}
              onClick={() => setSelectionMode('selected')}
              className="flex-1"
            >
              {tl('المحددون ({{value}})', { value: selectedRows.length.toLocaleString('en-US') })}
            </Button>
          </div>

          <div className="space-y-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setMessage((current) => `${current}${current.endsWith(' ') ? '' : ' '}${EMPLOYEE_NAME_PLACEHOLDER}`)}
            >
              {tl('إضافة اسم الموظف')}
            </Button>
            <ResizableTextarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              minHeight={140}
              resizeMode="vertical"
              maxLength={3_900}
              placeholder={tl('اكتب الرسالة واستخدم {{EMPLOYEE_NAME_PLACEHOLDER}} للاسم', { EMPLOYEE_NAME_PLACEHOLDER })}
              aria-invalid={!hasNamePlaceholder}
            />
            <div className="flex items-start justify-between gap-3 text-xs">
              <p className={cn(hasNamePlaceholder ? 'text-muted-foreground' : 'font-semibold text-destructive')}>
                {hasNamePlaceholder ? tl('متغيّر الاسم موجود وسيُخصّص لكل موظف.') : tl('أضف {{EMPLOYEE_NAME_PLACEHOLDER}} قبل الإرسال.', { EMPLOYEE_NAME_PLACEHOLDER })}
              </p>
              <span className="shrink-0 font-mono text-muted-foreground">{message.length.toLocaleString('en-US')}/3900</span>
            </div>
          </div>

          <div className="rounded-lg bg-muted/55 p-3">
            <p className="mb-1 text-xs font-bold text-muted-foreground">{tl('معاينة باسم {{previewEmployee}}', { previewEmployee })}</p>
            <p className="whitespace-pre-wrap text-sm leading-6 text-foreground">{previewMessage || tl('اكتب الرسالة لعرض المعاينة.')}</p>
          </div>

          <Button
            className="w-full"
            disabled={!canEdit || !canSend || !messageValid || recipientRows.length === 0 || sending}
            onClick={() => setConfirmOpen(true)}
          >
            <Send />
            {sending ? tl('جارٍ الإرسال…') : tl('مراجعة الإرسال إلى {{value}}', { value: recipientRows.length.toLocaleString('en-US') })}
          </Button>
          {!canSend && (
            <p className="text-xs font-semibold text-foreground">
              {tl('احفظ توكن البوت وفعّل الخدمة قبل الإرسال الجماعي.')}
            </p>
          )}
        </div>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tl('تأكيد إرسال الرسالة الجماعية')}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  {tl('سيُرسل النظام نسخة شخصية باسم كل موظف إلى{{value}}', { value: ' ' })}
                  <strong className="font-mono text-foreground">{recipientRows.length.toLocaleString('en-US')}</strong>{tl('{{value}}حساب تليجرام. لا يمكن سحب الرسائل بعد وصولها.', { value: ' ' })}
                </p>
                <div className="rounded-lg bg-muted p-3 text-foreground">
                  <p className="whitespace-pre-wrap text-sm leading-6">{previewMessage}</p>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>{tl('إلغاء')}</AlertDialogCancel>
            <AlertDialogAction disabled={sending} onClick={() => void handleBroadcast()}>
              <Send />{' '}{tl('تأكيد الإرسال')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
