import type { ReactNode } from 'react';
import { Loader2, ExternalLink, Trash2, FileText } from 'lucide-react';
import { useSignedUrl, extractStoragePath } from '@shared/hooks/useSignedUrl';
import { isImageDocument } from './employeeProfile.utils';
import { Button } from '@shared/components/ui/button';
import { useTl } from '@app/i18n/literals';

export const SecureDocThumb = ({
  storagePath, label, onDelete
}: { storagePath: string | null | undefined; label: string; onDelete?: () => void }) => {
  const tl = useTl();
  const path = extractStoragePath(storagePath);
  const signedUrl = useSignedUrl('employee-documents', path);

  if (!path) return null;

  let thumb: ReactNode;
  if (signedUrl && isImageDocument(path)) {
    thumb = (
      <a href={signedUrl} target="_blank" rel="noreferrer" className="group">
        <img
          src={signedUrl}
          width={80}
          height={80}
          className="w-20 h-20 object-cover rounded-lg border border-border group-hover:opacity-80 transition-opacity"
          alt={label}
        />
      </a>
    );
  } else if (signedUrl) {
    thumb = (
      <a
        href={signedUrl}
        target="_blank"
        rel="noreferrer"
        className="w-20 h-20 rounded-lg border border-border bg-muted flex items-center justify-center"
      >
        <FileText size={28} className="text-muted-foreground" aria-hidden />
      </a>
    );
  } else {
    thumb = (
      <div className="w-20 h-20 rounded-lg border border-border bg-muted flex items-center justify-center">
        <Loader2 size={16} className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1 relative">
      {thumb}
      <p className="text-xs text-center text-muted-foreground">{label}</p>
      <div className="flex items-center gap-3">
        {signedUrl && (
          <a
            href={signedUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-0.5 text-xs text-primary hover:underline"
          >
            <ExternalLink size={9} />{' '}{tl('فتح')}
          </a>
        )}
        {signedUrl && onDelete && (
          <Button variant="ghost" type="button"
            onClick={onDelete}
            className="flex items-center gap-0.5 text-xs text-destructive hover:underline"
          >
            <Trash2 size={9} className="text-destructive" />{' '}{tl('حذف')}
          </Button>
        )}
      </div>
    </div>
  );
};

export function ProfileInfoField({
  label,
  value,
  dir,
}: Readonly<{ label: string; value: ReactNode; dir?: string }>) {
  return (
    <div className="flex flex-col justify-center rounded-xl border border-border/40 bg-muted/20 p-3.5 text-start transition-colors hover:border-border/80">
      <p className="mb-1 text-xs font-semibold text-muted-foreground">{label}</p>
      <div className={`text-start text-sm font-bold text-foreground ${dir === 'ltr' ? 'font-mono' : ''}`} dir={dir}>{value || '—'}</div>
    </div>
  );
}
