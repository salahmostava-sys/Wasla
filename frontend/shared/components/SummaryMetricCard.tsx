import type { LucideIcon } from 'lucide-react';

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
}: Readonly<{
  icon: LucideIcon;
  label: string;
  value: string | number;
  description?: string;
  tone?: SummaryMetricTone;
}>) {
  const iconStyle = toneIconStyles[tone];

  return (
    <div className="summary-tone-card ds-section flex flex-wrap min-h-20 min-w-0 items-center gap-3 px-4 py-3" data-summary-tone={tone}>
      <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${iconStyle}`} aria-hidden="true">
        <Icon size={19} />
      </span>
      <div className="flex-1 min-w-[min(100%,7rem)] break-words [overflow-wrap:anywhere]">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="font-mono font-sans font-bold tabular-nums tracking-tight text-lg leading-tight text-foreground">{value}</p>
        {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
      </div>
    </div>
  );
}
