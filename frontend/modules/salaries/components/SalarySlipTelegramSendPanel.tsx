import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useLanguage } from '@app/providers/LanguageContext';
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
  resendSalarySlip,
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
import {
  runSalarySlipOperation,
  salarySlipOperationKey,
} from '@modules/salaries/lib/salarySlipOperationGuard';

type RecipientMode = 'single' | 'selected' | 'all';
type PrepareStatus = 'pending' | 'uploading' | 'uploaded' | 'failed';

function buildEmployeeOptions(rows: SalaryRow[]): SelectOption[] {
  const seen = new Set<string>();
  const options: SelectOption[] = [];
  for (const row of rows) {
    if (seen.has(row.employeeId)) continue;
    seen.add(row.employeeId);
    options.push({ value: row.employeeId, label: row.employeeName });
  }
  return options;
}

function resolveScopeIds(mode: RecipientMode, singleId: string, selectedIds: string[]): string[] | undefined {
  if (mode === 'all') return undefined;
  if (mode === 'single') return singleId ? [singleId] : [];
  return selectedIds;
}

function canPrepareScope(canEdit: boolean, mode: RecipientMode, singleId: string, selectedIds: string[]): boolean {
  if (!canEdit) return false;
  if (mode === 'single') return Boolean(singleId);
  if (mode === 'selected') return selectedIds.length > 0;
  return true;
}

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
  initialEmployeeId?: string;
  onDeliveryChange?: () => void;
}

const PREVIEW_STATUS_KEY: Record<SalarySlipPreviewRow['status'], string> = {
  ready: 'salarySlipPreviewReady',
  already_sent: 'salarySlipAlreadySent',
  not_linked: 'salarySlipTelegramNotLinked',
  slip_unavailable: 'salarySlipPreviewUnavailable',
  not_eligible: 'salarySlipPreviewNotEligible',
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
  const missing = initial.rows.filter((row) => row.status === 'slip_unavailable');
  if (missing.length === 0) return initial;

  setPreparing(true);
  try {
    const pendingStatuses: Record<string, PrepareStatus> = Object.fromEntries(missing.map((row) => [row.employee_id, 'pending']));
    setPrepareStatus(pendingStatuses);
    const prepareContext = {
      monthYear, monthLabel: args.monthLabel, projectName: args.projectName, branding: args.branding, template: args.template,
    };
    for (const previewRow of missing) {
      const salaryRow = rows.find((r) => r.employeeId === previewRow.employee_id);
      await prepareOneSlip(previewRow, salaryRow, prepareContext, setStatus);
    }
    return await previewSalarySlipSend({ monthYear, employeeIds: scopeIds });
  } finally {
    setPreparing(false);
  }
}

/** Appends ": <reason>" only when a reason is present, kept out of the callers as a flat helper. */
function withReasonSuffix(label: string, reason: string | undefined): string {
  return reason ? `${label}: ${reason}` : label;
}

/** Exact wording the spec asks for, matched by outcome and (for skipped rows) by reason. */
function describeSendResultRow(row: SalarySlipSendResultRow, t: TFunction): string {
  if (row.outcome === 'sent') return t('salarySlipResultSent');
  if (row.outcome === 'already_sent') return t('salarySlipResultAlreadySent');
  if (row.outcome === 'failed') return withReasonSuffix(t('salarySlipResultFailed'), row.reason);
  const reason = (row.reason ?? row.error_code ?? '').toLowerCase();
  if (reason.includes('link')) return t('salarySlipResultNotLinked');
  if (reason.includes('slip') || reason.includes('unavailable')) return t('salarySlipResultUnavailable');
  return withReasonSuffix(t('salarySlipResultSkipped'), row.reason);
}

/** Summarizes every non-success outcome so the operator never sees an overstated success message. */
function describeBatchResult(result: SalarySlipBatchResult, t: TFunction): string {
  const parts: string[] = [];
  if (result.failed > 0) parts.push(t('salarySlipBatchFailedCount', { count: result.failed }));
  if (result.skipped > 0) parts.push(t('salarySlipBatchSkippedCount', { count: result.skipped }));
  if (result.already_sent > 0) parts.push(t('salarySlipBatchAlreadyCount', { count: result.already_sent }));
  return parts.length > 0 ? parts.join(' ') : t('salarySlipBatchAllDelivered');
}

