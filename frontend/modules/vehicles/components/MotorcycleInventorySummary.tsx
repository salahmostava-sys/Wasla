import {
  BadgeDollarSign,
  Bike,
  CircleCheck,
  CircleStop,
  PauseCircle,
  TriangleAlert,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { MotorcycleSummary } from '@modules/vehicles/hooks/useMotorcycleTableView';

const statusMetrics: Array<{
  key: Exclude<keyof MotorcycleSummary, 'total'>;
  label: string;
  icon: LucideIcon;
  className: string;
}> = [
  { key: 'active', label: 'نشطة', icon: CircleCheck, className: 'text-success' },
  { key: 'maintenance', label: 'في الصيانة', icon: Wrench, className: 'text-warning' },
  { key: 'breakdown', label: 'أعطال', icon: TriangleAlert, className: 'text-destructive' },
  { key: 'rental', label: 'إيجار', icon: BadgeDollarSign, className: 'text-info' },
  { key: 'inactive', label: 'غير نشطة', icon: PauseCircle, className: 'text-muted-foreground' },
  { key: 'ended', label: 'منتهية', icon: CircleStop, className: 'text-foreground' },
];

export function MotorcycleInventorySummary({ summary }: Readonly<{ summary: MotorcycleSummary }>) {
  return (
    <section aria-labelledby="motorcycle-inventory-summary">
      <h2 id="motorcycle-inventory-summary" className="sr-only">ملخص مخزون المركبات</h2>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <div className="ds-section col-span-2 flex min-h-20 items-center gap-3 px-4 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <Bike size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <dt className="truncate text-xs font-medium text-muted-foreground">إجمالي المركبات</dt>
            <dd className="font-mono text-2xl font-bold leading-tight tabular-nums text-foreground">{summary.total}</dd>
          </div>
        </div>
        {statusMetrics.map(({ key, label, icon: Icon, className }) => (
          <div key={key} className="ds-section flex min-h-20 min-w-0 items-center gap-2.5 px-3 py-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted/60" aria-hidden="true">
              <Icon size={16} className={className} />
            </span>
            <div className="min-w-0">
              <dt className="truncate text-xs text-muted-foreground">{label}</dt>
              <dd className={`font-mono text-lg font-bold leading-tight tabular-nums ${className}`}>{summary[key]}</dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
}
