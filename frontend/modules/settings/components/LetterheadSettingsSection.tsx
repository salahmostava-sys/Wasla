import { useEffect, useId, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Loader2, Save, X } from 'lucide-react';
import { BaseInput } from '@shared/components/ui/base-input';
import { Button } from '@shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@shared/components/ui/card';
import { LETTERHEAD_IMAGE_TYPES, prepareLetterheadImage } from '@shared/lib/letterheadImage';
import { DrawSignatureDialog } from './DrawSignatureDialog';
import { useToast } from '@shared/hooks/use-toast';
import { useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useLanguage } from '@app/providers/LanguageContext';
import { letterheadService } from '@services/letterheadService';
import { getErrorMessage } from '@shared/lib/query';
import { logError } from '@shared/lib/logger';
import { settingsQueryKeys } from '@shared/lib/queryKeys/settings';

type ImageKind = 'stamp' | 'signature';


/** A saved letterhead image, loaded through a short-lived signed URL as a data URL. */
function useSavedImage(path: string | null) {
  const { enabled } = useAuthQueryGate();
  return useQuery({
    queryKey: settingsQueryKeys.letterheadImage(path ?? ''),
    queryFn: () => letterheadService.getLetterheadImageDataUrl(path ?? ''),
    enabled: enabled && Boolean(path),
    staleTime: 5 * 60_000,
  });
}

/** Object URL for a picked file, created and revoked cleanly across StrictMode mounts. */
function usePendingPreview(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);
  return url;
}

interface ImageFieldProps {
  kind: ImageKind;
  label: string;
  path: string | null;
  file: File | null;
  disabled: boolean;
  onFile: (file: File) => void;
  onDraw?: () => void;
  onRemove: () => void;
}

