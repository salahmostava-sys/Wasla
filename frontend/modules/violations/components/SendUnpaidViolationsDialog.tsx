import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Send, Check, Copy, AlertCircle, Loader2 } from 'lucide-react';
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
import { ScrollArea } from '@shared/components/ui/scroll-area';
import { Textarea } from '@shared/components/ui/textarea';
import { toast } from '@shared/components/ui/sonner';
import { cn } from '@shared/lib/utils';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import {
  previewViolationNotices,
  sendViolationNotices,
  type ViolationNoticeRow,
  type ViolationNoticeStatus,
} from '@services/telegramService';
import type { ViolationRecord } from '@modules/violations/types/violation.types';
import { buildViolationCellText } from '@modules/violations/lib/violationTableColumns';
import {
  describeViolationNoticeBatch,
  VIOLATION_NOTICE_STATUS_LABELS,
} from '@modules/violations/lib/violationNoticeReport';
import { tl, useTl, tl as tlNow } from '@app/i18n/literals';

type Props = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  violations: ViolationRecord[];
}>;

/** The longest admin note the server accepts — keep in sync with requestValidation.js. */
const ADMIN_NOTE_MAX = 500;

export function buildRiderUnpaidMessage(employeeName: string, items: ViolationRecord[]): string {
  const totalAmount = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const lines = [
    // ui-audit-ignore-next-line emoji -- Telegram message body sent to the rider, not dashboard UI
    `⚠️ *تنبيه مخالفات مرورية غير مسددة*`,
    `المندوب: ${employeeName}`,
    `إجمالي المبلغ: ${totalAmount.toLocaleString('en-US')} ر.س (${items.length} مخالفة)`,
    ``,
    `*تفاصيل المخالفات:*`,
  ];

  items.forEach((item, idx) => {
    const cells = buildViolationCellText(item);
    lines.push(
      `${idx + 1}. رقم المخالفة: ${cells.number || 'غير محدد'}`,
      `   التاريخ: ${cells.incident_date || '—'}`,
      `   المبلغ: ${cells.amount ? cells.amount + ' ر.س' : '—'}`,
      `   الوصف: ${cells.description || '—'}`,
      `   الملاحظة: ${cells.notes || 'لا يوجد'}`
    );
  });

  lines.push(``, `يرجى المتابعة وسداد المبالغ المستحقة.`);

  return lines.join('\n');
}

const statusClassName = (status: ViolationNoticeStatus) => {
  if (status === 'ready') return 'border-success/30 bg-success/10 text-success';
  if (status === 'already_sent') return 'border-warning/30 bg-warning/10 text-warning';
  return 'border-muted-foreground/20 bg-muted text-muted-foreground';
};

const configurationMessage = (issue: 'bot_not_configured' | 'notifications_disabled' | null) => {
  if (issue === 'bot_not_configured') return tl('رمز بوت تليجرام غير مُعدّ. راجع الإعدادات قبل الإرسال.');
  if (issue === 'notifications_disabled') return tl('إشعارات تليجرام موقوفة من الإعدادات.');
  return null;
};

