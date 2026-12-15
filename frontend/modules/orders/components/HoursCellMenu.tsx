import { useState, type KeyboardEvent, type ReactElement } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@shared/components/ui/popover';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { useTl } from '@app/i18n/literals';
import { parseHoursInput } from '@modules/orders/lib/hoursGrid';
import { formatHours } from '@modules/orders/lib/hoursFormat';

const QUICK_HOURS = [8, 9, 10, 11, 12] as const;

type Props = {
  open: boolean;
  /** The cell button the menu opens from. */
  trigger: ReactElement;
  employeeName: string;
  day: number;
  value: number | undefined;
  defaultHours: number | null;
  /** Text already typed on the focused cell, e.g. "9". */
  initialInput?: string;
  /** Grid semantics: hours > 0, 0 = absent, -1 paid leave, -2 sick leave, null = clear. */
  onCommit: (value: number | null) => void;
  onClose: () => void;
};

const STATUS_ITEMS = [
  { value: 0, label: 'غائب (0)', swatch: 'bg-destructive' },
  { value: -1, label: 'إجازة براتب', swatch: 'bg-info' },
  { value: -2, label: 'إجازة مرضى', swatch: 'bg-warning' },
  { value: null, label: 'فارغ (مسح)', swatch: 'bg-muted-foreground/25' },
] as const;

export function HoursCellMenu({
  open,
  trigger,
  employeeName,
  day,
  value,
  defaultHours,
  initialInput,
  onCommit,
  onClose,
}: Readonly<Props>) {
  const tl = useTl();
  const [draft, setDraft] = useState(() => initialInput ?? (value !== undefined && value > 0 ? String(value) : ''));
  const [error, setError] = useState<string | null>(null);

  const commitDraft = () => {
    const hours = parseHoursInput(draft);
    if (hours === null) {
      setError(tl('اكتب عدد ساعات بين 0.5 و 24'));
      return;
    }
    onCommit(hours);
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitDraft();
    }
  };

  return (
    <Popover open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <PopoverTrigger>{trigger}</PopoverTrigger>
      <PopoverContent aria-label={tl('تعديل الخلية')} side="bottom" align="center" className="w-64 p-2" dir="rtl">
        <p className="px-1 pb-2 text-xs text-muted-foreground">
          {tl('{{name}} — يوم {{day}}', { name: employeeName, day })}
        </p>
        <div className="flex gap-1.5 px-1">
          <Input
            type="text"
            inputMode="decimal"
            autoFocus // skipcq: JS-0757
            aria-label={tl('عدد الساعات')}
            aria-invalid={error !== null}
            placeholder={tl('اكتب الساعات… مثلاً 9.5')}
            value={draft}
            onChange={(event) => { setDraft(event.target.value); setError(null); }}
            onKeyDown={onInputKeyDown}
            className="h-8 flex-1 text-sm tabular-nums"
          />
          <Button type="button" size="sm" className="h-8 px-3 text-xs" onClick={commitDraft}>
            {tl('حفظ')}
          </Button>
        </div>
        {error && <p role="alert" className="px-1 pt-1 text-xs text-destructive">{error}</p>}
        <div className="flex gap-1 px-1 pt-2">
          {QUICK_HOURS.map((hours) => (
            <Button
              key={hours}
              type="button"
              variant="outline"
              size="sm"
              className="h-7 flex-1 px-0 text-xs font-semibold tabular-nums text-success"
              onClick={() => onCommit(hours)}
            >
              {hours}
            </Button>
          ))}
        </div>
        <div className="my-2 border-t border-border" />
        <div className="flex flex-col">
          {defaultHours !== null && (
            <MenuItem swatch="bg-success" onClick={() => onCommit(defaultHours)}>
              {tl('حاضر (= {{hours}} س)', { hours: formatHours(defaultHours) })}
            </MenuItem>
          )}
          {STATUS_ITEMS.map((item) => (
            <MenuItem key={item.label} swatch={item.swatch} onClick={() => onCommit(item.value)}>
              {tl(item.label)}
            </MenuItem>
          ))}
        </div>
        <p className="px-1 pt-2 text-xs text-muted-foreground">
          {tl('أو من غير ما تفتح القائمة: قف على الخلية واكتب الرقم ← Enter')}
        </p>
      </PopoverContent>
    </Popover>
  );
}

function MenuItem({ swatch, onClick, children }: Readonly<{ swatch: string; onClick: () => void; children: string }>) {
  return (
    <Button type="button" variant="ghost" size="sm" className="h-8 justify-start gap-2 px-2 text-xs font-normal" onClick={onClick}>
      <span className={`inline-block h-2.5 w-2.5 rounded-sm ${swatch}`} aria-hidden />
      {children}
    </Button>
  );
}
