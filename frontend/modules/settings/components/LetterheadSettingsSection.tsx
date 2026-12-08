import { useEffect, useId, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { FileSignature, Loader2, Save, X } from 'lucide-react';
import { BaseInput } from '@shared/components/ui/base-input';
import { Button } from '@shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@shared/components/ui/card';
import { FilePicker } from '@shared/components/ui/file-picker';
import { useToast } from '@shared/hooks/use-toast';
import { useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useLanguage } from '@app/providers/LanguageContext';
import { letterheadService } from '@services/letterheadService';
import { getErrorMessage } from '@shared/lib/query';
import { logError } from '@shared/lib/logger';
import { settingsQueryKeys } from '@shared/lib/queryKeys/settings';

type ImageKind = 'stamp' | 'signature';

const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp';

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

/** Object URL for a picked file, revoked when it changes. */
function usePendingPreview(file: File | null): string | null {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  return url;
}

interface ImageFieldProps {
  kind: ImageKind;
  label: string;
  path: string | null;
  file: File | null;
  disabled: boolean;
  onFile: (file: File | null) => void;
  onRemove: () => void;
}

function ImageField({ kind, label, path, file, disabled, onFile, onRemove }: Readonly<ImageFieldProps>) {
  const { t } = useTranslation();
  const id = useId();
  const saved = useSavedImage(file ? null : path);
  const pending = usePendingPreview(file);
  const preview = pending ?? saved.data ?? null;
  const hasImage = Boolean(file || path);

  return (
    <div className="space-y-2">
      <label htmlFor={`${id}-${kind}`} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <div className="flex items-center gap-3">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-border bg-[var(--ds-surface-container)] p-1">
          {preview ? (
            <img src={preview} alt={label} width={72} height={72} className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-center text-[11px] text-muted-foreground">{t('letterheadNoImage')}</span>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <FilePicker id={`${id}-${kind}`} file={file} onChange={onFile} accept={IMAGE_ACCEPT} disabled={disabled} />
          {hasImage && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs text-destructive"
              disabled={disabled}
              onClick={onRemove}
              aria-label={`${t('letterheadRemoveImage')} ${label}`}
            >
              <X size={12} aria-hidden />
              {t('letterheadRemoveImage')}
            </Button>
          )}
        </div>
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

  const { data, error } = useQuery({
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

  useEffect(() => {
    if (!data) return;
    setManagerName(data.managerName);
    setManagerTitle(data.managerTitle);
    setStampPath(data.stampPath);
    setSignaturePath(data.signaturePath);
  }, [data]);

  const handleSave = async () => {
    if (!canEdit) return;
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
      <CardHeader className="flex-row items-center gap-3 space-y-0">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <FileSignature size={20} aria-hidden />
        </div>
        <div>
          <CardTitle>{t('letterheadSectionTitle')}</CardTitle>
          <CardDescription>{t('letterheadSectionSubtitle')}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {error && <p className="text-sm text-destructive">{t('letterheadLoadError')}</p>}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <BaseInput
            label={t('letterheadManagerName')}
            value={managerName}
            onChange={(e) => setManagerName(e.target.value)}
            disabled={!canEdit}
            dir="rtl"
          />
          <BaseInput
            label={t('letterheadManagerTitle')}
            value={managerTitle}
            onChange={(e) => setManagerTitle(e.target.value)}
            disabled={!canEdit}
            dir="rtl"
          />
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <ImageField
            kind="stamp"
            label={t('letterheadStamp')}
            path={stampPath}
            file={stampFile}
            disabled={!canEdit}
            onFile={setStampFile}
            onRemove={() => { setStampFile(null); setStampPath(null); }}
          />
          <ImageField
            kind="signature"
            label={t('letterheadSignature')}
            path={signaturePath}
            file={signatureFile}
            disabled={!canEdit}
            onFile={setSignatureFile}
            onRemove={() => { setSignatureFile(null); setSignaturePath(null); }}
          />
        </div>
        <p className="text-xs text-muted-foreground">{t('letterheadImageHint')}</p>
        <div className="flex justify-end">
          <Button type="button" onClick={handleSave} disabled={saving || !canEdit} className="min-w-36 gap-2">
            {saving ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Save size={14} aria-hidden />}
            {t('letterheadSave')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
