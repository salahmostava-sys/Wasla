import { useId, useState } from 'react';
import { Ban, Copy, Download, Lock, Printer, RefreshCw, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Combobox, type ComboboxOption } from '@shared/components/ui/combobox';
import { DateField } from '@shared/components/ui/date-field';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { Switch } from '@shared/components/ui/switch';
import { Textarea } from '@shared/components/ui/textarea';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import type { useLetterEditor } from '../hooks/useLetterEditor';
import { LETTER_NUMBER_PENDING } from '../lib/letterNumber';
import { LETTER_TEMPLATES } from '../lib/letterTemplates';
import type { LetterEmployeeData, LetterFieldDef } from '../types/letter.types';
import { TemplatePicker } from './TemplatePicker';

export type LetterEditor = ReturnType<typeof useLetterEditor>;

interface FormProps {
  editor: LetterEditor;
  /** `letters.edit`: may save, print, download, duplicate and cancel. */
  canEdit: boolean;
  employeeOptions: ComboboxOption[];
}

const SECTION = 'flex flex-col gap-3 border-t border-border/60 pt-4';
const SECTION_TITLE = 'text-sm font-semibold text-foreground';

function TextField({
  label,
  value,
  onChange,
  disabled,
  type = 'text',
}: Readonly<{ label: string; value: string; onChange: (value: string) => void; disabled: boolean; type?: string }>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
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
  return (
    <TextField label={label} value={value} onChange={onChange} disabled={disabled} type={def.kind === 'number' ? 'number' : 'text'} />
  );
}

const MANUAL_EMPLOYEE_FIELDS: { key: keyof LetterEmployeeData; labelKey: string }[] = [
  { key: 'name', labelKey: 'letterEmpName' },
  { key: 'idNumber', labelKey: 'letterEmpIdNumber' },
  { key: 'nationality', labelKey: 'letterEmpNationality' },
  { key: 'jobTitle', labelKey: 'letterEmpJobTitle' },
];

function EmployeeSection({ editor, disabled, employeeOptions }: Readonly<{ editor: LetterEditor; disabled: boolean; employeeOptions: ComboboxOption[] }>) {
  const { t } = useTranslation();
  const { state } = editor;
  const comboId = useId();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[220px] flex-1 flex-col gap-1.5">
          <Label htmlFor={comboId}>{t('letterEmployee')}</Label>
          <Combobox
            id={comboId}
            options={employeeOptions}
            value={state.manual ? '' : (state.employeeId ?? '')}
            onChange={(value) => void editor.selectEmployee(value || null)}
            placeholder={t('letterEmployeePlaceholder')}
            disabled={disabled || state.manual}
          />
        </div>
        <div className="flex h-10 items-center gap-2">
          <Switch checked={state.manual} onCheckedChange={editor.setManual} disabled={disabled} aria-label={t('letterManualEntry')} />
          <span className="text-sm text-foreground">{t('letterManualEntry')}</span>
        </div>
      </div>
      {state.autofillLoading ? <p className="text-xs text-muted-foreground">{t('letterEmployeeLoading')}</p> : null}
      {state.manual ? (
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
      ) : null}
    </div>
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
          void editor.cancelLetter().finally(() => setConfirmOpen(false));
        }}
      />
    </div>
  );
}

function OutputActions({ editor, canEdit }: Readonly<{ editor: LetterEditor; canEdit: boolean }>) {
  const { t } = useTranslation();
  const { busy, locked } = editor.state;
  const notReady = busy || !editor.letterhead.ready;
  // Re-printing a locked letter writes nothing, so view-only users may do it (spec §Permissions).
  const outputBlocked = notReady || (!canEdit && !locked);
  const saveBlocked = notReady || !canEdit || locked;
  let hint: string | null = t('letterOutputHint');
  if (!canEdit) hint = locked ? null : t('letterViewOnlyReason');
  else if (locked) hint = null;
  return (
    <div className={SECTION}>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="gap-1.5" disabled={outputBlocked} onClick={() => void editor.print()}>
          <Printer size={16} aria-hidden />
          {t('letterPrint')}
        </Button>
        <Button type="button" variant="outline" className="gap-1.5" disabled={outputBlocked} onClick={() => void editor.downloadPdf()}>
          <Download size={16} aria-hidden />
          {t('letterDownloadPdf')}
        </Button>
        <Button type="button" variant="outline" className="gap-1.5" disabled={saveBlocked} onClick={() => void editor.save()}>
          <Save size={16} aria-hidden />
          {t('letterSave')}
        </Button>
      </div>
      {editor.letterhead.error ? <p className="text-xs text-destructive">{t('letterheadLoadError')}</p> : null}
      {editor.letterhead.ready || editor.letterhead.error ? null : (
        <p className="text-xs text-muted-foreground">{t('letterheadLoadingHint')}</p>
      )}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Template, employee, fields, letter details and body, plus print / PDF / save. */
export function LetterEditorForm({ editor, canEdit, employeeOptions }: Readonly<FormProps>) {
  const { t } = useTranslation();
  const { state } = editor;
  const disabled = !canEdit || state.locked;
  const template = LETTER_TEMPLATES[state.templateKey];
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <LockedNotice editor={editor} canEdit={canEdit} />

      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{t('letterNumberLabel')}</span>
        <span className="font-semibold tabular-nums text-foreground" dir="ltr">
          {state.saved?.letter_number ?? LETTER_NUMBER_PENDING}
          {state.saved ? null : <span className="ms-2 text-xs font-normal text-muted-foreground">{t('letterNumberPending')}</span>}
        </span>
      </div>

      <TemplatePicker value={state.templateKey} onChange={editor.setTemplate} disabled={disabled} />

      <EmployeeSection editor={editor} disabled={disabled} employeeOptions={employeeOptions} />

      {template.fields.length > 0 ? (
        <section className={SECTION} aria-label={t('letterTemplateFields')}>
          <h3 className={SECTION_TITLE}>{t('letterTemplateFields')}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {template.fields.map((def) => (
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

      <OutputActions editor={editor} canEdit={canEdit} />
    </div>
  );
}
