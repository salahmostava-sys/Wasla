import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2, FileText, LockKeyhole } from 'lucide-react';
import { Label } from '@shared/components/ui/label';
import { Button } from '@shared/components/ui/button';
import { Steps, StepsItem, StepsIndicator, StepsContent, StepsSeparator } from '@shared/components/ui/steps';
import { useSignedUrl, extractStoragePath } from '@shared/hooks/useSignedUrl';
import { isImageDocument, STEPS, UploadStatus } from './addEmployee.types';

export const SectionTitle = ({ title }: { title: string }) => (
  <div className="flex items-center gap-3 mb-5">
    <span className="text-sm font-bold text-foreground">{title}</span>
    <div className="flex-1 h-px bg-border" />
  </div>
);

export const F = ({ label, htmlFor, required, error, children }: { label: string; htmlFor?: string; required?: boolean; error?: string; children: React.ReactNode }) => (
  <div>
    <Label htmlFor={htmlFor} className="text-sm mb-1.5 block text-foreground/80">
      {label} {required && <span className="text-destructive">*</span>}
    </Label>
    {children}
    {error && <p className="text-xs text-destructive mt-1">{error}</p>}
  </div>
);

export function StepIndicator({ step }: Readonly<{ step: number }>) {
  return (
    <div className="px-6 pt-4 pb-2 shrink-0">
      <Steps activeStep={step}>
        {STEPS.map((s, i) => (
          <React.Fragment key={s}>
            <StepsItem stepIndex={i} title={s}>
              <StepsIndicator stepIndex={i} />
              <StepsContent title={s} stepIndex={i} />
            </StepsItem>
            {i < STEPS.length - 1 && <StepsSeparator stepIndex={i} />}
          </React.Fragment>
        ))}
      </Steps>
    </div>
  );
}

// ─── Secure Upload Area — uses signed URLs for existing private docs ──────────
export const UploadArea = ({ inputId, label, icon, file, existingStoragePath, onFile, onRemove, status, errorText }: {
  inputId: string; label: string; icon: React.ReactNode; file: File | null; existingStoragePath?: string | null;
  onFile: (file: File) => void;
  onRemove: () => void;
  status?: UploadStatus;
  errorText?: string | null;
}) => {
  const { t } = useTranslation();
  const ref = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  // Generate a signed URL for existing document (private bucket)
  const storagePath = extractStoragePath(existingStoragePath);
  const signedUrl = useSignedUrl('employee-documents', storagePath);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDrag(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  };

  const hasContent = file || existingStoragePath;
  let previewNode: React.ReactNode = null;
  if (file) {
    const isImageFile = isImageDocument(file.name, file.type);
    previewNode = isImageFile
      ? <img src={URL.createObjectURL(file)} className="w-16 h-16 object-cover rounded-lg mx-auto" alt="" width={64} height={64} />
      : <div className="w-16 h-16 bg-muted rounded-lg flex items-center justify-center mx-auto"><FileText size={24} aria-hidden /></div>;
  } else if (signedUrl) {
    previewNode = isImageDocument(existingStoragePath)
      ? <img src={signedUrl} className="w-16 h-16 object-cover rounded-lg mx-auto" alt="" width={64} height={64} />
      : <div className="w-16 h-16 bg-muted rounded-lg flex items-center justify-center mx-auto"><FileText size={24} aria-hidden /></div>;
  } else if (existingStoragePath) {
    previewNode = <div className="w-16 h-16 bg-muted rounded-lg flex items-center justify-center mx-auto"><FileText size={24} aria-hidden /></div>;
  }

  const statusBadge = (() => {
    if (status === 'uploading') return <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary">{t('employeeDocumentUploading')}</span>;
    if (status === 'uploaded') return <span className="text-[10px] px-2 py-0.5 rounded-full bg-success/10 text-success">{t('employeeDocumentUploaded')}</span>;
    if (status === 'selected') return <span className="text-[10px] px-2 py-0.5 rounded-full bg-warning/10 text-warning">{t('employeeDocumentReady')}</span>;
    if (status === 'error') return <span className="text-[10px] px-2 py-0.5 rounded-full bg-destructive/10 text-destructive">{t('employeeDocumentUploadFailed')}</span>;
    return null;
  })();

  return (
    <div className="min-w-[130px] flex-1 space-y-2">
      <Label htmlFor={inputId} className="block text-sm font-semibold text-foreground">{label}</Label>
      <input
        ref={ref}
        id={inputId}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,.pdf"
        className="hidden"
        aria-describedby={errorText ? `${inputId}-error` : undefined}
        onChange={e => e.target.files?.[0] && onFile(e.target.files[0])}
      />
      <Button variant="ghost"
        type="button"
        aria-label={t('employeeDocumentUploadAction', { label })}
        aria-describedby={errorText ? `${inputId}-error` : undefined}
        className={`min-h-36 h-auto w-full whitespace-normal border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors ${drag ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'}`}
        onClick={() => ref.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            ref.current?.click();
          }
        }}
        onDragOver={e => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={handleDrop}
      >
        {hasContent ? (
          <div className="space-y-1">
            {previewNode}
            <p className="flex items-center justify-center gap-1 text-xs text-foreground truncate max-w-[120px] mx-auto">
              {file ? file.name : <><span>{t('employeeDocumentPreviouslyUploaded')}</span><LockKeyhole size={12} aria-hidden /></>}
            </p>
            {statusBadge}
          </div>
        ) : (
          <div className="min-w-0">
            <div className="mb-2 flex justify-center text-muted-foreground">{icon}</div>
            <p className="text-[10px] text-muted-foreground mt-1">{t('employeeDocumentDropHint')}</p>
            <p className="text-[10px] text-muted-foreground">{t('employeeDocumentFileFormats')}</p>
          </div>
        )}
      </Button>
      {hasContent && (
        <Button variant="ghost" type="button" onClick={onRemove} aria-label={t('employeeDocumentRemoveAction', { label })} className="mt-1 min-h-11 w-full gap-1 text-xs text-destructive hover:text-destructive">
          <Trash2 size={14} aria-hidden /> {t('employeeDocumentRemoveAction', { label })}
        </Button>
      )}
      {errorText && <p id={`${inputId}-error`} role="alert" className="text-[11px] text-destructive mt-1">{errorText}</p>}
    </div>
  );
}
