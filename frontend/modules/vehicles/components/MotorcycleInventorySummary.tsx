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
import { useTranslation } from 'react-i18next';

const statusMetrics: Array<{
  key: Exclude<keyof MotorcycleSummary, 'total'>;
  label: string;
  icon: LucideIcon;
  tone: SummaryMetricTone;
}> = [
  { key: 'active', label: 'pageUiActiveFeminine', icon: CircleCheck, tone: 'success' },
  { key: 'maintenance', label: 'pageUiUnderMaintenance', icon: Wrench, tone: 'warning' },
  { key: 'breakdown', label: 'pageUiBreakdowns', icon: TriangleAlert, tone: 'destructive' },
  { key: 'rental', label: 'pageUiRental', icon: BadgeDollarSign, tone: 'info' },
  { key: 'ended', label: 'pageUiEndedFeminine', icon: CircleStop, tone: 'neutral' },
];

export function MotorcycleInventorySummary({ summary, loading = false }: Readonly<{ summary: MotorcycleSummary; loading?: boolean }>) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="motorcycle-inventory-summary">
      <h2 id="motorcycle-inventory-summary" className="sr-only">{t('pageUiInventorySummary')}</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <SummaryMetricCard icon={Bike} label={t('pageUiTotalVehicles')} value={summary.total} tone="primary" loading={loading} />
        {statusMetrics.map(({ key, label, icon, tone }) => (
          <SummaryMetricCard key={key} icon={icon} label={t(label)} value={summary[key]} tone={tone} loading={loading} />
        ))}
      </div>
    </section>
  );
}
