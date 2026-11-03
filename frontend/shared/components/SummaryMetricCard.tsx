import type { LucideIcon } from 'lucide-react';
import { Skeleton } from '@shared/components/ui/skeleton';

export type SummaryMetricTone = 'primary' | 'success' | 'warning' | 'destructive' | 'info' | 'neutral';

const toneIconStyles: Record<SummaryMetricTone, string> = {
  primary: 'bg-primary/10 text-primary',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  destructive: 'bg-destructive/10 text-destructive',
  info: 'bg-info/10 text-info',
  neutral: 'bg-primary/10 text-primary',
};

export function SummaryMetricCard({
  icon: Icon,
  label,
  value,
  description,
  tone = 'primary',
  loading = false,
}: Readonly<{
  icon: LucideIcon;
  label: string;
  value: string | number;
  description?: string;
  tone?: SummaryMetricTone;
  /** While the data is on its way, show a placeholder — never a «0» that looks like a real count. */
  loading?: boolean;
}>) {
  const iconStyle = toneIconStyles[tone];

  // Compact and vertical so two fit side by side on a phone: icon and label share
  // the first line, the figure sits under them in the display face.
  return (
    <div className="summary-tone-card ds-section flex min-w-0 flex-col gap-2 px-4 py-3" data-summary-tone={tone}>
      <div className="flex min-w-0 items-center gap-2">
        <span className={`grid size-7 shrink-0 place-items-center rounded-md ${iconStyle}`} aria-hidden="true">
          <Icon size={15} />
        </span>
        <p className="min-w-0 flex-1 break-words text-sm leading-6 text-muted-foreground">{label}</p>
      </div>
      <div className="min-w-0 [overflow-wrap:anywhere]">
        {loading ? (
          <Skeleton className="h-7 w-14" aria-label="…" />
        ) : (
          <p className="kpi-value text-xl text-foreground sm:text-2xl">{value}</p>
        )}
        {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
      </div>
    </div>
  );
}
