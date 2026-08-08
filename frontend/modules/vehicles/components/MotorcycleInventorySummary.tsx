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
    <section className="ds-section overflow-hidden p-0" aria-labelledby="motorcycle-inventory-summary">
      <h2 id="motorcycle-inventory-summary" className="sr-only">ملخص مخزون المركبات</h2>
      <div className="grid lg:grid-cols-[minmax(11rem,1fr)_4fr]">
        <div className="flex items-center gap-3 border-b border-border/60 bg-primary/5 px-4 py-3 lg:border-b-0 lg:border-inline-end">
          <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
            <Bike size={20} aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-medium text-muted-foreground">إجمالي المركبات</p>
            <p className="font-mono text-2xl font-bold tabular-nums text-foreground">{summary.total}</p>
          </div>
        </div>
        <dl className="grid grid-cols-2 divide-x divide-x-reverse divide-border/50 sm:grid-cols-3 xl:grid-cols-6">
          {statusMetrics.map(({ key, label, icon: Icon, className }) => (
            <div key={key} className="flex min-w-0 items-center gap-2 px-3 py-3">
              <Icon size={16} className={className} aria-hidden="true" />
              <div className="min-w-0">
                <dt className="truncate text-[11px] text-muted-foreground">{label}</dt>
                <dd className={`font-mono text-base font-semibold tabular-nums ${className}`}>{summary[key]}</dd>
              </div>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
