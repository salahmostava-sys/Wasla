import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2, FileText, LockKeyhole } from 'lucide-react';
import { Label } from '@shared/components/ui/label';
import { Button } from '@shared/components/ui/button';
import { Steps, StepsItem, StepsIndicator, StepsContent, StepsSeparator } from '@shared/components/ui/steps';
import { useSignedUrl, extractStoragePath } from '@shared/hooks/useSignedUrl';
import { isImageDocument, STEPS, UploadStatus } from './addEmployee.types';
import { useTl } from '@app/i18n/literals';

export const SectionTitle = ({ title, id }: { title: string; id?: string }) => (
  <div className="mb-1">
    <h2 id={id} className="text-base font-semibold leading-6 text-foreground">{title}</h2>
  </div>
);

export const F = ({
  label,
  htmlFor,
  required,
  error,
  labelAddon,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  /** Sits beside the label, e.g. an info icon that explains the field. */
  labelAddon?: React.ReactNode;
  children: React.ReactNode;
}) => {
  const tl = useTl();
  return (
  <div className="space-y-1.5">
    <div className="flex items-center gap-1.5">
      <Label htmlFor={htmlFor} className="text-sm font-medium leading-5 text-muted-foreground">
        {label} {required && <span className="text-destructive font-bold">*</span>}
      </Label>
      {labelAddon}
    </div>
    {children}
    {error && <p id={htmlFor ? `${htmlFor}-error` : undefined} className="text-xs text-destructive font-medium mt-1">{tl(error)}</p>}
  </div>
  );
};

export function employeeFieldAccessibility(id: string, label: string, error?: string) {
  return {
    'aria-label': label,
    'aria-invalid': Boolean(error),
    'aria-describedby': error ? `${id}-error` : undefined,
  };
}

export function StepIndicator({ step, onJump }: Readonly<{ step: number; onJump: (index: number) => void }>) {
  const { t } = useTranslation();
  const stepLabels = [t('basicData'), t('residencyAndDocuments'), t('employeeDocumentsUploadTitle')];
  return (
    <div className="px-3 py-3 sm:px-6 shrink-0 border-b border-border bg-card">
      <Steps activeStep={step} onStepClick={onJump} allowJumpAhead>
        {STEPS.map((s, i) => (
          <React.Fragment key={s}>
            <StepsItem stepIndex={i} title={stepLabels[i]}>
              <StepsIndicator stepIndex={i} />
              <StepsContent title={stepLabels[i]} stepIndex={i} />
            </StepsItem>
            {i < STEPS.length - 1 && <StepsSeparator stepIndex={i} />}
          </React.Fragment>
        ))}
      </Steps>
    </div>
  );
}

