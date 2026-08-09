import {
  BadgeDollarSign,
  Bike,
  CircleCheck,
  CircleStop,
  TriangleAlert,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { SummaryMetricCard, type SummaryMetricTone } from '@shared/components/SummaryMetricCard';
import type { MotorcycleSummary } from '@modules/vehicles/hooks/useMotorcycleTableView';

const statusMetrics: Array<{
  key: Exclude<keyof MotorcycleSummary, 'total'>;
  label: string;
  icon: LucideIcon;
  tone: SummaryMetricTone;
}> = [
  { key: 'active', label: 'نشطة', icon: CircleCheck, tone: 'success' },
  { key: 'maintenance', label: 'في الصيانة', icon: Wrench, tone: 'warning' },
  { key: 'breakdown', label: 'أعطال', icon: TriangleAlert, tone: 'destructive' },
  { key: 'rental', label: 'إيجار', icon: BadgeDollarSign, tone: 'info' },
  { key: 'ended', label: 'منتهية', icon: CircleStop, tone: 'neutral' },
];

export function MotorcycleInventorySummary({ summary }: Readonly<{ summary: MotorcycleSummary }>) {
  return (
    <section aria-labelledby="motorcycle-inventory-summary">
      <h2 id="motorcycle-inventory-summary" className="sr-only">ملخص مخزون المركبات</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <SummaryMetricCard icon={Bike} label="إجمالي المركبات" value={summary.total} tone="primary" />
        {statusMetrics.map(({ key, label, icon, tone }) => (
          <SummaryMetricCard key={key} icon={icon} label={label} value={summary[key]} tone={tone} />
        ))}
      </div>
    </section>
  );
}
