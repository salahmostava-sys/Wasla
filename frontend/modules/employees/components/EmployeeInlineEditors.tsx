import type React from 'react';
import { useEffect, useState, useId, forwardRef } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@shared/components/ui/popover';
import { cn } from '@shared/lib/utils';
import { normalizeArabicDigits } from '@shared/lib/formatters';
import { useTranslation } from 'react-i18next';
import { getErrorMessage } from '@services/serviceError';

const InlineEditTrigger = forwardRef<HTMLButtonElement, Readonly<{
  children: React.ReactNode;
  saving?: boolean;
  title?: string;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
}>>((props, ref) => {
  const { t } = useTranslation();
  const { children, saving = false, title = t('clickToEdit'), onClick, ...rest } = props;

  return (
    <Button variant="ghost"
      ref={ref}
      type="button"
      title={title}
      className="group relative flex h-full w-full min-h-11 items-center justify-center rounded-sm px-1 py-0 transition-colors hover:bg-muted/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 cursor-text sm:min-h-[22px]"
      onClick={(event) => {
        event.stopPropagation();
        onClick?.(event);
      }}
      {...(rest)}
    >
      <div className="min-w-0 w-full flex items-center justify-center pointer-events-none">{children}</div>
      {saving && (
        <Loader2 size={12} className="absolute end-1.5 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground" />
      )}
    </Button>
  );
});
InlineEditTrigger.displayName = 'InlineEditTrigger';

export type InlineSelectEditorProps = Readonly<{
  value: string;
  options: { value: string; label: string }[];
  onSave: (v: string) => Promise<void>;
  renderDisplay: () => React.ReactNode;
}>;

