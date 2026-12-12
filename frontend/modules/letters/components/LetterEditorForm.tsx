import { useId, useState } from 'react';
import { Ban, CheckCircle2, Clock, Copy, Download, FilePlus2, Lock, Printer, RefreshCw, RotateCcw, Save, Stamp, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@app/providers/AuthContext';
import { Button } from '@shared/components/ui/button';
import { Combobox, type ComboboxOption } from '@shared/components/ui/combobox';
import { DateField } from '@shared/components/ui/date-field';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Switch } from '@shared/components/ui/switch';
import { Textarea } from '@shared/components/ui/textarea';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import type { useLetterEditor } from '../hooks/useLetterEditor';
import { LetterRestoreConfirmDialog } from './LetterRestoreConfirmDialog';
import { LetterStampRejectDialog, LetterStampRequestDialog } from './LetterStampDialogs';
import { LETTER_NUMBER_PENDING } from '../lib/letterNumber';
import { LETTER_TEMPLATES } from '../lib/letterTemplates';
import type { LetterEmployeeData, LetterFieldDef, LetterFieldOption } from '../types/letter.types';

export type LetterEditor = ReturnType<typeof useLetterEditor>;

interface ToolbarProps {
  editor: LetterEditor;
  /** `letters.edit`: may save, print, download, duplicate and cancel. */
  canEdit: boolean;
  /** `letters.approve`: may approve or reject company stamp requests. */
  canApprove?: boolean;
  employeeOptions: ComboboxOption[];
  onNewLetter: () => void;
}

const SECTION = 'flex flex-col gap-3 border-t border-border/60 pt-4';
const SECTION_TITLE = 'text-sm font-semibold text-foreground';

