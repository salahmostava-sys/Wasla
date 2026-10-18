import { useTranslation } from 'react-i18next';
import { formatCurrency } from '@shared/lib/formatters';
import { SummaryMetricCard } from '@shared/components/SummaryMetricCard';
import { TrendingUp, Fuel, DollarSign, Package } from 'lucide-react';

export function FuelMonthlyStats(props: Readonly<{ totalKm: number; totalFuel: number; avgCostPerKm: number; totalOrders: number; pageTab?: string }>) {
  const { totalKm, totalFuel, avgCostPerKm, totalOrders, pageTab = 'summary' } = props;
  const { t } = useTranslation();

  const ordersCard = (description: string) => (
    <SummaryMetricCard tone="success" icon={Package} label={t('fuelTotalOrders')} value={totalOrders.toLocaleString('en-US')} description={description} />
  );

  if (pageTab === 'fuel') {
    const avgFuelPerOrder = totalOrders > 0 ? (totalFuel / totalOrders) : 0;
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <SummaryMetricCard tone="warning" icon={Fuel} label={t('fuelTotalCost')} value={formatCurrency(totalFuel)} description={t('fuelThisMonth')} />
        <SummaryMetricCard tone="info" icon={DollarSign} label={t('fuelAvgPerOrder')} value={avgFuelPerOrder > 0 ? formatCurrency(avgFuelPerOrder) : '—'} description={t('fuelPerOrderUnitShort')} />
        {ordersCard(t('fuelRecordedOrders'))}
      </div>
    );
  }

  if (pageTab === 'km') {
    const avgKmPerOrder = totalOrders > 0 ? (totalKm / totalOrders) : 0;
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <SummaryMetricCard icon={TrendingUp} label={t('fuelTotalKm')} value={totalKm.toLocaleString('en-US')} description={t('fuelTotalKmDesc')} />
        <SummaryMetricCard tone="info" icon={TrendingUp} label={t('fuelAvgKmPerOrder')} value={avgKmPerOrder > 0 ? t('fuelKmAmount', { value: avgKmPerOrder.toFixed(2) }) : '—'} description={t('fuelKmPerOrderUnit')} />
        {ordersCard(t('fuelRecordedOrders'))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <SummaryMetricCard icon={TrendingUp} label={t('fuelTotalKm')} value={totalKm.toLocaleString('en-US')} description={t('fuelTotalKmDesc')} />
      <SummaryMetricCard tone="warning" icon={Fuel} label={t('fuelTotalCost')} value={formatCurrency(totalFuel)} description={t('fuelThisMonth')} />
      <SummaryMetricCard tone="info" icon={DollarSign} label={t('fuelAvgCostPerKm')} value={avgCostPerKm > 0 ? formatCurrency(avgCostPerKm) : '—'} description={t('fuelPerKmUnit')} />
      {ordersCard(t('fuelOrdersFromDaily'))}
    </div>
  );
}
