import { useTl } from '@app/i18n/literals';
import { hoursStatus, type HoursStatusKind } from '@modules/orders/lib/hoursGrid';
import { formatHours } from '@modules/orders/lib/hoursFormat';

const STATUS_TEXT: Record<HoursStatusKind, string> = {
  ok: 'text-success',
  near: 'text-warning',
  far: 'text-destructive',
};

const STATUS_CHIP: Record<HoursStatusKind, string> = {
  ok: 'bg-success/10 text-success',
  near: 'bg-warning/15 text-warning',
  far: 'bg-destructive/10 text-destructive',
};

const STATUS_BAR: Record<HoursStatusKind, string> = {
  ok: 'bg-success',
  near: 'bg-warning',
  far: 'bg-destructive',
};

const CHIP_BASE = 'inline-flex h-5 items-center whitespace-nowrap rounded-full px-1.5 text-xs font-semibold';

/** «200/260», a progress bar and «صالح» / «−20» for one employee's month. */
export function HoursSummaryCell({ hours, target }: Readonly<{ hours: number; target: number }>) {
  const tl = useTl();
  const { kind, remaining } = hoursStatus(hours, target);
  const percent = Math.min(100, target > 0 ? (hours / target) * 100 : 0);
  return (
    <div className="flex items-center gap-1.5 px-1.5">
      <span className="tabular-nums text-xs whitespace-nowrap">
        <span className={`font-bold ${STATUS_TEXT[kind]}`}>{formatHours(hours)}</span>
        <span className="text-muted-foreground/70">/{formatHours(target)}</span>
      </span>
      <span className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-muted-foreground/15" aria-hidden>
        <span className={`block h-full rounded-full ${STATUS_BAR[kind]}`} style={{ width: `${percent}%` }} />
      </span>
      <span data-hours-status={kind} className={`${CHIP_BASE} ${STATUS_CHIP[kind]}`}>
        {kind === 'ok' ? tl('صالح') : `−${formatHours(remaining)}`}
      </span>
    </div>
  );
}

/** «تارجت الشهر 260 س · صالح 3 · قريب 2 · بعيد 5» above the grid. */
export function HoursStatusCounters({ target, counts }: Readonly<{ target: number; counts: Record<HoursStatusKind, number> }>) {
  const tl = useTl();
  const labels: Record<HoursStatusKind, string> = { ok: tl('صالح'), near: tl('قريب'), far: tl('بعيد') };
  return (
    <span className="inline-flex h-9 items-center gap-2.5 rounded-lg border border-border/80 bg-card px-2.5 text-xs shadow-2xs">
      <span className="text-muted-foreground">
        {tl('تارجت الشهر {{hours}} س', { hours: formatHours(target) })}
      </span>
      {(['ok', 'near', 'far'] as const).map((kind) => (
        <span key={kind} className={`${CHIP_BASE} ${STATUS_CHIP[kind]}`}>
          {`${labels[kind]} ${counts[kind]}`}
        </span>
      ))}
    </span>
  );
}
