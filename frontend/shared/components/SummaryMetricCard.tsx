import type { LucideIcon } from 'lucide-react';

export type SummaryMetricTone = 'primary' | 'success' | 'warning' | 'destructive' | 'info' | 'neutral';

const toneStyles: Record<SummaryMetricTone, { icon: string; value: string }> = {
  primary: { icon: 'bg-primary/10 text-primary', value: 'text-foreground' },
  success: { icon: 'bg-success/10 text-success', value: 'text-success' },
  warning: { icon: 'bg-warning/10 text-warning', value: 'text-warning' },
  destructive: { icon: 'bg-destructive/10 text-destructive', value: 'text-destructive' },
  info: { icon: 'bg-info/10 text-info', value: 'text-info' },
  neutral: { icon: 'bg-muted text-muted-foreground', value: 'text-foreground' },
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
  const styles = toneStyles[tone];

  return (
    <div className="ds-section flex min-h-20 min-w-0 items-center gap-3 px-4 py-3">
      <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${styles.icon}`} aria-hidden="true">
        <Icon size={19} />
      </span>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
        <p className={`truncate font-mono font-sans font-bold tabular-nums tracking-tight text-lg leading-tight ${styles.value}`}>{value}</p>
        {description ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{description}</p> : null}
      </div>
    </div>
  );
}