function TextField({
  label,
  value,
  onChange,
  disabled,
  type = 'text',
  inputMode,
  required,
}: Readonly<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  type?: string;
  inputMode?: 'decimal' | 'numeric' | 'text';
  required?: boolean;
}>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        inputMode={inputMode}
        value={value}
        disabled={disabled}
        aria-required={required}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function AreaField({
  label,
  value,
  onChange,
  disabled,
  rows = 3,
}: Readonly<{ label: string; value: string; onChange: (value: string) => void; disabled: boolean; rows?: number }>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} rows={rows} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
  disabled,
}: Readonly<{
  label: string;
  value: string;
  options: readonly LetterFieldOption[];
  onChange: (value: string) => void;
  disabled: boolean;
}>) {
  const { t } = useTranslation();
  const id = useId();
  const hasCustomValue = Boolean(value) && !options.some((option) => option.value === value);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {hasCustomValue ? <SelectItem value={value}>{value}</SelectItem> : null}
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {t(option.labelKey)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function TemplateField({
  def,
  value,
  onChange,
  disabled,
}: Readonly<{ def: LetterFieldDef; value: string; onChange: (value: string) => void; disabled: boolean }>) {
  const { t } = useTranslation();
  const label = t(def.labelKey);
  if (def.kind === 'date') {
    return <DateField label={label} value={value} onChange={onChange} isDisabled={disabled} isRequired={def.required} />;
  }
  if (def.kind === 'textarea') {
    return <AreaField label={label} value={value} onChange={onChange} disabled={disabled} />;
  }
  if (def.kind === 'select' && def.options) {
    return <SelectField label={label} value={value} options={def.options} onChange={onChange} disabled={disabled} />;
  }
  return (
    <TextField
      label={label}
      value={value}
      onChange={onChange}
      disabled={disabled}
      required={def.required}
      type="text"
      inputMode={def.kind === 'number' ? 'decimal' : undefined}
    />
  );
}

const MANUAL_EMPLOYEE_FIELDS: { key: keyof LetterEmployeeData; labelKey: string }[] = [
  { key: 'name', labelKey: 'letterEmpName' },
  { key: 'idNumber', labelKey: 'letterEmpIdNumber' },
  { key: 'nationality', labelKey: 'letterEmpNationality' },
  { key: 'jobTitle', labelKey: 'letterEmpJobTitle' },
];

/** The employee combobox and the manual-entry switch, for the toolbar row. */
function EmployeePicker({ editor, disabled, employeeOptions }: Readonly<{ editor: LetterEditor; disabled: boolean; employeeOptions: ComboboxOption[] }>) {
  const { t } = useTranslation();
  const { state } = editor;
  const comboId = useId();
  const isPromissoryNote = state.templateKey === 'promissory_note';
  const pickerLabel = t(isPromissoryNote ? 'letterNoteRiderSearch' : 'letterEmployee');
  const selectedId = state.manual && !isPromissoryNote ? '' : (state.employeeId ?? '');
  const resolvedOptions = selectedId && !employeeOptions.some((option) => option.value === selectedId)
    ? [{ value: selectedId, label: state.employee.name || selectedId }, ...employeeOptions]
    : employeeOptions;
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
      <div className="min-w-[220px] max-w-sm flex-1">
        <Label htmlFor={comboId} className="sr-only">{pickerLabel}</Label>
        <Combobox
          id={comboId}
          options={resolvedOptions}
          value={selectedId}
          onChange={(value) => {
            editor.selectEmployee(value || null);
          }}
          placeholder={isPromissoryNote ? pickerLabel : t('letterEmployeePlaceholder')}
          disabled={disabled || (state.manual && !isPromissoryNote)}
        />
      </div>
      {isPromissoryNote && state.employee.name && (
        <div className="text-sm text-muted-foreground">
          <span>{t('letterEmpIdNumber')}</span>{' '}
          <span dir="ltr" className="font-numeric tabular-nums">{state.employee.idNumber || '—'}</span>
        </div>
      )}
      {state.templateKey !== 'payment_voucher' && !isPromissoryNote && <div className="flex items-center gap-2">
        <Switch checked={state.manual} onCheckedChange={editor.setManual} disabled={disabled} aria-label={t('letterManualEntry')} />
        <span className="text-sm text-foreground">{t('letterManualEntry')}</span>
      </div>}
    </div>
  );
}

/** Name, ID, nationality and job title typed by hand when manual entry is on. */
function ManualEmployeeFields({ editor, disabled }: Readonly<{ editor: LetterEditor; disabled: boolean }>) {
  const { t } = useTranslation();
  const { state } = editor;
  if (!state.manual) return null;
  return (
    <section className={SECTION} aria-label={t('letterEmployee')}>
      <h3 className={SECTION_TITLE}>{t('letterEmployee')}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {MANUAL_EMPLOYEE_FIELDS.map((field) => (
          <TextField
            key={field.key}
            label={t(field.labelKey)}
            value={state.employee[field.key] ?? ''}
            onChange={(value) => editor.setEmployeeField(field.key, value)}
            disabled={disabled}
          />
        ))}
      </div>
    </section>
  );
}

function lockedNoticeCopy(saved: NonNullable<LetterEditor['state']['saved']>): { title: string; hint: string } {
  if (saved.status === 'cancelled') return { title: 'letterCancelledNotice', hint: 'letterLockedHint' };
  if (saved.printed_at) return { title: 'letterLockedNotice', hint: 'letterLockedHint' };
  if (saved.stamp_status === 'approved') return { title: 'letterStampStatusApproved', hint: 'letterStampLockedHint' };
  return { title: 'letterStampStatusPending', hint: 'letterStampPendingLockedHint' };
}

function LockedNotice({ editor, canEdit }: Readonly<{ editor: LetterEditor; canEdit: boolean }>) {
  const { t } = useTranslation();
  const [confirmAction, setConfirmAction] = useState<'cancel' | 'restore' | null>(null);
  const { saved, busy } = editor.state;
  if (!saved || !editor.state.locked) return null;
  const cancelled = saved.status === 'cancelled';
  const copy = lockedNoticeCopy(saved);

  return (
    <div role="status" className="flex flex-wrap items-start gap-3 rounded-lg border border-border bg-muted/50 p-3">
      <Lock size={18} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold text-foreground">{t(copy.title)}</p>
        <p className="text-muted-foreground">{t(copy.hint)}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={!canEdit || busy} onClick={editor.duplicateAsNew}>
          <Copy size={14} aria-hidden />
          {t('letterDuplicate')}
        </Button>
        {cancelled ? (
          <Button type="button" variant="outline" size="sm" className="gap-1.5 text-primary" disabled={!canEdit || busy} onClick={() => setConfirmAction('restore')}>
            <RotateCcw size={14} aria-hidden />
            {t('letterRestore')}
          </Button>
        ) : (
          <Button type="button" variant="outline" size="sm" className="gap-1.5 text-destructive" disabled={!canEdit || busy} onClick={() => setConfirmAction('cancel')}>
            <Ban size={14} aria-hidden />
            {t('letterCancel')}
          </Button>
        )}
      </div>
      <DestructiveConfirmDialog
        open={confirmAction === 'cancel'}
        title={t('letterCancelConfirmTitle', { number: saved.letter_number })}
        description={t('letterCancelConfirmBody')}
        confirmLabel={t('letterCancel')}
        pendingLabel={t('letterCancelPending')}
        pending={busy}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null);
        }}
        onConfirm={() => {
          void editor.cancelLetter().then((ok) => {
            if (ok) setConfirmAction(null);
          });
        }}
      />
      <LetterRestoreConfirmDialog
        open={confirmAction === 'restore'}
        letterNumber={saved.letter_number}
        pending={busy}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null);
        }}
        onConfirm={() => {
          void editor.restoreLetter().then((ok) => {
            if (ok) setConfirmAction(null);
          });
        }}
      />
    </div>
  );
}

