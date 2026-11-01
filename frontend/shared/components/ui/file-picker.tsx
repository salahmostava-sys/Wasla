import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Paperclip, X } from 'lucide-react';
import { cn } from '@shared/lib/utils';

export interface FilePickerProps {
  id: string;
  file: File | null;
  onChange: (file: File | null) => void;
  accept?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * A file field drawn in the app's own field chrome instead of the browser's.
 *
 * The native `<input type="file">` paints its button and "No file chosen" text in the
 * browser's language, not the app's, and that text neither wraps nor centres inside
 * a styled box — in Arabic it spilled past the field's border. The real input stays
 * in the DOM (visually hidden, still focusable) so `<label htmlFor={id}>` and keyboard
 * use behave exactly as before; this only replaces what is drawn.
 */
export function FilePicker({ id, file, onChange, accept, disabled, className }: Readonly<FilePickerProps>) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);

  const clear = () => {
    onChange(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div
      className={cn(
        'flex h-[38px] min-w-0 items-center gap-2 rounded-lg border border-[var(--ds-field-border)] bg-[var(--ds-field-bg)] ps-1 pe-2',
        'focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20',
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={accept}
        disabled={disabled}
        className="sr-only"
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
      />
      {/* Hidden from the accessibility tree so the input keeps the caller's label as its
          only accessible name; this is the mouse target, the input is the keyboard one. */}
      <label
        htmlFor={id}
        aria-hidden="true"
        className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-[var(--ds-surface-container)] px-2.5 text-xs font-semibold text-foreground hover:bg-[var(--ds-surface-high)]"
      >
        <Paperclip size={13} aria-hidden />
        {t('chooseFile')}
      </label>
      <ChosenFileName file={file} />
      {file && !disabled ? (
        <button
          type="button"
          onClick={clear}
          aria-label={t('removeFile')}
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X size={13} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

function ChosenFileName({ file }: Readonly<{ file: File | null }>) {
  const { t } = useTranslation();
  if (!file) return <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{t('noFileChosen')}</span>;
  return <span className="min-w-0 flex-1 truncate text-xs text-foreground" dir="auto" title={file.name}>{file.name}</span>;
}
