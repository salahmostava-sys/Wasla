import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Loader2,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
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
import { Button } from '@shared/components/ui/button';
import { Badge } from '@shared/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { MultiSelect, type SelectOption } from '@shared/components/ui/multi-select';
import { usePermissions } from '@shared/hooks/usePermissions';
import { useCompanyBranding } from '@shared/hooks/useCompanyBranding';
import { useToast } from '@shared/hooks/use-toast';
import { getErrorMessage } from '@services/serviceError';
import {
  previewSalarySlipSend,
  sendSalarySlipBatch,
  uploadSalarySlip,
  type SalarySlipPreviewResult,
  type SalarySlipPreviewRow,
  type SalarySlipBatchResult,
  type SalarySlipSendResultRow,
} from '@services/telegramService';
import { blobToBase64 } from '@modules/salaries/lib/salarySlipActions';
import { generateSalarySlipBlob } from '@modules/salaries/lib/generateSalarySlipBlob';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import type { SalarySlipTemplate } from '@services/salarySlipTemplateService';
import type { CompanyBranding } from '@shared/lib/documentBranding';
import { cn } from '@shared/lib/utils';

type RecipientMode = 'single' | 'selected' | 'all';
type PrepareStatus = 'pending' | 'uploading' | 'uploaded' | 'failed';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Every salary row for the active month — not the search/status-filtered subset shown in the table. */
  rows: SalaryRow[];
  /** YYYY-MM, matching `rows`. */
  selectedMonth: string;
  /** Arabic month label used inside the generated PDF, e.g. "أغسطس 2026". */
  monthLabel: string;
  projectName?: string;
  template: SalarySlipTemplate | null;
}

const PREVIEW_STATUS_LABEL: Record<SalarySlipPreviewRow['status'], string> = {
  ready: 'جاهز للإرسال',
  already_sent: 'أُرسل مسبقًا',
  not_linked: 'غير مرتبط بتليجرام',
  slip_unavailable: 'القسيمة غير متوفرة',
  not_eligible: 'غير مؤهل',
};

const PREVIEW_STATUS_CLASS: Record<SalarySlipPreviewRow['status'], string> = {
  ready: 'border-success/30 bg-success/10 text-success',
  already_sent: 'border-warning/30 bg-warning/10 text-warning',
  not_linked: 'border-muted-foreground/25 bg-muted text-muted-foreground',
  slip_unavailable: 'border-muted-foreground/25 bg-muted text-muted-foreground',
  not_eligible: 'border-muted-foreground/25 bg-muted text-muted-foreground',
};

/**
 * Generates and uploads one employee's slip, reporting its outcome through
 * `setStatus` rather than returning it — the caller runs many of these in
 * sequence and only cares about each row's status landing in state.
 *
 * Pulled out of the component so the prepare loop's per-row branching does not
 * count against the component function's own cognitive-complexity budget.
 */
async function prepareOneSlip(
  previewRow: SalarySlipPreviewRow,
  salaryRow: SalaryRow | undefined,
  context: { monthYear: string; monthLabel: string; projectName: string; branding: CompanyBranding | undefined; template: SalarySlipTemplate | null },
  setStatus: (employeeId: string, status: PrepareStatus) => void,
): Promise<void> {
  setStatus(previewRow.employee_id, 'uploading');
  if (!salaryRow) {
    setStatus(previewRow.employee_id, 'failed');
    return;
  }
  try {
    const blob = await generateSalarySlipBlob(salaryRow, context.monthLabel, context.projectName, context.branding, context.template);
    const pdfBase64 = await blobToBase64(blob);
    await uploadSalarySlip({ employeeId: salaryRow.employeeId, monthYear: context.monthYear, pdfBase64 });
    setStatus(previewRow.employee_id, 'uploaded');
  } catch {
    setStatus(previewRow.employee_id, 'failed');
  }
}

interface PrepareAndPreviewArgs {
  monthYear: string;
  scopeIds: string[] | undefined;
  rows: SalaryRow[];
  monthLabel: string;
  projectName: string;
  branding: CompanyBranding | undefined;
  template: SalarySlipTemplate | null;
  setPreparing: (value: boolean) => void;
  setPrepareStatus: (value: Record<string, PrepareStatus>) => void;
  setStatus: (employeeId: string, status: PrepareStatus) => void;
}