// ─── Secure Upload Area — uses signed URLs for existing private docs ──────────
export const UploadArea = ({
  inputId,
  label,
  icon,
  file,
  existingStoragePath,
  onFile,
  onRemove,
  status,
  errorText,
}: {
  inputId: string;
  label: string;
  icon: React.ReactNode;
  file: File | null;
  existingStoragePath?: string | null;
  onFile: (file: File) => void;
  onRemove: () => void;
  status?: UploadStatus;
  errorText?: string | null;
}) => {
  const { t } = useTranslation();
  const ref = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Generate a signed URL for existing document (private bucket)
  const storagePath = extractStoragePath(existingStoragePath);
  const signedUrl = useSignedUrl('employee-documents', storagePath);

  useEffect(() => {
    if (!file || !isImageDocument(file.name, file.type)) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  };

  const hasContent = file || existingStoragePath;
  let previewNode: React.ReactNode = null;
  if (file) {
    const isImageFile = isImageDocument(file.name, file.type);
    previewNode = isImageFile ? (
      <img
        src={previewUrl ?? undefined}
        className="w-16 h-16 object-cover rounded-xl mx-auto shadow-xs"
        alt=""
        width={64}
        height={64}
      />
    ) : (
      <div className="w-16 h-16 bg-muted/80 rounded-xl flex items-center justify-center mx-auto border border-border/60">
        <FileText size={24} className="text-muted-foreground" aria-hidden />
      </div>
    );
  } else if (signedUrl) {
    previewNode = isImageDocument(existingStoragePath) ? (
      <img
        src={signedUrl}
        className="w-16 h-16 object-cover rounded-xl mx-auto shadow-xs"
        alt=""
        width={64}
        height={64}
      />
    ) : (
      <div className="w-16 h-16 bg-muted/80 rounded-xl flex items-center justify-center mx-auto border border-border/60">
        <FileText size={24} className="text-muted-foreground" aria-hidden />
      </div>
    );
  } else if (existingStoragePath) {
    previewNode = (
      <div className="w-16 h-16 bg-muted/80 rounded-xl flex items-center justify-center mx-auto border border-border/60">
        <FileText size={24} className="text-muted-foreground" aria-hidden />
      </div>
    );
  }

  const statusBadge = (() => {
    if (status === 'uploading') {
      return (
        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
          {t('employeeDocumentUploading')}
        </span>
      );
    }
    if (status === 'uploaded') {
      return (
        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-success/10 text-success border border-success/20">
          {t('employeeDocumentUploaded')}
        </span>
      );
    }
    if (status === 'selected') {
      return (
        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-warning/10 text-warning border border-warning/20">
          {t('employeeDocumentReady')}
        </span>
      );
    }
    if (status === 'error') {
      return (
        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-destructive/10 text-destructive border border-destructive/20">
          {t('employeeDocumentUploadFailed')}
        </span>
      );
    }
    return null;
  })();

  return (
    <div className="min-w-[130px] flex-1 space-y-2">
      <Label htmlFor={inputId} className="block text-xs font-semibold text-foreground">
        {label}
      </Label>
      <input
        ref={ref}
        id={inputId}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,.pdf"
        className="hidden"
        aria-describedby={errorText ? `${inputId}-error` : undefined}
        onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
      />
      <Button
        variant="ghost"
        type="button"
        aria-label={t('employeeDocumentUploadAction', { label })}
        aria-describedby={errorText ? `${inputId}-error` : undefined}
        className={`min-h-36 h-auto w-full whitespace-normal border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition-[color,background-color,border-color,box-shadow,opacity,transform] duration-200 ${
          drag
            ? 'border-primary bg-primary/5 scale-[0.99]'
            : 'border-border/80 bg-background/50 hover:border-primary/50 hover:bg-muted/20'
        }`}
        onClick={() => ref.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            ref.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={handleDrop}
      >
        {hasContent ? (
          <div className="space-y-1.5 w-full">
            {previewNode}
            <p className="flex items-center justify-center gap-1 text-xs font-medium text-foreground truncate max-w-[150px] mx-auto">
              {file ? (
                file.name
              ) : (
                <>
                  <span>{t('employeeDocumentPreviouslyUploaded')}</span>
                  <LockKeyhole size={12} className="shrink-0 text-muted-foreground" aria-hidden />
                </>
              )}
            </p>
            {statusBadge}
          </div>
        ) : (
          <div className="min-w-0">
            <div className="mb-2 flex justify-center text-muted-foreground/80">{icon}</div>
            <p className="text-xs font-medium text-foreground/80 mt-1">{t('employeeDocumentDropHint')}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{t('employeeDocumentFileFormats')}</p>
          </div>
        )}
      </Button>
      {hasContent && (
        <Button
          variant="ghost"
          type="button"
          onClick={onRemove}
          aria-label={t('employeeDocumentRemoveAction', { label })}
          className="mt-1 min-h-11 w-full gap-1.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 rounded-xl sm:min-h-8"
        >
          <Trash2 size={14} aria-hidden />
          <span>{t('employeeDocumentRemoveAction', { label })}</span>
        </Button>
      )}
      {errorText && (
        <p id={`${inputId}-error`} role="alert" className="text-xs text-destructive mt-1 font-medium">
          {errorText}
        </p>
      )}
    </div>
  );
};