function canActOnStampRequest(
  saved: LetterEditor['state']['saved'],
  canApprove: boolean,
  userId: string | undefined,
  isSuperAdmin: boolean,
): boolean {
  if (!canApprove) return false;
  if (!saved || saved.stamp_status !== 'pending') return true;
  return !saved.stamp_requested_to || saved.stamp_requested_to === userId || isSuperAdmin;
}

function StampStatusBanner({
  editor,
  canEdit,
  canApprove,
  onOpenReject,
}: Readonly<{
  editor: LetterEditor;
  canEdit: boolean;
  canApprove: boolean;
  onOpenReject: () => void;
}>) {
  const { t } = useTranslation();
  const { user, isSuperAdmin } = useAuth();
  const { saved, busy } = editor.state;
  if (!saved || saved.status !== 'active') return null;
  const stampStatus = saved.stamp_status ?? 'none';
  if (stampStatus === 'none') return null;

  if (stampStatus === 'approved') {
    return (
      <div role="status" className="flex flex-wrap items-center gap-2.5 rounded-lg border border-success/40 bg-success/10 p-3 text-sm text-foreground">
        <CheckCircle2 size={18} className="shrink-0 text-success" aria-hidden />
        <span className="font-medium">
          {t('letterStampBannerApproved', { name: saved.stamp_approved_by_name || '—' })}
        </span>
      </div>
    );
  }

  if (stampStatus === 'rejected') {
    return (
      <div role="status" className="flex flex-wrap items-center gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground">
        <XCircle size={18} className="shrink-0 text-destructive" aria-hidden />
        <span className="font-medium">
          {t('letterStampBannerRejected', {
            name: saved.stamp_approved_by_name || '—',
            reason: saved.stamp_rejection_reason || '—',
          })}
        </span>
      </div>
    );
  }

  const canDecide = canActOnStampRequest(saved, canApprove, user?.id, isSuperAdmin);
  return (
    <div role="status" className="flex flex-wrap items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
      <Clock size={18} className="mt-0.5 shrink-0 text-warning" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-foreground">
          {saved.stamp_requested_to_name
            ? t('letterStampBannerPending', { name: saved.stamp_requested_to_name })
            : t('letterStampBannerPendingAny')}
        </p>
        {saved.stamp_request_note ? <p className="text-muted-foreground">{saved.stamp_request_note}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {canDecide ? (
          <>
            <Button type="button" size="sm" className="gap-1.5 bg-success text-success-foreground" disabled={busy} onClick={() => void editor.approveStamp()}>
              <Stamp size={14} aria-hidden />
              {busy ? t('letterStampApprovePending') : t('letterStampApprove')}
            </Button>
            <Button type="button" variant="outline" size="sm" className="gap-1.5 text-destructive" disabled={busy} onClick={onOpenReject}>
              <XCircle size={14} aria-hidden />
              {t('letterStampReject')}
            </Button>
          </>
        ) : null}
        {canEdit ? (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void editor.cancelStampRequest()}>
            {t('letterStampCancelRequest')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Re-printing a locked letter writes nothing, so view-only users may do it (spec §Permissions). */
const isOutputBlocked = (notReady: boolean, canEdit: boolean, locked: boolean) => notReady || (!canEdit && !locked);
const isSaveBlocked = (notReady: boolean, canEdit: boolean, locked: boolean) => notReady || !canEdit || locked;

/** Print, save, stamp request/approval and the PDF download: the green fill marks the PDF as the main output. */
function OutputActions({
  editor,
  canEdit,
  canApprove,
  onNewLetter,
  onOpenStampRequest,
}: Readonly<{
  editor: LetterEditor;
  canEdit: boolean;
  canApprove: boolean;
  onNewLetter: () => void;
  onOpenStampRequest: () => void;
}>) {
  const { t } = useTranslation();
  const { user, isSuperAdmin } = useAuth();
  const { busy, locked, saved } = editor.state;
  const notReady = busy || editor.state.autofillLoading || !editor.letterhead.ready;
  const outputBlocked = isOutputBlocked(notReady, canEdit, locked);
  const isActive = !saved || saved.status === 'active';
  const stampStatus = saved?.stamp_status ?? 'none';
  const showDirectApprove = isActive && stampStatus !== 'approved' && canActOnStampRequest(saved, canApprove, user?.id, isSuperAdmin) && (Boolean(saved) || canEdit);
  const showRequestStamp = !showDirectApprove && canEdit && isActive && stampStatus !== 'pending' && stampStatus !== 'approved';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="ghost" className="gap-1.5" disabled={busy} onClick={onNewLetter}>
        <FilePlus2 size={16} aria-hidden />
        {t('letterNew')}
      </Button>
      <Button type="button" variant="outline" className="gap-1.5" disabled={outputBlocked} onClick={editor.print}>
        <Printer size={16} aria-hidden />
        {t('letterPrint')}
      </Button>
      <Button type="button" variant="outline" className="gap-1.5" disabled={isSaveBlocked(notReady, canEdit, locked)} onClick={editor.save}>
        <Save size={16} aria-hidden />
        {t('letterSave')}
      </Button>
      {showDirectApprove ? (
        <Button type="button" variant="outline" className="gap-1.5 text-primary" disabled={notReady} onClick={() => void editor.approveStamp()}>
          <Stamp size={16} aria-hidden />
          {t('letterStampApprove')}
        </Button>
      ) : null}
      {showRequestStamp ? (
        <Button type="button" variant="outline" className="gap-1.5" disabled={notReady} onClick={onOpenStampRequest}>
          <Stamp size={16} aria-hidden />
          {t('letterStampRequest')}
        </Button>
      ) : null}
      <Button type="button" className="gap-1.5 bg-success text-success-foreground" disabled={outputBlocked} onClick={editor.downloadPdf}>
        <Download size={16} aria-hidden />
        {t('letterDownloadPdf')}
      </Button>
    </div>
  );
}

interface OutputHint {
  key: string;
  className: string;
}

const QUIET_HINT = 'text-muted-foreground';

/** The letterhead failed to load, or is still loading; nothing once it is ready. */
function letterheadHint(letterhead: LetterEditor['letterhead']): OutputHint | null {
  if (letterhead.error) return { key: 'letterheadLoadError', className: 'text-destructive' };
  if (letterhead.ready) return null;
  return { key: 'letterheadLoadingHint', className: QUIET_HINT };
}

/** What printing does, or why a view-only user cannot; nothing on a locked letter. */
function permissionHint(canEdit: boolean, locked: boolean): OutputHint | null {
  if (locked) return null;
  return { key: canEdit ? 'letterOutputHint' : 'letterViewOnlyReason', className: QUIET_HINT };
}

function outputHints(editor: LetterEditor, canEdit: boolean): OutputHint[] {
  const autofill: OutputHint | null = editor.state.autofillLoading ? { key: 'letterEmployeeLoading', className: QUIET_HINT } : null;
  const pdfHint = canEdit || editor.state.locked ? { key: 'letterPrintPdfHint', className: QUIET_HINT } : null;
  return [autofill, letterheadHint(editor.letterhead), permissionHint(canEdit, editor.state.locked), pdfHint].filter(
    (hint): hint is OutputHint => hint !== null,
  );
}

/** Why output is blocked or pending, under the toolbar row. */
function OutputHints({ editor, canEdit }: Readonly<{ editor: LetterEditor; canEdit: boolean }>) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1">
      {outputHints(editor, canEdit).map((hint) => (
        <p key={hint.key} className={`text-xs ${hint.className}`}>
          {t(hint.key)}
        </p>
      ))}
    </div>
  );
}

/**
 * The row above the preview: the employee on one side; new letter, print, save and
 * the PDF download on the other. A printed or cancelled letter shows its lock notice
 * under it.
 */
export function LetterToolbar({ editor, canEdit, canApprove = false, employeeOptions, onNewLetter }: Readonly<ToolbarProps>) {
  const [requestOpen, setRequestOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const disabled = !canEdit || editor.state.locked || editor.state.busy;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {editor.state.templateKey !== 'payment_voucher' && <EmployeePicker editor={editor} disabled={disabled} employeeOptions={employeeOptions} />}
        <OutputActions
          editor={editor}
          canEdit={canEdit}
          canApprove={canApprove}
          onNewLetter={onNewLetter}
          onOpenStampRequest={() => setRequestOpen(true)}
        />
      </div>
      <OutputHints editor={editor} canEdit={canEdit} />
      <StampStatusBanner
        editor={editor}
        canEdit={canEdit}
        canApprove={canApprove}
        onOpenReject={() => setRejectOpen(true)}
      />
      <LockedNotice editor={editor} canEdit={canEdit} />
      <LetterStampRequestDialog
        open={requestOpen}
        pending={editor.state.busy}
        onOpenChange={setRequestOpen}
        onSubmit={editor.requestStampApproval}
      />
      <LetterStampRejectDialog
        open={rejectOpen}
        letterNumber={editor.state.saved?.letter_number ?? ''}
        pending={editor.state.busy}
        onOpenChange={setRejectOpen}
        onConfirm={editor.rejectStamp}
      />
    </div>
  );
}

/** Letter number, hand-typed employee, the template's fields, letter details and body. */
export function LetterEditorForm({ editor, canEdit, employeeOptions }: Readonly<{ editor: LetterEditor; canEdit: boolean; employeeOptions: ComboboxOption[] }>) {
  const { t } = useTranslation();
  const { state } = editor;
  const disabled = !canEdit || state.locked || state.busy;
  const template = LETTER_TEMPLATES[state.templateKey];
  const isPaymentVoucher = state.templateKey === 'payment_voucher';
  const payeeId = useId();
  const managerSigId = useId();
  const preparedById = useId();
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">{t('letterNumberLabel')}</span>
          <span className="font-semibold tabular-nums text-foreground" dir="ltr">
            {state.saved?.letter_number ?? LETTER_NUMBER_PENDING}
            {state.saved ? null : <span className="ms-2 text-xs font-normal text-muted-foreground">{t('letterNumberPending')}</span>}
          </span>
        </div>
        {state.saved?.created_by_name ? (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>{t('letterCreatedByLabel')}:</span>
            <span className="font-medium text-foreground">{state.saved.created_by_name}</span>
          </div>
        ) : null}
      </div>

      {!isPaymentVoucher && state.templateKey !== 'promissory_note' && <ManualEmployeeFields editor={editor} disabled={disabled} />}

      {template.fields.length > 0 ? (
        <section className={SECTION} aria-label={t('letterTemplateFields')}>
          <h3 className={SECTION_TITLE}>{t('letterTemplateFields')}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {isPaymentVoucher && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={payeeId}>{t('letterVoucherPayee')}</Label>
                <Combobox
                  id={payeeId}
                  options={employeeOptions}
                  value={employeeOptions.some(({ value }) => value === state.employeeId) ? state.employeeId ?? '' : state.fields.payee ?? ''}
                  placeholder={t('letterEmployeePlaceholder')}
                  disabled={disabled}
                  allowCustomValue
                  onChange={(value, option) => {
                    if (option) void editor.selectEmployee(option.value);
                    else {
                      if (state.employeeId) void editor.selectEmployee(null);
                      editor.setField('payee', value);
                    }
                  }}
                />
              </div>
            )}
            {template.fields.filter(({ key }) => !isPaymentVoucher || key !== 'payee').map((def) => (
              <TemplateField key={def.key} def={def} value={state.fields[def.key] ?? ''} onChange={(value) => editor.setField(def.key, value)} disabled={disabled} />
            ))}
          </div>
        </section>
      ) : null}

      <section className={SECTION} aria-label={t('letterDetails')}>
        <h3 className={SECTION_TITLE}>{t('letterDetails')}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <DateField label={t('letterDate')} value={state.date} onChange={(date) => editor.setMeta({ date })} isDisabled={disabled} isRequired />
          <TextField label={t('letterRecipient')} value={state.recipient} onChange={(recipient) => editor.setMeta({ recipient })} disabled={disabled} />
          <TextField label={t('letterSalutation')} value={state.salutation} onChange={(salutation) => editor.setMeta({ salutation })} disabled={disabled} />
          <TextField label={t('letterSubject')} value={state.subject} onChange={(subject) => editor.setMeta({ subject })} disabled={disabled} />
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <Switch
              id={managerSigId}
              checked={state.showManagerSignature}
              onCheckedChange={editor.setShowManagerSignature}
              disabled={disabled}
              aria-label={t('letterShowManagerSignature')}
            />
            <Label htmlFor={managerSigId} className="cursor-pointer text-sm font-normal text-foreground">
              {t('letterShowManagerSignature')}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id={preparedById}
              checked={state.showPreparedBy}
              onCheckedChange={editor.setShowPreparedBy}
              disabled={disabled}
              aria-label={t('letterShowPreparedBy')}
            />
            <Label htmlFor={preparedById} className="cursor-pointer text-sm font-normal text-foreground">
              {t('letterShowPreparedBy')}
            </Label>
          </div>
        </div>
        <AreaField label={t('letterBody')} value={state.body} onChange={editor.setBody} disabled={disabled} rows={10} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" className="gap-1.5" disabled={disabled || !state.bodyEdited} onClick={() => setConfirmRegenerate(true)}>
            <RefreshCw size={14} aria-hidden />
            {t('letterRegenerate')}
          </Button>
          {state.bodyEdited && !state.locked ? <p className="text-xs text-muted-foreground">{t('letterBodyEditedHint')}</p> : null}
          <DestructiveConfirmDialog
            open={confirmRegenerate}
            title={t('letterRegenerateConfirmTitle')}
            description={t('letterRegenerateConfirmBody')}
            confirmLabel={t('letterRegenerate')}
            pending={false}
            onOpenChange={setConfirmRegenerate}
            onConfirm={() => {
              editor.regenerateBody();
              setConfirmRegenerate(false);
            }}
          />
        </div>
      </section>
    </div>
  );
}
