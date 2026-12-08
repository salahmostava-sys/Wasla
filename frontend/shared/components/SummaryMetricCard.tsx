import type { LucideIcon } from 'lucide-react';
import { Skeleton } from '@shared/components/ui/skeleton';

export type SummaryMetricTone = 'primary' | 'success' | 'warning' | 'destructive' | 'info' | 'neutral';

/**
 * A summary tile (DESIGN.md §4): tinted by its tone, no icon, read top to bottom —
 * label, the big figure in Inter Tight 800, then an optional caption. Two still fit
 * side by side on a phone, so the figure steps down to 32px below `sm`.
 *
 * `icon` is accepted for the existing call sites and ignored: the tile's tint and the
 * label already say what the figure is.
 */
export function SummaryMetricCard({
  label,
  value,
  description,
  tone = 'primary',
  loading = false,
}: Readonly<{
  icon?: LucideIcon;
  label: string;
  value: string | number;
  description?: string;
  tone?: SummaryMetricTone;
  /** While the data is on its way, show a placeholder — never a «0» that looks like a real count. */
  loading?: boolean;
}>) {
  return (
    <div className="summary-tone-card ds-section flex min-w-0 flex-col gap-1.5 px-5 py-[18px]" data-summary-tone={tone}>
      <p className="min-w-0 break-words text-[13px] font-medium leading-5 text-muted-foreground">{label}</p>
      <div className="min-w-0 [overflow-wrap:anywhere]">
        {loading ? (
          <Skeleton className="h-9 w-16" aria-label="…" />
        ) : (
          <p className="kpi-value text-[2rem] leading-none text-foreground sm:text-[2.375rem]">{value}</p>
        )}
        {description ? <p className="mt-1.5 text-xs text-muted-foreground">{description}</p> : null}
      </div>
    </div>
  );
}