function ImageField({ kind, label, path, file, disabled, onFile, onDraw, onRemove }: Readonly<ImageFieldProps>) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const saved = useSavedImage(file ? null : path);
  const pending = usePendingPreview(file);
  const preview = pending ?? saved.data ?? null;
  const hasImage = Boolean(file || path);

  return (
    <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-3 rounded-xl bg-muted/60 p-3 sm:grid-cols-[6rem_minmax(0,1fr)_auto] sm:p-4">
      <div className="flex h-16 items-center justify-center rounded-lg border border-border bg-card p-2">
        {preview ? (
          <img src={preview} alt={label} className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="text-center text-xs text-muted-foreground">{t('letterheadNoImage')}</span>
        )}
      </div>
      <div className="space-y-1">
        <label htmlFor={id} className="text-sm font-semibold text-foreground">{label}</label>
        <p id={id + '-hint'} className="text-xs leading-relaxed text-muted-foreground">
          {t(kind === 'stamp' ? 'letterheadStampHint' : 'letterheadSignatureHint')}
        </p>
      </div>
      <div className="col-span-full flex flex-wrap items-center gap-2 sm:col-span-1 sm:max-w-52 sm:justify-end">
        <input
          ref={input}
          id={id}
          type="file"
          accept={LETTERHEAD_IMAGE_TYPES.join(',')}
          disabled={disabled}
          aria-describedby={id + '-hint'}
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (selected) onFile(selected);
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          aria-describedby={id + '-hint'}
          onClick={() => input.current?.click()}
        >
          {t(kind === 'stamp' ? 'letterheadUploadStamp' : 'letterheadUploadSignature')}
        </Button>
        {onDraw && (
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onDraw}>
            {t('letterheadDraw')}
          </Button>
        )}
        {hasImage && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive"
            disabled={disabled}
            onClick={onRemove}
            aria-label={t('letterheadRemoveImage') + ' ' + label}
          >
            <X size={14} aria-hidden />
            {t('letterheadRemoveImage')}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * «الخطابات الرسمية»: manager name/title, stamp and signature printed on
 * letters. Images go to the private company-letterhead bucket under new
 * versioned paths, so letters that froze an older path still print it.
 */
export default function LetterheadSettingsSection({ canEdit }: Readonly<{ canEdit: boolean }>) {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { enabled } = useAuthQueryGate();

  const { data, error, isSuccess } = useQuery({
    queryKey: settingsQueryKeys.letterhead,
    queryFn: () => letterheadService.getLetterhead(),
    enabled,
    staleTime: 5 * 60_000,
  });

  const [managerName, setManagerName] = useState('');
  const [managerTitle, setManagerTitle] = useState('');
  const [stampPath, setStampPath] = useState<string | null>(null);
  const [signaturePath, setSignaturePath] = useState<string | null>(null);
  const [stampFile, setStampFile] = useState<File | null>(null);
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [imageError, setImageError] = useState(false);
  const disabled = !canEdit || !isSuccess || saving || processing;

  const selectImage = async (kind: ImageKind, file: File) => {
    setProcessing(true);
    setImageError(false);
    try {
      const prepared = await prepareLetterheadImage(file);
      if (kind === 'stamp') setStampFile(prepared);
      else setSignatureFile(prepared);
    } catch (prepareError: unknown) {
      logError('[LetterheadSettings] image prepare failed', prepareError);
      setImageError(true);
    } finally {
      setProcessing(false);
    }
  };

  useEffect(() => {
    if (!data) return;
    setManagerName(data.managerName);
    setManagerTitle(data.managerTitle);
    setStampPath(data.stampPath);
    setSignaturePath(data.signaturePath);
  }, [data]);

  const handleSave = async () => {
    if (disabled) return;
    setSaving(true);
    try {
      const nextStamp = stampFile ? await letterheadService.uploadLetterheadImage('stamp', stampFile) : stampPath;
      const nextSignature = signatureFile
        ? await letterheadService.uploadLetterheadImage('signature', signatureFile)
        : signaturePath;
      await letterheadService.saveLetterhead({
        managerName: managerName.trim(),
        managerTitle: managerTitle.trim(),
        stampPath: nextStamp,
        signaturePath: nextSignature,
      });
      setStampPath(nextStamp);
      setSignaturePath(nextSignature);
      setStampFile(null);
      setSignatureFile(null);
      await queryClient.invalidateQueries({ queryKey: settingsQueryKeys.letterhead });
      toast({ title: t('letterheadSaved') });
    } catch (err: unknown) {
      logError('[LetterheadSettings] save failed', err);
      toast({ title: t('letterheadSaveError'), description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card id="letterhead" className="ds-section rounded-2xl" dir={isRTL ? 'rtl' : 'ltr'}>
      <CardHeader>
        <CardTitle>{t('letterheadSectionTitle')}</CardTitle>
        <CardDescription>{t('letterheadSectionSubtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {error && <p className="text-sm text-destructive">{t('letterheadLoadError')}</p>}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <BaseInput
            label={t('letterheadManagerName')}
            value={managerName}
            onChange={(e) => setManagerName(e.target.value)}
            disabled={disabled}
            dir="rtl"
          />
          <BaseInput
            label={t('letterheadManagerTitle')}
            value={managerTitle}
            onChange={(e) => setManagerTitle(e.target.value)}
            disabled={disabled}
            dir="rtl"
          />
        </div>
        <div className="space-y-3">
          <ImageField
            kind="stamp"
            label={t('letterheadStamp')}
            path={stampPath}
            file={stampFile}
            disabled={disabled}
            onFile={(file) => void selectImage('stamp', file)}
            onRemove={() => { setStampFile(null); setStampPath(null); }}
          />
          <ImageField
            kind="signature"
            label={t('letterheadSignature')}
            path={signaturePath}
            file={signatureFile}
            disabled={disabled}
            onFile={(file) => void selectImage('signature', file)}
            onDraw={() => setDrawing(true)}
            onRemove={() => { setSignatureFile(null); setSignaturePath(null); }}
          />
        </div>
        {processing && <p role="status" className="text-xs text-muted-foreground">{t('letterheadProcessing')}</p>}
        {imageError && <p role="alert" className="text-sm text-destructive">{t('letterheadImageError')}</p>}
        {drawing && (
          <DrawSignatureDialog
            onClose={() => setDrawing(false)}
            onDraw={(file) => {
              setSignatureFile(file);
              setImageError(false);
              setDrawing(false);
            }}
          />
        )}
        <div className="flex justify-end">
          <Button type="button" onClick={handleSave} disabled={disabled} className="min-w-36 gap-2">
            {saving ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Save size={14} aria-hidden />}
            {t('letterheadSave')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
