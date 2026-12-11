import { useId, useState } from 'react';
import { Ban, Copy, Download, FilePlus2, Lock, Printer, RefreshCw, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
import { LETTER_NUMBER_PENDING } from '../lib/letterNumber';
import { LETTER_TEMPLATES } from '../lib/letterTemplates';
import type { LetterEmployeeData, LetterFieldDef, LetterFieldOption } from '../types/letter.types';

export type LetterEditor = ReturnType<typeof useLetterEditor>;

interface ToolbarProps {
  editor: LetterEditor;
  /** `letters.edit`: may save, print, download, duplicate and cancel. */
  canEdit: boolean;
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

function LockedNotice({ editor, canEdit }: Readonly<{ editor: LetterEditor; canEdit: boolean }>) {
  const { t } = useTranslation();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { saved, busy } = editor.state;
  if (!saved || !editor.state.locked) return null;
  const cancelled = saved.status === 'cancelled';

  return (
    <div role="status" className="flex flex-wrap items-start gap-3 rounded-lg border border-border bg-muted/50 p-3">
      <Lock size={18} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold text-foreground">{cancelled ? t('letterCancelledNotice') : t('letterLockedNotice')}</p>
        <p className="text-muted-foreground">{t('letterLockedHint')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={!canEdit || busy} onClick={editor.duplicateAsNew}>
          <Copy size={14} aria-hidden />
          {t('letterDuplicate')}
        </Button>
        {cancelled ? null : (
          <Button type="button" variant="outline" size="sm" className="gap-1.5 text-destructive" disabled={!canEdit || busy} onClick={() => setConfirmOpen(true)}>
            <Ban size={14} aria-hidden />
            {t('letterCancel')}
          </Button>
        )}
      </div>
      <DestructiveConfirmDialog
        open={confirmOpen}
        title={t('letterCancelConfirmTitle', { number: saved.letter_number })}
        description={t('letterCancelConfirmBody')}
        confirmLabel={t('letterCancel')}
        pendingLabel={t('letterCancelPending')}
        pending={busy}
        onOpenChange={setConfirmOpen}
        onConfirm={() => {
          void editor.cancelLetter().then((cancelledOk) => {
            if (cancelledOk) setConfirmOpen(false);
          });
        }}
      />
    </div>
  );
}

/** Re-printing a locked letter writes nothing, so view-only users may do it (spec §Permissions). */
const isOutputBlocked = (notReady: boolean, canEdit: boolean, locked: boolean) => notReady || (!canEdit && !locked);
const isSaveBlocked = (notReady: boolean, canEdit: boolean, locked: boolean) => notReady || !canEdit || locked;

/** Print, save and the PDF download: the green fill marks the PDF as the main output. */
function OutputActions({ editor, canEdit, onNewLetter }: Readonly<{ editor: LetterEditor; canEdit: boolean; onNewLetter: () => void }>) {
  const { t } = useTranslation();
  const { busy, locked } = editor.state;
  const notReady = busy || editor.state.autofillLoading || !editor.letterhead.ready;
  const outputBlocked = isOutputBlocked(notReady, canEdit, locked);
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
export function LetterToolbar({ editor, canEdit, employeeOptions, onNewLetter }: Readonly<ToolbarProps>) {
  const disabled = !canEdit || editor.state.locked || editor.state.busy;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {editor.state.templateKey !== 'payment_voucher' && <EmployeePicker editor={editor} disabled={disabled} employeeOptions={employeeOptions} />}
        <OutputActions editor={editor} canEdit={canEdit} onNewLetter={onNewLetter} />
      </div>
      <OutputHints editor={editor} canEdit={canEdit} />
      <LockedNotice editor={editor} canEdit={canEdit} />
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
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{t('letterNumberLabel')}</span>
        <span className="font-semibold tabular-nums text-foreground" dir="ltr">
          {state.saved?.letter_number ?? LETTER_NUMBER_PENDING}
          {state.saved ? null : <span className="ms-2 text-xs font-normal text-muted-foreground">{t('letterNumberPending')}</span>}
        </span>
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