function InlineEditorPopover({
  open,
  setOpen,
  saving,
  renderDisplay,
  children,
  widthClass = "w-64"
}: Readonly<{
  open: boolean;
  setOpen: (v: boolean) => void;
  saving: boolean;
  renderDisplay: () => React.ReactNode;
  children: React.ReactNode;
  widthClass?: string;
}>) {
  if (!open) {
    return (
      <InlineEditTrigger saving={saving} onClick={() => setOpen(true)}>
        {renderDisplay()}
      </InlineEditTrigger>
    );
  }

  return (
    <Popover modal={false} open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <InlineEditTrigger saving={saving}>{renderDisplay()}</InlineEditTrigger>
      </PopoverTrigger>
      <PopoverContent
        className={cn("w-64 p-3", widthClass)}
        align="center"
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

export function InlineSelectEditor({
  value,
  options,
  onSave,
  renderDisplay,
}: Readonly<InlineSelectEditorProps>) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSelect = async (nextValue: string) => {
    setError(null);
    setSaving(true);
    try {
      await onSave(nextValue);
      setOpen(false);
    } catch (err: unknown) {
      setError(getErrorMessage(err, t('saveEditFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <InlineEditorPopover open={open} setOpen={setOpen} saving={saving} renderDisplay={renderDisplay} widthClass="w-56 p-2">
      <div className="space-y-1">
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        {options.map((option) => {
          const isSelected = option.value === value;
          return (
            <Button variant="ghost"
              key={option.value}
              type="button"
              disabled={saving}
              onClick={() => { handleSelect(option.value).catch(() => undefined); }}
              aria-pressed={isSelected}
              className="flex min-h-11 w-full items-center justify-between rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0"
            >
              <span>{option.label}</span>
              {isSelected && <Check size={14} className="text-primary" />}
            </Button>
          );
        })}
      </div>
    </InlineEditorPopover>
  );
}

export type InlineInputEditorProps = Readonly<{
  value: string;
  onSave: (v: string) => Promise<void>;
  renderDisplay: () => React.ReactNode;
  inputType?: 'text' | 'email' | 'date';
  dir?: 'rtl' | 'ltr' | 'auto';
  placeholder?: string;
  ariaLabel?: string;
  validate?: (value: string) => string | null;
}>;

export function InlineInputEditor({
  value,
  onSave,
  renderDisplay,
  inputType = 'text',
  dir = 'auto',
  placeholder = '',
  ariaLabel,
  validate,
}: Readonly<InlineInputEditorProps>) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();

  useEffect(() => {
    if (!open) {
      setDraft(value);
      setError(null);
    }
  }, [open, value]);

  const handleSave = async () => {
    const nextValue = inputType === 'date' ? draft : draft.trim();
    const validationError = validate?.(nextValue) ?? null;
    if (validationError) {
      setError(validationError);
      return;
    }
    setSaving(true);
    try {
      await onSave(nextValue);
      setOpen(false);
    } catch (err: unknown) {
      setError(getErrorMessage(err, t('saveEditFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <InlineEditorPopover open={open} setOpen={setOpen} saving={saving} renderDisplay={renderDisplay}>
      <div className="space-y-3">
        <div>
          <Input
            type={inputType}
            aria-label={ariaLabel}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            value={draft}
            dir={dir}
            placeholder={placeholder}
            onChange={(event) => {
              setError(null);
              setDraft(inputType === 'date' ? normalizeArabicDigits(event.target.value) : event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                handleSave().catch(() => undefined);
              }
            }}
            autoFocus // skipcq: JS-0757
          />
          {error && <p id={errorId} role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-11 px-3 sm:h-8"
            onClick={() => {
              setDraft(value);
              setOpen(false);
            }}
            disabled={saving}
          >
            {t('cancel')}
          </Button>
          <div className="flex items-center gap-2">
            {value && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-11 px-3 text-destructive hover:text-destructive sm:h-8"
                onClick={() => setDraft('')}
                disabled={saving}
              >
                {t('clear')}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              className="h-11 px-3 sm:h-8"
              onClick={() => { handleSave().catch(() => undefined); }}
              disabled={saving}
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : t('save')}
            </Button>
          </div>
        </div>
      </div>
    </InlineEditorPopover>
  );
}

export type InlineMultiSelectEditorProps = Readonly<{
  canRemoveExisting?: boolean;
  values: string[];
  options: Array<{ value: string; label: string }>;
  onSave: (values: string[]) => Promise<void>;
  renderDisplay: () => React.ReactNode;
  label?: string;
}>;

export function InlineMultiSelectEditor({
  canRemoveExisting = true,
  values,
  options,
  onSave,
  renderDisplay,
  label,
}: Readonly<InlineMultiSelectEditorProps>) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedValues, setSelectedValues] = useState<Set<string>>(new Set(values));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setSelectedValues(new Set(values));
    }
  }, [open, values]);

  const handleToggle = (nextValue: string) => {
    setSelectedValues((current) => {
      const next = new Set(current);
      if (next.has(nextValue)) next.delete(nextValue);
      else next.add(nextValue);
      return next;
    });
  };

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      await onSave(Array.from(selectedValues));
      setOpen(false);
    } catch (err: unknown) {
      setError(getErrorMessage(err, t('saveEditFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <InlineEditorPopover open={open} setOpen={setOpen} saving={saving} renderDisplay={renderDisplay} widthClass="w-52 p-2">
      <div className="space-y-1.5">
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <div className="flex items-center justify-between px-1 pb-1 border-b border-border/40 text-xs font-medium text-muted-foreground">
          <span>{label ?? t('cities')} ({selectedValues.size})</span>
          {selectedValues.size > 0 && (canRemoveExisting || values.length === 0) && (
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={() => setSelectedValues(new Set())}
              disabled={saving}
              className="h-11 px-2 text-xs text-muted-foreground hover:text-destructive hover:bg-transparent sm:h-5"
            >
              {t('clear')}
            </Button>
          )}
        </div>

        <div className="max-h-52 overflow-y-auto overflow-x-hidden space-y-0.5 pe-0.5 [scrollbar-width:thin]">
          {options.map((option) => {
            const isSelected = selectedValues.has(option.value);
            return (
              <Button
                variant="ghost"
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                disabled={saving || (!canRemoveExisting && values.includes(option.value))}
                onClick={() => handleToggle(option.value)}
                className={cn(
                  "flex min-h-11 h-auto w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-normal transition-colors text-start group sm:min-h-0",
                  isSelected
                    ? "bg-primary/10 text-primary font-semibold hover:bg-primary/15"
                    : "text-foreground hover:bg-muted/70",
                  "disabled:cursor-not-allowed disabled:opacity-50"
                )}
              >
                <span className="truncate">{option.label}</span>
                <div
                  className={cn(
                    "flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-muted-foreground/30 bg-background group-hover:border-muted-foreground/50"
                  )}
                >
                  {isSelected && <Check size={11} strokeWidth={3} />}
                </div>
              </Button>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-1.5 pt-1.5 border-t border-border/40">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-11 px-2.5 text-xs text-muted-foreground hover:text-foreground sm:h-7"
            onClick={() => {
              setSelectedValues(new Set(values));
              setOpen(false);
            }}
            disabled={saving}
          >
            {t('cancel')}
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-11 px-3 text-xs gap-1 sm:h-7"
            onClick={() => { handleSave().catch(() => undefined); }}
            disabled={saving}
          >
            {saving ? <Loader2 size={12} className="animate-spin" /> : t('save')}
          </Button>
        </div>
      </div>
    </InlineEditorPopover>
  );
}
