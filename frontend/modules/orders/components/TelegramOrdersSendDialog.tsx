import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Search, Send, Users } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Alert, AlertDescription, AlertTitle } from '@shared/components/ui/alert';
import { Badge } from '@shared/components/ui/badge';
import { Button } from '@shared/components/ui/button';
import { Checkbox } from '@shared/components/ui/checkbox';
import { DateField } from '@shared/components/ui/date-field';
import { Input } from '@shared/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@shared/components/ui/radio-group';
import { ScrollArea } from '@shared/components/ui/scroll-area';
import { toast } from '@shared/components/ui/sonner';
import { cn } from '@shared/lib/utils';
import { logError } from '@shared/lib/logger';
import { TOAST_ERROR_GENERIC } from '@shared/lib/toastMessages';
import { getErrorMessage } from '@services/serviceError';
import type { Employee } from '@modules/orders/types';
import { describeRiderBatch, RIDER_SKIP_LABELS } from '@modules/orders/lib/riderBatchReport';
import {
  RIDER_BATCH_MAX,
  type RiderBatchParams,
  type RiderBatchResult,
  type RiderDailyPreviewResult,
  type RiderDailyPreviewRow,
} from '@services/telegramService';
import { tl, useTl } from '@app/i18n/literals';

type RecipientMode = 'all' | 'filtered' | 'selected';

type PreviewRequest = Omit<RiderBatchParams, 'force'>;

type Props = Readonly<{
  open: boolean;
  employees: Employee[];
  filteredEmployees: Employee[];
  onCancel: () => void;
  onPreview: (request: PreviewRequest) => Promise<RiderDailyPreviewResult>;
  onSend: (request: RiderBatchParams) => Promise<RiderBatchResult>;
}>;

const RIYADH_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Riyadh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const toIsoUtcDate = (date: Date) => [
  date.getUTCFullYear(),
  String(date.getUTCMonth() + 1).padStart(2, '0'),
  String(date.getUTCDate()).padStart(2, '0'),
].join('-');

export const currentBusinessDate = (now = new Date()) => {
  const parts = Object.fromEntries(
    RIYADH_DATE_FORMATTER
      .formatToParts(now)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]),
  );
  return [parts.year, String(parts.month).padStart(2, '0'), String(parts.day).padStart(2, '0')].join('-');
};

export const previousBusinessDate = (now = new Date()) => {
  const currentDate = currentBusinessDate(now);
  const [year, month, day] = currentDate.split('-').map(Number);
  const businessDate = new Date(Date.UTC(year, month - 1, day));
  businessDate.setUTCDate(businessDate.getUTCDate() - 1);
  return toIsoUtcDate(businessDate);
};

const STATUS_LABELS: Record<RiderDailyPreviewRow['status'], string> = {
  get ready() { return tl('جاهز للإرسال'); },
  get already_sent() { return tl('سبق الإرسال أو جارٍ تنفيذه'); },
  ...RIDER_SKIP_LABELS,
};

const statusClassName = (status: RiderDailyPreviewRow['status']) => {
  if (status === 'ready') return 'border-success/30 bg-success/10 text-success';
  if (status === 'already_sent') return 'border-warning/30 bg-warning/10 text-warning';
  return 'border-muted-foreground/20 bg-muted text-muted-foreground';
};

const configurationMessage = (issue: RiderDailyPreviewResult['configuration_issue']) => {
  if (issue === 'bot_not_configured') return tl('رمز بوت تيليجرام غير مُعدّ. راجع الإعدادات قبل الإرسال.');
  if (issue === 'notifications_disabled') return tl('إشعارات تيليجرام موقوفة من الإعدادات.');
  return null;
};

function RecipientModeOption(props: Readonly<{
  id: RecipientMode;
  title: string;
  description: string;
  count: number;
  selected: boolean;
}>) {
  return (
    <RadioGroupItem
      value={props.id}
      className={cn(
        'flex min-h-14 w-full max-w-none cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2.5 transition-colors hover:border-primary/40',
        props.selected && 'border-primary bg-primary/5',
      )}
      classNames={{ labelWrapper: 'ms-0 me-0 min-w-0 flex-1' }}
    >
      <span className="flex min-w-0 flex-1 items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-foreground">{props.title}</span>
          <span className="block text-xs leading-5 text-muted-foreground">{props.description}</span>
        </span>
        <Badge variant="outline" className="font-mono tabular-nums">
          {props.count}
        </Badge>
      </span>
    </RadioGroupItem>
  );
}