/**
 * Previews the send, uploads whichever slips are missing, then previews again
 * so the screen reflects what will actually be sent. Pulled out of the
 * component (a plain async function, not a hook) so its try/if/for/catch
 * structure does not add to the component's own cognitive-complexity budget —
 * Sonar's rule counts a nested function's control flow into its enclosing one.
 */
async function prepareAndPreview(args: PrepareAndPreviewArgs): Promise<SalarySlipPreviewResult> {
  const { monthYear, scopeIds, rows, setPreparing, setPrepareStatus, setStatus } = args;
  const initial = await previewSalarySlipSend({ monthYear, employeeIds: scopeIds });
  const missing = initial.rows.filter((row) => !row.slip_available);
  if (missing.length === 0) return initial;

  setPreparing(true);
  const pendingStatuses: Record<string, PrepareStatus> = Object.fromEntries(missing.map((row) => [row.employee_id, 'pending']));
  setPrepareStatus(pendingStatuses);
  const prepareContext = {
    monthYear, monthLabel: args.monthLabel, projectName: args.projectName, branding: args.branding, template: args.template,
  };
  for (const previewRow of missing) {
    const salaryRow = rows.find((r) => r.employeeId === previewRow.employee_id);
    await prepareOneSlip(previewRow, salaryRow, prepareContext, setStatus);
  }
  setPreparing(false);
  return previewSalarySlipSend({ monthYear, employeeIds: scopeIds });
}

/** Appends ": <reason>" only when a reason is present, kept out of the callers as a flat helper. */
function withReasonSuffix(label: string, reason: string | undefined): string {
  return reason ? `${label}: ${reason}` : label;
}

/** Exact wording the spec asks for, matched by outcome and (for skipped rows) by reason. */
function describeSendResultRow(row: SalarySlipSendResultRow): string {
  if (row.outcome === 'sent') return '✅ تم الإرسال';
  if (row.outcome === 'already_sent') return '⚠️ تم الإرسال مسبقًا';
  if (row.outcome === 'failed') return withReasonSuffix('❌ فشل الإرسال', row.reason);
  const reason = (row.reason ?? row.error_code ?? '').toLowerCase();
  if (reason.includes('link')) return '⚠️ رقم غير مرتبط بتيليجرام';
  if (reason.includes('slip') || reason.includes('unavailable')) return '⚠️ القسيمة غير متوفرة';
  return withReasonSuffix('⏭️ تم التخطي', row.reason);
}