export function SendUnpaidViolationsDialog({ open, onOpenChange, violations }: Props) {
  const tl = useTl();
  const [selectedEmpIds, setSelectedEmpIds] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [sendingTelegram, setSendingTelegram] = useState(false);
  const [eligibility, setEligibility] = useState<Map<string, ViolationNoticeRow> | null>(null);
  const [configurationIssue, setConfigurationIssue] = useState<string | null>(null);
  const [loadingEligibility, setLoadingEligibility] = useState(false);
  const requestVersionRef = useRef(0);
  const sendInFlightRef = useRef(false);

  // Group unpaid violations by employee
  const unpaidByRider = useMemo(() => {
    const map = new Map<string, { employeeName: string; violations: ViolationRecord[] }>();

    violations
      .filter((v) => v.payment_status !== 'paid')
      .forEach((v) => {
        const empId = v.employee_id || 'unknown';
        const empName = v.employee_name || 'مندوب غير محدد';
        if (!map.has(empId)) {
          map.set(empId, { employeeName: empName, violations: [] });
        }
        map.get(empId)!.violations.push(v);
      });

    return Array.from(map.entries()).map(([empId, data]) => ({
      empId,
      employeeName: data.employeeName,
      items: data.violations,
      totalAmount: data.violations.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0),
    }));
  }, [violations]);

  // Keyed by content, not array identity: a background refetch of the violations
  // list produces a fresh array of the same riders, and re-running the effect on
  // that would wipe the note the operator is halfway through typing.
  const riderIdsKey = useMemo(
    () => unpaidByRider.map((rider) => rider.empId).join(','),
    [unpaidByRider],
  );
  const riderIds = useMemo(() => (riderIdsKey ? riderIdsKey.split(',') : []), [riderIdsKey]);

  /**
   * Reads who is actually reachable before anything is sent.
   *
   * Without this the operator only learns that a rider has no Telegram account, or
   * was already notified today, from a failure count after pressing send.
   */
  useEffect(() => {
    requestVersionRef.current += 1;
    if (!open) return;
    setAdminNote('');
    setCopiedId(null);
    setSendingTelegram(false);
    setEligibility(null);
    setConfigurationIssue(null);
    setSelectedEmpIds(new Set(riderIds));
    if (riderIds.length === 0) return;

    const requestVersion = requestVersionRef.current;
    setLoadingEligibility(true);
    previewViolationNotices({ employeeIds: riderIds })
      .then((preview) => {
        if (requestVersion !== requestVersionRef.current) return;
        setEligibility(new Map(preview.rows.map((row) => [row.employee_id, row])));
        setConfigurationIssue(configurationMessage(preview.configuration_issue));
        // Pre-select only who would actually receive it, so the default action is
        // never "send to a list that half of it cannot reach".
        setSelectedEmpIds(new Set(
          preview.rows.filter((row) => row.status === 'ready').map((row) => row.employee_id),
        ));
      })
      .catch((error: unknown) => {
        if (requestVersion !== requestVersionRef.current) return;
        logError('[SendUnpaidViolationsDialog] eligibility preview failed', error);
        toast.error(tlNow('تعذر قراءة حالة المناديب'), { description: getErrorMessage(error) });
      })
      .finally(() => {
        if (requestVersion === requestVersionRef.current) setLoadingEligibility(false);
      });
  }, [open, riderIds]);

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedEmpIds(new Set(riderIds));
    } else {
      setSelectedEmpIds(new Set());
    }
  };

  const toggleRider = (empId: string, checked: boolean) => {
    setSelectedEmpIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(empId);
      else next.delete(empId);
      return next;
    });
  };

  const handleCopyNotice = async (empId: string, employeeName: string, items: ViolationRecord[]) => {
    const text = buildRiderUnpaidMessage(employeeName, items);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(empId);
      toast.success(tl('تم نسخ نص الإشعار لحافظة الجهاز'));
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error(tl('فشل نسخ الإشعار'));
    }
  };

  /**
   * One request for every selected rider. The recipients are all that is sent —
   * the server reads each rider's own unpaid fines and notes, so the delivered
   * notice always matches the payroll record rather than the on-screen cells.
   */
  const executeSend = useCallback(async (employeeIds: string[], note: string, force: boolean) => {
    if (sendInFlightRef.current) return;
    sendInFlightRef.current = true;
    setSendingTelegram(true);
    try {
      const result = await sendViolationNotices({
        employeeIds,
        ...(note ? { note } : {}),
        ...(force ? { force: true } : {}),
      });
      for (const notice of describeViolationNoticeBatch(result)) {
        const options = notice.kind === 'already_sent'
          ? {
            description: notice.description,
            action: {
              label: tlNow('إعادة الإرسال'),
              onClick: () => { void executeSend(employeeIds, note, true); },
            },
          }
          : { description: notice.description };
        toast[notice.tone](notice.message, options);
      }
      if (result.sent > 0) onOpenChange(false);
    } catch (error) {
      logError('[SendUnpaidViolationsDialog] send failed', error);
      toast.error(tlNow('تعذر إرسال الإشعارات عبر تليجرام'), { description: getErrorMessage(error) });
    } finally {
      sendInFlightRef.current = false;
      setSendingTelegram(false);
    }
  }, [onOpenChange]);

  const handleSendTelegram = () => {
    // The send button is disabled with an empty selection; the hint beside it says why.
    if (selectedEmpIds.size === 0) return;
    void executeSend([...selectedEmpIds], adminNote.trim(), false);
  };

  const allSelected = unpaidByRider.length > 0 && selectedEmpIds.size === unpaidByRider.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl sm:max-w-2xl max-h-[85vh] flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Send className="text-primary size-5" />
            {tl('إرسال إشعارات المخالفات غير المسددة للمناديب')}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {tl('تخصيص وإرسال تفاصيل المخالفات المرورية التي لم يتم سدادها مع الملاحظات المدونة للمناديب المعنيين.')}
          </DialogDescription>
        </DialogHeader>

        {unpaidByRider.length === 0 ? (
          <div className="py-8 text-center text-muted-foreground text-sm flex flex-col items-center gap-2">
            <AlertCircle className="size-8 text-success opacity-60" />
            <p className="font-semibold text-foreground">{tl('لا توجد مخالفات غير مسددة')}</p>
            <p className="text-xs">{tl('جميع المخالفات المرحلة تم سدادها بالكامل.')}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3 overflow-hidden flex-1">
            {configurationIssue && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>{tl('الإرسال غير متاح')}</AlertTitle>
                <AlertDescription>{configurationIssue}</AlertDescription>
              </Alert>
            )}

            <Textarea
              label={tl('ملاحظة الإدارة (تُرسل مع هذا الإشعار فقط)')}
              placeholder={tl('مثال: يرجى سداد المخالفات قبل نهاية الشهر أو سيتم خصمها من الراتب.')}
              value={adminNote}
              onChange={(event) => setAdminNote(event.target.value.slice(0, ADMIN_NOTE_MAX))}
              rows={2}
              description={tl('{{adminNoteCount}} / {{ADMIN_NOTE_MAX}} — ملاحظة كل مخالفة تُرسل تلقائياً مع تفاصيلها.', { adminNoteCount: adminNote.length, ADMIN_NOTE_MAX })}
            />

            <div className="flex items-center justify-between border-b pb-2 px-1 text-xs">
              <label className="flex items-center gap-2 font-medium cursor-pointer">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(checked) => toggleSelectAll(checked === true)}
                />
                <span>{tl('تحديد الكل ({{unpaidByRiderCount}} مندوب)', { unpaidByRiderCount: unpaidByRider.length })}</span>
              </label>
              <span className="text-muted-foreground">
                {loadingEligibility
                  ? tl('جارٍ قراءة حالة المناديب...')
                  : tl('المحدد: {{size}} من {{unpaidByRiderCount}}', { size: selectedEmpIds.size, unpaidByRiderCount: unpaidByRider.length })}
              </span>
            </div>

            <ScrollArea className="flex-1 max-h-[50vh] ps-2">
              <div className="space-y-3">
                {unpaidByRider.map((rider) => {
                  const isChecked = selectedEmpIds.has(rider.empId);
                  const serverRow = eligibility?.get(rider.empId);
                  return (
                    <div
                      key={rider.empId}
                      className="rounded-xl border border-border/70 bg-card p-3 shadow-xs space-y-2 transition-colors hover:border-primary/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2.5 cursor-pointer font-semibold text-sm">
                          <Checkbox
                            checked={isChecked}
                            onCheckedChange={(c) => toggleRider(rider.empId, c === true)}
                          />
                          <span>{rider.employeeName}</span>
                        </label>
                        <div className="flex items-center gap-2">
                          {serverRow && (
                            <Badge
                              variant="outline"
                              className={cn('whitespace-nowrap text-xs', statusClassName(serverRow.status))}
                            >
                              {VIOLATION_NOTICE_STATUS_LABELS[serverRow.status]}
                            </Badge>
                          )}
                          <span className="text-xs font-bold text-destructive bg-destructive/10 px-2 py-0.5 rounded-md">
                            {tl('{{value}} ر.س ({{count}} مخالفة)', { value: rider.totalAmount.toLocaleString('en-US'), count: rider.items.length })}
                          </span>

                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs gap-1"
                            title={tl('نسخ نص الإشعار للمندوب')}
                            onClick={() => handleCopyNotice(rider.empId, rider.employeeName, rider.items)}
                          >
                            {copiedId === rider.empId ? (
                              <Check className="size-3.5 text-success" />
                            ) : (
                              <Copy className="size-3.5" />
                            )}
                            <span>{tl('نسخ')}</span>
                          </Button>

                        </div>
                      </div>

                      {/* The notice covers every unpaid fine on the account, so say when
                          the account holds more than the filtered rows on screen. */}
                      {serverRow && serverRow.unpaid_count > rider.items.length && (
                        <p className="text-xs text-warning">
                          {tl('سيشمل الإشعار {{value}} مخالفة غير مسددة بإجمالي {{value2}} ر.س على حساب المندوب، وليس المعروض هنا فقط.', { value: serverRow.unpaid_count.toLocaleString('en-US'), value2: serverRow.unpaid_total.toLocaleString('en-US') })}
                        </p>
                      )}

                      {/* Items details breakdown */}
                      <div className="bg-muted/40 rounded-lg p-2 text-xs space-y-1.5 border border-border/40">
                        {rider.items.map((item) => {
                          const cells = buildViolationCellText(item);
                          return (
                            <div key={item.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border/30 last:border-0 pb-1 last:pb-0">
                              <span className="font-mono font-semibold">#{cells.number || item.id.slice(0, 6)}</span>
                              <span className="text-muted-foreground">{cells.incident_date}</span>
                              <span className="font-bold text-foreground">{tl('{{amount}} ر.س', { amount: cells.amount })}</span>
                              {cells.notes && (
                                <span className="text-primary text-xs bg-primary/10 px-1.5 py-0.5 rounded-sm">
                                  {tl('ملاحظة: {{notes}}', { notes: cells.notes })}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          </div>
        )}

        <DialogFooter className="flex items-center justify-between sm:justify-between gap-2 border-t pt-3">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            {tl('إلغاء')}
          </Button>

          {!loadingEligibility && !sendingTelegram && selectedEmpIds.size === 0 && unpaidByRider.length > 0 && (
            <p id="send-unpaid-hint" className="text-xs text-muted-foreground">{tl('اختر مندوباً واحداً على الأقل للإرسال')}</p>
          )}

          <Button
            size="sm"
            onClick={handleSendTelegram}
            disabled={sendingTelegram || loadingEligibility || selectedEmpIds.size === 0}
            aria-describedby={selectedEmpIds.size === 0 ? 'send-unpaid-hint' : undefined}
            className="gap-1.5"
          >
            {sendingTelegram ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
            <span>{tl('إرسال الإشعارات عبر تليجرام ({{size}})', { size: selectedEmpIds.size })}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