/** The per-employee upload progress list shown while missing slips are being prepared. */
function PrepareStatusList({
  prepareStatus, rows,
}: Readonly<{ prepareStatus: Record<string, PrepareStatus>; rows: SalaryRow[] }>) {
  const { t } = useTranslation();
  return (
    <div className="rounded-lg border bg-muted/20 p-3">
      <p className="mb-2 text-xs font-bold text-muted-foreground">{t('salarySlipPrepareMissingTitle')}</p>
      <ul className="space-y-1 text-xs">
        {Object.entries(prepareStatus).map(([employeeId, status]) => (
          <li key={employeeId} className="flex items-center justify-between gap-2">
            <span>{rows.find((r) => r.employeeId === employeeId)?.employeeName ?? employeeId}</span>
            {status === 'uploading' && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />}
            {status === 'uploaded' && <CheckCircle2 className="h-3.5 w-3.5 text-success" />}
            {status === 'failed' && <XCircle className="h-3.5 w-3.5 text-destructive" />}
            {status === 'pending' && <span className="text-muted-foreground">{t('salarySlipPending')}</span>}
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
  const { t } = useTranslation();
  return (
    <div className="rounded-lg border bg-muted/20 p-3">
      <p className="mb-2 text-xs font-bold text-muted-foreground">{t('salarySlipSendResult')}</p>
      <ul className="space-y-1 text-xs">
        {sendResult.results.map((row) => (
          <li key={row.employee_id} className="flex items-center justify-between gap-2">
            <span>{preview.rows.find((r) => r.employee_id === row.employee_id)?.employee_name ?? row.employee_id}</span>
            <span>{describeSendResultRow(row, t)}</span>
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
  const { t } = useTranslation();
  return (
    <section className="grid gap-3" aria-labelledby="salary-slip-preview-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="salary-slip-preview-title" className="font-bold">{t('salarySlipPreviewTitle', { month: monthLabel })}</h3>
        <Button variant="outline" size="sm" onClick={onRefresh} disabled={busy}>
          <RefreshCw className={cn('h-4 w-4', busy && 'animate-spin')} /> {t('salarySlipRefreshPreview')}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
        <StatBox label={t('salarySlipEligibleRiders')} value={preview.eligible_riders} />
        <StatBox label={t('salarySlipLinkedRiders')} value={preview.linked_riders} />
        <StatBox label={t('salarySlipMissingLink')} value={preview.missing_telegram_link} />
        <StatBox label={t('salarySlipPdfReady')} value={preview.pdf_ready} />
        <StatBox label={t('salarySlipPdfMissing')} value={preview.pdf_missing} />
        <StatBox label={t('salarySlipAlreadySent')} value={preview.already_sent} className="text-warning" />
        <StatBox label={t('salarySlipFailedPreviously')} value={preview.failed_previously} className="text-destructive" />
        <StatBox label={t('salarySlipWillSendNow')} value={preview.will_send_now} className="text-success" />
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-1.5 py-2 text-start font-medium">{t('salarySlipEmployeeColumn')}</th>
              <th scope="col" className="px-1.5 py-2 text-center font-medium">{t('salarySlipLinkedColumn')}</th>
              <th scope="col" className="px-1.5 py-2 text-center font-medium">{t('salarySlipAvailableColumn')}</th>
              <th scope="col" className="px-1.5 py-2 text-start font-medium">{t('salarySlipStatusColumn')}</th>
              <th scope="col" className="px-1.5 py-2 text-center font-medium">{t('salarySlipActionColumn')}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {preview.rows.map((row) => (
              <tr key={row.employee_id}>
                <td className="px-1.5 py-2 font-medium">{row.employee_name}</td>
                <td className="px-1.5 py-2 text-center">{row.telegram_linked ? <CheckCircle2 size={16} className="mx-auto text-success" aria-hidden="true" /> : '—'}</td>
                <td className="px-1.5 py-2 text-center">{row.slip_available ? <CheckCircle2 size={16} className="mx-auto text-success" aria-hidden="true" /> : '—'}</td>
                <td className="px-1.5 py-2">
                  <Badge variant="outline" className={cn('whitespace-nowrap', PREVIEW_STATUS_CLASS[row.status])}>
                    {t(PREVIEW_STATUS_KEY[row.status])}
                  </Badge>
                </td>
                <td className="px-1.5 py-2 text-center">
                  {row.status === 'already_sent' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      onClick={() => onResendRequested({ employeeId: row.employee_id, employeeName: row.employee_name })}
                    >
                      {t('salarySlipResend')}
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
  const { t } = useTranslation();
  return (
    <>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-bold">{t('salarySlipRecipients')}</legend>
        <div className="flex gap-2" role="group" aria-label={t('salarySlipRecipientScope')}>
          <Button type="button" size="sm" variant={recipientMode === 'single' ? 'default' : 'outline'} onClick={() => onModeChange('single')} className="flex-1">
            {t('salarySlipOneEmployee')}
          </Button>
          <Button type="button" size="sm" variant={recipientMode === 'selected' ? 'default' : 'outline'} onClick={() => onModeChange('selected')} className="flex-1">
            {t('salarySlipSelectedEmployees')}
          </Button>
          <Button type="button" size="sm" variant={recipientMode === 'all' ? 'default' : 'outline'} onClick={() => onModeChange('all')} className="flex-1">
            {t('salarySlipAllEligible', { count: totalCount })}
          </Button>
        </div>
      </fieldset>

      {recipientMode === 'single' && (
        <Select value={singleEmployeeId} onValueChange={onSingleEmployeeChange}>
          <SelectTrigger aria-label={t('salarySlipSelectEmployee')}>
            <SelectValue placeholder={t('salarySlipSelectEmployee')} />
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
          placeholder={t('salarySlipSelectEmployees')}
          searchPlaceholder={t('salarySlipSearchEmployee')}
          emptyText={t('salarySlipNoResults')}
          bulkActions={{ selectAll: t('salarySlipSelectAll'), clear: t('salarySlipClearSelection') }}
        />
      )}
    </>
  );
}

function RecipientScope({
  initialEmployeeId,
  employeeOptions,
  selectorProps,
}: Readonly<{
  initialEmployeeId?: string;
  employeeOptions: SelectOption[];
  selectorProps: RecipientSelectorProps;
}>) {
  const { t } = useTranslation();
  if (initialEmployeeId) {
    return (
      <div className="rounded-lg border bg-muted/20 p-3 text-sm">
        {t('salarySlipRecipient')}: <strong>{employeeOptions.find((option) => option.value === initialEmployeeId)?.label ?? initialEmployeeId}</strong>
      </div>
    );
  }
  return <RecipientSelector {...selectorProps} />;
}

export function SalarySlipTelegramSendPanel({
  open,
  onOpenChange,
  rows,
  selectedMonth,
  monthLabel,
  projectName,
  template,
  initialEmployeeId,
  onDeliveryChange,
}: Readonly<Props>) {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { toast } = useToast();
  const { permissions } = usePermissions('salaries');
  const canEdit = permissions.can_edit;
  const { branding } = useCompanyBranding();

  const [recipientMode, setRecipientMode] = useState<RecipientMode>(initialEmployeeId ? 'single' : 'all');
  const [singleEmployeeId, setSingleEmployeeId] = useState(initialEmployeeId ?? '');
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);

  const [preparing, setPreparing] = useState(false);
  const [prepareStatus, setPrepareStatus] = useState<Record<string, PrepareStatus>>({});
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<SalarySlipPreviewResult | null>(null);

  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<SalarySlipBatchResult | null>(null);

  const [resendTarget, setResendTarget] = useState<{ employeeId: string; employeeName: string } | null>(null);
  const [resending, setResending] = useState(false);

  const employeeOptions = useMemo<SelectOption[]>(() => buildEmployeeOptions(rows), [rows]);

  const scopeIds = useMemo<string[] | undefined>(
    () => resolveScopeIds(recipientMode, singleEmployeeId, selectedEmployeeIds),
    [recipientMode, singleEmployeeId, selectedEmployeeIds],
  );

  const canPrepare = canPrepareScope(canEdit, recipientMode, singleEmployeeId, selectedEmployeeIds);

  const resetOutcome = () => {
    setPreview(null);
    setPrepareStatus({});
    setSendResult(null);
  };

  const resetAll = () => {
    resetOutcome();
    setRecipientMode(initialEmployeeId ? 'single' : 'all');
    setSingleEmployeeId(initialEmployeeId ?? '');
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
    await runSalarySlipOperation(
      salarySlipOperationKey('prepare', selectedMonth, scopeIds),
      async () => {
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
            title: t('salarySlipPreviewFailed'),
            description: getErrorMessage(err),
            variant: 'destructive',
          });
        } finally {
          setPreviewLoading(false);
          setPreparing(false);
        }
      },
    );
  }

  async function refreshPreviewAfterDelivery() {
    try {
      const refreshed = await previewSalarySlipSend({ monthYear: selectedMonth, employeeIds: scopeIds });
      setPreview(refreshed);
    } catch {
      toast({
        title: t('salarySlipRefreshFailed'),
        description: t('salarySlipRefreshFailedHint'),
        variant: 'destructive',
      });
    }
  }

  async function handleSend() {
    if (!canEdit || !preview) return;
    await runSalarySlipOperation(
      salarySlipOperationKey('send', selectedMonth, scopeIds),
      async () => {
        setSending(true);
        try {
          const result = await sendSalarySlipBatch({ monthYear: selectedMonth, employeeIds: scopeIds });
          setSendResult(result);
          onDeliveryChange?.();
          toast({
            title: t('salarySlipBatchSentTitle', { count: result.sent }),
            description: describeBatchResult(result, t),
            variant: result.failed ? 'destructive' : undefined,
          });
          await refreshPreviewAfterDelivery();
        } catch (err) {
          toast({
            title: t('salarySlipBatchFailedTitle'),
            description: getErrorMessage(err, t('salarySlipPermissionHint')),
            variant: 'destructive',
          });
        } finally {
          setSending(false);
        }
      },
    );
  }

  async function handleResend() {
    if (!resendTarget || !canEdit) return;
    const target = resendTarget;
    await runSalarySlipOperation(
      salarySlipOperationKey('resend', selectedMonth, [target.employeeId]),
      async () => {
        setResending(true);
        try {
          const result = await resendSalarySlip({
            monthYear: selectedMonth,
            employeeId: target.employeeId,
          });
          toast({
            title: t(result.sent > 0 ? 'salarySlipResendSucceeded' : 'salarySlipResendFailed'),
            description: `${target.employeeName}: ${result.results[0] ? describeSendResultRow(result.results[0], t) : ''}`,
            variant: result.sent > 0 ? undefined : 'destructive',
          });
          setResendTarget(null);
          onDeliveryChange?.();
          await refreshPreviewAfterDelivery();
        } catch (err) {
          toast({
            title: t('salarySlipResendFailed'),
            description: getErrorMessage(err),
            variant: 'destructive',
          });
        } finally {
          setResending(false);
        }
      },
    );
  }

  const busy = previewLoading || preparing || sending;

  return (
    <>
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent className="max-h-[92vh] w-[calc(100%-1rem)] overflow-y-auto sm:max-w-3xl" dir={isRTL ? 'rtl' : 'ltr'}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="h-5 w-5 text-primary" /> {t('salarySlipTelegramPanelTitle')}
            </DialogTitle>
            <DialogDescription>
              {t('salarySlipTelegramPanelDescription', { month: monthLabel })}
            </DialogDescription>
          </DialogHeader>

          {!canEdit ? (
            <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm font-semibold text-destructive">
              {t('salarySlipTelegramNoPermission')}
            </div>
          ) : (
            <div className="grid gap-4">
              <RecipientScope
                initialEmployeeId={initialEmployeeId}
                employeeOptions={employeeOptions}
                selectorProps={{
                  recipientMode,
                  onModeChange: (mode) => { setRecipientMode(mode); resetOutcome(); },
                  totalCount: rows.length,
                  employeeOptions,
                  singleEmployeeId,
                  onSingleEmployeeChange: (value) => { setSingleEmployeeId(value); resetOutcome(); },
                  selectedEmployeeIds,
                  onSelectedEmployeesChange: (value) => { setSelectedEmployeeIds(value); resetOutcome(); },
                }}
              />

              {!preview && (
                <Button
                  className="gap-2"
                  disabled={!canPrepare || busy}
                  onClick={() => void runPrepareAndPreview()}
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
                  {preparing ? t('salarySlipPreparingMissing') : previewLoading ? t('salarySlipLoadingPreview') : t('salarySlipPreparePreview')}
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
            <Button variant="outline" onClick={() => handleClose(false)} disabled={sending}>{t('salarySlipClose')}</Button>
            {canEdit && preview && preview.ready > 0 && (
              <Button className="gap-2" disabled={sending} onClick={() => void handleSend()}>
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {sending ? t('salarySlipSending') : t('salarySlipSendCount', { count: preview.ready })}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={resendTarget !== null} onOpenChange={(isOpen) => !isOpen && setResendTarget(null)}>
        <AlertDialogContent dir={isRTL ? 'rtl' : 'ltr'}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('salarySlipConfirmResendTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('salarySlipConfirmResendDescription', { employee: resendTarget?.employeeName, month: monthLabel })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resending}>{t('salarySlipCancel')}</AlertDialogCancel>
            <AlertDialogAction disabled={resending} onClick={() => void handleResend()}>
              {resending ? <Loader2 className="h-4 w-4 animate-spin" /> : <AlertTriangle className="h-4 w-4" />}
              {t('salarySlipConfirmResend')}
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