/** The per-employee upload progress list shown while missing slips are being prepared. */
function PrepareStatusList({
  prepareStatus, rows,
}: Readonly<{ prepareStatus: Record<string, PrepareStatus>; rows: SalaryRow[] }>) {
  return (
    <div className="rounded-lg border bg-muted/20 p-3">
      <p className="mb-2 text-xs font-bold text-muted-foreground">تجهيز القسائم الناقصة</p>
      <ul className="space-y-1 text-xs">
        {Object.entries(prepareStatus).map(([employeeId, status]) => (
          <li key={employeeId} className="flex items-center justify-between gap-2">
            <span>{rows.find((r) => r.employeeId === employeeId)?.employeeName ?? employeeId}</span>
            {status === 'uploading' && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />}
            {status === 'uploaded' && <CheckCircle2 className="h-3.5 w-3.5 text-success" />}
            {status === 'failed' && <XCircle className="h-3.5 w-3.5 text-destructive" />}
            {status === 'pending' && <span className="text-muted-foreground">بالانتظار</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One row of the send-result list, shown after a batch send completes. */
function SendResultList({
  sendResult, preview,
}: Readonly<{ sendResult: SalarySlipBatchResult; preview: SalarySlipPreviewResult }>) {
  return (
    <div className="rounded-lg border bg-muted/20 p-3">
      <p className="mb-2 text-xs font-bold text-muted-foreground">نتيجة الإرسال</p>
      <ul className="space-y-1 text-xs">
        {sendResult.results.map((row) => (
          <li key={row.employee_id} className="flex items-center justify-between gap-2">
            <span>{preview.rows.find((r) => r.employee_id === row.employee_id)?.employee_name ?? row.employee_id}</span>
            <span>{describeSendResultRow(row)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface SlipPreviewSectionProps {
  preview: SalarySlipPreviewResult;
  sendResult: SalarySlipBatchResult | null;
  monthLabel: string;
  busy: boolean;
  onRefresh: () => void;
  onResendRequested: (target: { employeeId: string; employeeName: string }) => void;
}

/** Stat boxes + per-employee preview table + (once sent) the result list. */
function SlipPreviewSection({
  preview, sendResult, monthLabel, busy, onRefresh, onResendRequested,
}: Readonly<SlipPreviewSectionProps>) {
  return (
    <section className="grid gap-3" aria-labelledby="salary-slip-preview-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="salary-slip-preview-title" className="font-bold">معاينة الإرسال — {monthLabel}</h3>
        <Button variant="outline" size="sm" onClick={onRefresh} disabled={busy}>
          <RefreshCw className={cn('h-4 w-4', busy && 'animate-spin')} /> تحديث المعاينة
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <StatBox label="الإجمالي" value={preview.requested} />
        <StatBox label="مرتبط بتليجرام" value={preview.telegram_linked} />
        <StatBox label="القسيمة متوفرة" value={preview.slip_available} />
        <StatBox label="أُرسلت مسبقًا" value={preview.already_sent} className="text-warning" />
        <StatBox label="جاهز للإرسال" value={preview.ready} className="text-success" />
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 text-right font-medium">الموظف</th>
              <th scope="col" className="px-3 py-2 text-center font-medium">مرتبط بتليجرام</th>
              <th scope="col" className="px-3 py-2 text-center font-medium">القسيمة متوفرة</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">الحالة</th>
              <th scope="col" className="px-3 py-2 text-center font-medium">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {preview.rows.map((row) => (
              <tr key={row.employee_id}>
                <td className="px-3 py-2 font-medium">{row.employee_name}</td>
                <td className="px-3 py-2 text-center">{row.telegram_linked ? '✅' : '—'}</td>
                <td className="px-3 py-2 text-center">{row.slip_available ? '✅' : '—'}</td>
                <td className="px-3 py-2">
                  <Badge variant="outline" className={cn('whitespace-nowrap', PREVIEW_STATUS_CLASS[row.status])}>
                    {PREVIEW_STATUS_LABEL[row.status]}
                  </Badge>
                </td>
                <td className="px-3 py-2 text-center">
                  {row.status === 'already_sent' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => onResendRequested({ employeeId: row.employee_id, employeeName: row.employee_name })}
                    >
                      إعادة الإرسال
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {sendResult && <SendResultList sendResult={sendResult} preview={preview} />}
    </section>
  );
}

interface RecipientSelectorProps {
  recipientMode: RecipientMode;
  onModeChange: (mode: RecipientMode) => void;
  totalCount: number;
  employeeOptions: SelectOption[];
  singleEmployeeId: string;
  onSingleEmployeeChange: (value: string) => void;
  selectedEmployeeIds: string[];
  onSelectedEmployeesChange: (value: string[]) => void;
}

/** The recipient-mode toggle plus whichever employee picker that mode needs. */
function RecipientSelector({
  recipientMode, onModeChange, totalCount, employeeOptions,
  singleEmployeeId, onSingleEmployeeChange, selectedEmployeeIds, onSelectedEmployeesChange,
}: Readonly<RecipientSelectorProps>) {
  return (
    <>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-bold">المستلمون</legend>
        <div className="flex gap-2" role="group" aria-label="اختيار نطاق المستلمين">
          <Button type="button" size="sm" variant={recipientMode === 'single' ? 'default' : 'outline'} onClick={() => onModeChange('single')} className="flex-1">
            موظف واحد
          </Button>
          <Button type="button" size="sm" variant={recipientMode === 'selected' ? 'default' : 'outline'} onClick={() => onModeChange('selected')} className="flex-1">
            موظفون محددون
          </Button>
          <Button type="button" size="sm" variant={recipientMode === 'all' ? 'default' : 'outline'} onClick={() => onModeChange('all')} className="flex-1">
            كل المؤهلين ({totalCount.toLocaleString('en-US')})
          </Button>
        </div>
      </fieldset>

      {recipientMode === 'single' && (
        <Select value={singleEmployeeId} onValueChange={onSingleEmployeeChange}>
          <SelectTrigger aria-label="اختر الموظف">
            <SelectValue placeholder="اختر الموظف" />
          </SelectTrigger>
          <SelectContent>
            {employeeOptions.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {recipientMode === 'selected' && (
        <MultiSelect
          options={employeeOptions}
          value={selectedEmployeeIds}
          onChange={onSelectedEmployeesChange}
          placeholder="اختر موظفًا واحدًا أو أكثر"
          searchPlaceholder="ابحث باسم الموظف"
          emptyText="لا توجد نتائج"
          bulkActions={{ selectAll: 'تحديد الكل', clear: 'مسح التحديد' }}
        />
      )}
    </>
  );
}

export function SalarySlipTelegramSendPanel({
  open,
  onOpenChange,
  rows,
  selectedMonth,
  monthLabel,
  projectName,
  template,
}: Readonly<Props>) {
  const { toast } = useToast();
  const { permissions } = usePermissions('salaries');
  const canEdit = permissions.can_edit;
  const { branding } = useCompanyBranding();

  const [recipientMode, setRecipientMode] = useState<RecipientMode>('all');
  const [singleEmployeeId, setSingleEmployeeId] = useState('');
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);

  const [preparing, setPreparing] = useState(false);
  const [prepareStatus, setPrepareStatus] = useState<Record<string, PrepareStatus>>({});
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<SalarySlipPreviewResult | null>(null);

  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<SalarySlipBatchResult | null>(null);

  const [resendTarget, setResendTarget] = useState<{ employeeId: string; employeeName: string } | null>(null);
  const [resending, setResending] = useState(false);

  const employeeOptions = useMemo<SelectOption[]>(() => {
    const seen = new Set<string>();
    const options: SelectOption[] = [];
    for (const row of rows) {
      if (seen.has(row.employeeId)) continue;
      seen.add(row.employeeId);
      options.push({ value: row.employeeId, label: row.employeeName });
    }
    return options;
  }, [rows]);

  const scopeIds = useMemo<string[] | undefined>(() => {
    if (recipientMode === 'all') return undefined;
    if (recipientMode === 'single') return singleEmployeeId ? [singleEmployeeId] : [];
    return selectedEmployeeIds;
  }, [recipientMode, singleEmployeeId, selectedEmployeeIds]);

  const canPrepare = canEdit && (recipientMode !== 'single' || Boolean(singleEmployeeId))
    && (recipientMode !== 'selected' || selectedEmployeeIds.length > 0);

  const resetOutcome = () => {
    setPreview(null);
    setPrepareStatus({});
    setSendResult(null);
  };

  const resetAll = () => {
    resetOutcome();
    setRecipientMode('all');
    setSingleEmployeeId('');
    setSelectedEmployeeIds([]);
    setPreparing(false);
    setPreviewLoading(false);
    setSending(false);
  };

  const handleClose = (isOpen: boolean) => {
    if (!isOpen) resetAll();
    onOpenChange(isOpen);
  };

  const setPrepareRowStatus = (employeeId: string, status: PrepareStatus) => {
    setPrepareStatus((current) => ({ ...current, [employeeId]: status }));
  };

  async function runPrepareAndPreview() {
    if (!canPrepare) return;
    resetOutcome();
    setPreviewLoading(true);
    try {
      const finalPreview = await prepareAndPreview({
        monthYear: selectedMonth,
        scopeIds,
        rows,
        monthLabel,
        projectName: projectName ?? '',
        branding,
        template,
        setPreparing,
        setPrepareStatus,
        setStatus: setPrepareRowStatus,
      });
      setPreview(finalPreview);
    } catch (err) {
      toast({
        title: 'تعذر تجهيز المعاينة',
        description: getErrorMessage(err),
        variant: 'destructive',
      });
    } finally {
      setPreviewLoading(false);
      setPreparing(false);
    }
  }

  async function handleSend() {
    if (!canEdit || !preview) return;
    setSending(true);
    try {
      const result = await sendSalarySlipBatch({ monthYear: selectedMonth, employeeIds: scopeIds });
      setSendResult(result);
      toast({
        title: `تم إرسال ${result.sent.toLocaleString('en-US')} قسيمة راتب`,
        description: result.failed
          ? `فشل إرسال ${result.failed.toLocaleString('en-US')} قسيمة، راجع القائمة أدناه.`
          : 'وصلت القسائم إلى جميع المستلمين المؤهلين.',
        variant: result.failed ? 'destructive' : undefined,
      });
    } catch (err) {
      toast({
        title: 'تعذر إرسال قسائم الرواتب',
        description: getErrorMessage(err, 'تأكد من صلاحية الرواتب الخاصة بك (مالية/إدارة) قبل المحاولة مجددًا.'),
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  }

  async function handleResend() {
    if (!resendTarget || !canEdit) return;
    setResending(true);
    try {
      const result = await sendSalarySlipBatch({
        monthYear: selectedMonth,
        employeeIds: [resendTarget.employeeId],
        force: true,
      });
      toast({
        title: result.sent > 0 ? 'تمت إعادة الإرسال' : 'تعذّرت إعادة الإرسال',
        description: `${resendTarget.employeeName}: ${result.results[0] ? describeSendResultRow(result.results[0]) : ''}`,
        variant: result.sent > 0 ? undefined : 'destructive',
      });
      setResendTarget(null);
      // Refresh whichever list is currently on screen so the row reflects the new state.
      if (preview) {
        const refreshed = await previewSalarySlipSend({ monthYear: selectedMonth, employeeIds: scopeIds });
        setPreview(refreshed);
      }
    } catch (err) {
      toast({
        title: 'تعذّرت إعادة الإرسال',
        description: getErrorMessage(err),
        variant: 'destructive',
      });
    } finally {
      setResending(false);
    }
  }

  const busy = previewLoading || preparing || sending;

  return (
    <>
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent className="max-h-[92vh] w-[calc(100%-1rem)] overflow-y-auto sm:max-w-3xl" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="h-5 w-5 text-primary" /> إرسال قسائم الرواتب عبر تليجرام
            </DialogTitle>
            <DialogDescription>
              يُجهّز النظام أي قسيمة ناقصة لشهر {monthLabel} تلقائيًا، ثم يعرض معاينة قبل الإرسال الفعلي.
            </DialogDescription>
          </DialogHeader>

          {!canEdit ? (
            <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm font-semibold text-destructive">
              لا تملك صلاحية تعديل الرواتب، لذا لا يمكنك إرسال قسائم الرواتب عبر تليجرام.
            </div>
          ) : (
            <div className="grid gap-4">
              <RecipientSelector
                recipientMode={recipientMode}
                onModeChange={(mode) => { setRecipientMode(mode); resetOutcome(); }}
                totalCount={rows.length}
                employeeOptions={employeeOptions}
                singleEmployeeId={singleEmployeeId}
                onSingleEmployeeChange={(value) => { setSingleEmployeeId(value); resetOutcome(); }}
                selectedEmployeeIds={selectedEmployeeIds}
                onSelectedEmployeesChange={(value) => { setSelectedEmployeeIds(value); resetOutcome(); }}
              />

              {!preview && (
                <Button
                  className="gap-2"
                  disabled={!canPrepare || busy}
                  onClick={() => void runPrepareAndPreview()}
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
                  {preparing ? 'جارٍ تجهيز القسائم الناقصة...' : previewLoading ? 'جارٍ تحميل المعاينة...' : 'تجهيز ومعاينة'}
                </Button>
              )}

              {Object.keys(prepareStatus).length > 0 && (
                <PrepareStatusList prepareStatus={prepareStatus} rows={rows} />
              )}

              {preview && (
                <SlipPreviewSection
                  preview={preview}
                  sendResult={sendResult}
                  monthLabel={monthLabel}
                  busy={busy}
                  onRefresh={() => void runPrepareAndPreview()}
                  onResendRequested={setResendTarget}
                />
              )}
            </div>
          )}

          <DialogFooter className="gap-2 border-t pt-4">
            <Button variant="outline" onClick={() => handleClose(false)} disabled={sending}>إغلاق</Button>
            {canEdit && preview && preview.ready > 0 && (
              <Button className="gap-2" disabled={sending} onClick={() => void handleSend()}>
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {sending ? 'جارٍ الإرسال...' : `إرسال (${preview.ready.toLocaleString('en-US')})`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={resendTarget !== null} onOpenChange={(isOpen) => !isOpen && setResendTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد إعادة الإرسال</AlertDialogTitle>
            <AlertDialogDescription>
              تم إرسال قسيمة {resendTarget?.employeeName} مسبقًا لشهر {monthLabel}. هل تريد إعادة إرسالها الآن؟
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resending}>إلغاء</AlertDialogCancel>
            <AlertDialogAction disabled={resending} onClick={() => void handleResend()}>
              {resending ? <Loader2 className="h-4 w-4 animate-spin" /> : <AlertTriangle className="h-4 w-4" />}
              تأكيد إعادة الإرسال
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function StatBox({ label, value, className }: Readonly<{ label: string; value: number; className?: string }>) {
  return (
    <div className="rounded-lg border bg-card px-3 py-2.5">
      <div className={cn('font-mono text-xl font-bold tabular-nums', className)}>{value.toLocaleString('en-US')}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}
