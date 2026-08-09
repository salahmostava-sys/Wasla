import { formatCurrency } from '@shared/lib/formatters';
import { SummaryMetricCard } from '@shared/components/SummaryMetricCard';
import { TrendingUp, Fuel, DollarSign, Package, Calendar } from 'lucide-react';

export function FuelMonthlyStats(props: Readonly<{ totalKm: number; totalFuel: number; avgCostPerKm: number; totalOrders: number; pageTab?: string }>) {
  const { totalKm, totalFuel, avgCostPerKm, totalOrders, pageTab = 'summary' } = props;

  if (pageTab === 'fuel') {
    const avgFuelPerOrder = totalOrders > 0 ? (totalFuel / totalOrders) : 0;
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <SummaryMetricCard icon={Fuel} label="إجمالي تكلفة البنزين" value={formatCurrency(totalFuel)} description="هذا الشهر" />
        <SummaryMetricCard icon={DollarSign} label="متوسط البنزين للطلب" value={avgFuelPerOrder > 0 ? formatCurrency(avgFuelPerOrder) : '—'} description="ر.س / طلب" />
        <SummaryMetricCard icon={Package} label="إجمالي الطلبات" value={totalOrders.toLocaleString('en-US')} description="الطلبات المسجلة" />
      </div>
    );
  }

  if (pageTab === 'km') {
    const avgKmPerOrder = totalOrders > 0 ? (totalKm / totalOrders) : 0;
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <SummaryMetricCard icon={TrendingUp} label="إجمالي الكيلومترات" value={totalKm.toLocaleString('en-US')} description="كم هذا الشهر" />
        <SummaryMetricCard icon={TrendingUp} label="متوسط الكيلومترات للطلب" value={avgKmPerOrder > 0 ? `${avgKmPerOrder.toFixed(2)} كم` : '—'} description="كم / طلب" />
        <SummaryMetricCard icon={Package} label="إجمالي الطلبات" value={totalOrders.toLocaleString('en-US')} description="الطلبات المسجلة" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <SummaryMetricCard icon={TrendingUp} label="إجمالي الكيلومترات" value={totalKm.toLocaleString('en-US')} description="كم هذا الشهر" />
      <SummaryMetricCard icon={Fuel} label="إجمالي تكلفة البنزين" value={formatCurrency(totalFuel)} description="هذا الشهر" />
      <SummaryMetricCard icon={DollarSign} label="متوسط تكلفة الكيلومتر" value={avgCostPerKm > 0 ? formatCurrency(avgCostPerKm) : '—'} description="ر.س / كم" />
      <SummaryMetricCard icon={Package} label="إجمالي الطلبات" value={totalOrders.toLocaleString('en-US')} description="من الطلبات اليومية" />
    </div>
  );
}

export function FuelDailyStats(props: Readonly<{ count: number; totalKm: number; totalFuel: number }>) {
  const { count, totalKm, totalFuel } = props;
  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
      <SummaryMetricCard icon={Calendar} label="إجمالي الإدخالات" value={count} description="سجل في هذا الشهر" />
      <SummaryMetricCard icon={TrendingUp} label="إجمالي الكيلومترات" value={totalKm.toLocaleString('en-US')} description="كم" />
      <SummaryMetricCard icon={Fuel} label="إجمالي تكلفة البنزين" value={formatCurrency(totalFuel)} description="هذا الشهر" />
    </div>
  );
}