function PreviewSummary({ preview }: Readonly<{ preview: RiderDailyPreviewResult }>) {
  const tl = useTl();
  const items = [
    { label: tl('جاهز الآن'), value: preview.ready, className: 'text-success' },
    { label: tl('سبق الإرسال'), value: preview.already_sent, className: 'text-warning' },
    { label: tl('طلبات اليوم = صفر'), value: preview.zero_orders, className: 'text-destructive' },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-2" aria-label={tl('ملخص المعاينة')}>
      {items.map((item) => (
        <div key={item.label} className="rounded-lg border bg-card px-3 py-2.5">
          <div className={cn('font-mono text-xl font-bold tabular-nums', item.className)}>{item.value}</div>
          <div className="text-xs text-muted-foreground">{item.label}</div>
        </div>
      ))}
    </div>
  );
}

function PreviewTable({ rows }: Readonly<{ rows: RiderDailyPreviewRow[] }>) {
  const tl = useTl();
  return (
    <div className="overflow-hidden rounded-lg border">
      <ScrollArea className="h-[250px]">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="sticky top-0 z-10 bg-muted/95 text-xs text-muted-foreground backdrop-blur-sm">
            <tr>
              <th scope="col" className="px-3 py-2 text-start font-medium">{tl('المندوب')}</th>
              <th scope="col" className="px-3 py-2 text-center font-medium">{tl('طلبات اليوم')}</th>
              <th scope="col" className="px-3 py-2 text-center font-medium">{tl('إجمالي الشهر')}</th>
              <th scope="col" className="px-3 py-2 text-center font-medium">{tl('التارجت')}</th>
              <th scope="col" className="px-3 py-2 text-center font-medium">{tl('المتبقي')}</th>
              <th scope="col" className="px-3 py-2 text-start font-medium">{tl('الحالة')}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => (
              <tr key={row.employee_id} className={cn(row.status === 'ready' && row.daily_orders === 0 && 'bg-warning/5')}>
                <td className="px-3 py-2 font-medium">{row.employee_name}</td>
                <td className="px-3 py-2 text-center font-mono tabular-nums">{row.daily_orders}</td>
                <td className="px-3 py-2 text-center font-mono tabular-nums">{row.month_total}</td>
                <td className="px-3 py-2 text-center font-mono tabular-nums">{row.target_orders}</td>
                <td className="px-3 py-2 text-center font-mono tabular-nums">{row.remaining_orders}</td>
                <td className="px-3 py-2">
                  <Badge variant="outline" className={cn('whitespace-nowrap', statusClassName(row.status))}>
                    {STATUS_LABELS[row.status]}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
    </div>
  );
}

export function TelegramOrdersSendDialog({
  open,
  employees,
  filteredEmployees,
  onCancel,
  onPreview,
  onSend,
}: Props) {
  const tl = useTl();
  const [notificationDate, setNotificationDate] = useState('');
  const [recipientMode, setRecipientMode] = useState<RecipientMode>('filtered');
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<Set<string>>(new Set());
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [preview, setPreview] = useState<RiderDailyPreviewResult | null>(null);
  const [previewRequest, setPreviewRequest] = useState<PreviewRequest | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const requestVersionRef = useRef(0);
  const sendInFlightRef = useRef(false);
  const latestBusinessDate = currentBusinessDate();

  useEffect(() => {
    requestVersionRef.current += 1;
    if (!open) return;
    setNotificationDate(previousBusinessDate());
    setRecipientMode('filtered');
    setSelectedEmployeeIds(new Set());
    setEmployeeSearch('');
    setPreview(null);
    setPreviewRequest(null);
    setLoadingPreview(false);
    setSending(false);
  }, [open]);

  const visibleManualEmployees = useMemo(() => {
    const normalizedSearch = employeeSearch.trim().toLocaleLowerCase('ar');
    if (!normalizedSearch) return employees;
    return employees.filter((employee) => employee.name.toLocaleLowerCase('ar').includes(normalizedSearch));
  }, [employeeSearch, employees]);

  const recipientIds = useMemo(() => {
    if (recipientMode === 'all') return employees.map((employee) => employee.id);
    if (recipientMode === 'filtered') return filteredEmployees.map((employee) => employee.id);
    return employees
      .filter((employee) => selectedEmployeeIds.has(employee.id))
      .map((employee) => employee.id);
  }, [employees, filteredEmployees, recipientMode, selectedEmployeeIds]);

  const invalidatePreview = () => {
    requestVersionRef.current += 1;
    setPreview(null);
    setPreviewRequest(null);
  };

  const updateRecipientMode = (mode: string) => {
    setRecipientMode(mode as RecipientMode);
    invalidatePreview();
  };

  const updateNotificationDate = (date: string) => {
    setNotificationDate(date);
    invalidatePreview();
  };

  const toggleEmployee = (employeeId: string, checked: boolean) => {
    setSelectedEmployeeIds((current) => {
      const next = new Set(current);
      if (checked) next.add(employeeId);
      else next.delete(employeeId);
      return next;
    });
    invalidatePreview();
  };

  const setVisibleManualSelection = (selected: boolean) => {
    setSelectedEmployeeIds((current) => {
      const next = new Set(current);
      for (const employee of visibleManualEmployees) {
        if (selected) next.add(employee.id);
        else next.delete(employee.id);
      }
      return next;
    });
    invalidatePreview();
  };

  const handlePreview = async () => {
    if (!notificationDate || recipientIds.length === 0 || recipientIds.length > RIDER_BATCH_MAX) return;
    const request = { employeeIds: recipientIds, notificationDate };
    const requestVersion = requestVersionRef.current + 1;
    requestVersionRef.current = requestVersion;
    setLoadingPreview(true);
    setPreview(null);
    setPreviewRequest(null);

    try {
      const result = await onPreview(request);
      if (requestVersion !== requestVersionRef.current) return;
      setPreview(result);
      setPreviewRequest(request);
    } catch (error) {
      if (requestVersion !== requestVersionRef.current) return;
      logError('[TelegramOrdersSendDialog] preview failed', error);
      toast.error(TOAST_ERROR_GENERIC, {
        description: getErrorMessage(error, tl('تعذر تحميل معاينة إشعارات الطلبات')),
      });
    } finally {
      if (requestVersion === requestVersionRef.current) setLoadingPreview(false);
    }
  };

  function showBatchNotices(result: RiderBatchResult, request: PreviewRequest) {
    for (const notice of describeRiderBatch(result)) {
      const options = notice.kind === 'already_sent'
        ? {
          description: notice.description,
          action: {
            label: tl('إعادة الإرسال'),
            onClick: () => { void executeSend({ ...request, force: true }); },
          },
        }
        : { description: notice.description };
      toast[notice.tone](notice.message, options);
    }
  }

  async function executeSend(request: RiderBatchParams) {
    if (sendInFlightRef.current) return;
    sendInFlightRef.current = true;
    setSending(true);
    try {
      const result = await onSend(request);
      showBatchNotices(result, request);
      onCancel();
    } catch (error) {
      logError('[TelegramOrdersSendDialog] send failed', error);
      toast.error(TOAST_ERROR_GENERIC, {
        description: getErrorMessage(error, tl('فشل إرسال إشعارات الطلبات عبر تيليجرام')),
      });
    } finally {
      sendInFlightRef.current = false;
      setSending(false);
    }
  }

  const skippedCount = preview
    ? preview.requested - preview.ready - preview.already_sent
    : 0;
  const configurationError = preview ? configurationMessage(preview.configuration_issue) : null;
  const hasValidNotificationDate = Boolean(notificationDate && notificationDate <= latestBusinessDate);
  const canExecute = Boolean(
    previewRequest
    && preview
    && preview.can_send
    && preview.ready + preview.already_sent > 0,
  );

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onCancel()}>
      <DialogContent className="max-h-[92vh] w-[calc(100%-1rem)] overflow-y-auto p-4 sm:max-w-4xl sm:p-6" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="h-5 w-5 text-primary" />
            {tl('إرسال ملخص الطلبات عبر تيليجرام')}
          </DialogTitle>
          <DialogDescription>
            {tl('الإرسال يدوي. اختر يوم الطلبات والمستلمين، ثم راجع الأرقام الفعلية قبل التأكيد.')}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <DateField
            label={tl('تاريخ الطلبات داخل الرسالة')}
            value={notificationDate}
            onChange={updateNotificationDate}
            maxValue={latestBusinessDate}
            isRequired
            isInvalid={!hasValidNotificationDate}
            errorMessage={notificationDate > latestBusinessDate ? tl('لا يمكن إرسال طلبات بتاريخ مستقبلي') : tl('اختر تاريخ الطلبات')}
          />

          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-bold">{tl('المستلمون')}</legend>
            <RadioGroup value={recipientMode} onValueChange={updateRecipientMode} className="grid gap-2 md:grid-cols-3">
              <RecipientModeOption
                id="filtered"
                title={tl('نتائج الفلتر الحالية')}
                description={tl('نفس المناديب الظاهرين الآن في جدول الطلبات.')}
                count={filteredEmployees.length}
                selected={recipientMode === 'filtered'}
              />
              <RecipientModeOption
                id="all"
                title={tl('جميع مناديب الشهر')}
                description={tl('كل من يظهر في بيانات شهر الطلبات قبل البحث والفلاتر.')}
                count={employees.length}
                selected={recipientMode === 'all'}
              />
              <RecipientModeOption
                id="selected"
                title={tl('اختيار يدوي')}
                description={tl('حدد أسماء بعينها قبل تحميل المعاينة.')}
                count={selectedEmployeeIds.size}
                selected={recipientMode === 'selected'}
              />
            </RadioGroup>
          </fieldset>

          {recipientMode === 'selected' && (
            <div className="rounded-lg border bg-muted/20 p-3">
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={employeeSearch}
                    onChange={(event) => setEmployeeSearch(event.target.value)}
                    placeholder={tl('ابحث باسم المندوب')}
                    aria-label={tl('البحث في المناديب')}
                    className="h-10 ps-9"
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setVisibleManualSelection(true)}>
                    {tl('اختيار المعروض')}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setVisibleManualSelection(false)}>
                    {tl('إلغاء المعروض')}
                  </Button>
                </div>
              </div>
              <ScrollArea className="mt-3 h-44 rounded-md border bg-background">
                <div className="grid gap-1 p-2 sm:grid-cols-2">
                  {visibleManualEmployees.map((employee) => (
                    <Checkbox
                      key={employee.id}
                      className="flex min-h-11 w-full max-w-none cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted"
                      classNames={{ label: "min-w-0" }}
                      checked={selectedEmployeeIds.has(employee.id)}
                      onCheckedChange={(checked) => toggleEmployee(employee.id, checked === true)}
                    >
                      <span className="truncate text-sm font-medium">{employee.name}</span>
                    </Checkbox>
                  ))}
                  {visibleManualEmployees.length === 0 && (
                    <p className="col-span-full py-6 text-center text-sm text-muted-foreground">{tl('لا توجد نتائج.')}</p>
                  )}
                </div>
              </ScrollArea>
            </div>
          )}

          {recipientIds.length === 0 && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>{tl('لا يوجد مستلمون')}</AlertTitle>
              <AlertDescription>{tl('غيّر نطاق المستلمين أو اختر مندوبًا واحدًا على الأقل.')}</AlertDescription>
            </Alert>
          )}
          {recipientIds.length > RIDER_BATCH_MAX && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>{tl('عدد المستلمين أكبر من الحد')}</AlertTitle>
              <AlertDescription>{tl('الحد الأقصى للدفعة الواحدة هو {{RIDER_BATCH_MAX}} مندوب.', { RIDER_BATCH_MAX })}</AlertDescription>
            </Alert>
          )}

          {preview && (
            <section className="grid gap-3" aria-labelledby="telegram-preview-title">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 id="telegram-preview-title" className="font-bold">{tl('معاينة يوم {{date}}', { date: preview.date })}</h3>
                  <p className="text-xs text-muted-foreground">
                    {tl('الأرقام من قاعدة البيانات لحظة تحميل المعاينة، وليست من الخلايا الظاهرة فقط.')}
                  </p>
                </div>
                <Badge variant="secondary" className="gap-1.5 font-mono tabular-nums">
                  <Users className="h-3.5 w-3.5" />{' '}{tl('{{requested}} مستلم', { requested: preview.requested })}
                </Badge>
              </div>
              <PreviewSummary preview={preview} />
              {preview.zero_orders > 0 && (
                <Alert>
                  <AlertCircle className="h-4 w-4 text-warning" />
                  <AlertTitle>{tl('راجع الحالات ذات الصفر')}</AlertTitle>
                  <AlertDescription>
                    {tl('سيصل إلى {{zero_orders}} مندوب أن طلبات يوم {{date}} تساوي صفر. تأكد أن هذا هو يوم العمل المقصود.', { zero_orders: preview.zero_orders, date: preview.date })}
                  </AlertDescription>
                </Alert>
              )}
              {configurationError && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>{tl('الإرسال غير متاح')}</AlertTitle>
                  <AlertDescription>{configurationError}</AlertDescription>
                </Alert>
              )}
              {skippedCount > 0 && (
                <p className="text-xs text-muted-foreground">
                  {tl('لن يُرسل إلى {{skippedCount}} مستلم لعدم الأهلية أو لعدم وجود السجل.', { skippedCount })}
                </p>
              )}
              <PreviewTable rows={preview.rows} />
            </section>
          )}
        </div>

        <DialogFooter className="gap-2 border-t pt-4">
          <Button variant="outline" onClick={onCancel} disabled={sending}>{tl('إلغاء')}</Button>
          {!preview && (
            <Button
              onClick={() => { void handlePreview(); }}
              disabled={loadingPreview || !hasValidNotificationDate || recipientIds.length === 0 || recipientIds.length > RIDER_BATCH_MAX}
              className="gap-2"
            >
              {loadingPreview ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {loadingPreview ? tl('جاري تحميل المعاينة...') : tl('معاينة {{recipientIdsCount}} مستلم', { recipientIdsCount: recipientIds.length })}
            </Button>
          )}
          {preview && (
            <>
              <Button variant="outline" onClick={invalidatePreview} disabled={sending}>{tl('تعديل الاختيارات')}</Button>
              <Button
                onClick={() => previewRequest && void executeSend(previewRequest)}
                disabled={!canExecute || sending}
                className="gap-2"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {sending ? tl('جاري الإرسال...') : tl('تأكيد الإرسال ({{ready}} جديد)', { ready: preview.ready })}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
