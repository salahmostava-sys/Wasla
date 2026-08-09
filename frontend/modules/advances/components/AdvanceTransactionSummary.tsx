import { Banknote, CircleCheck, WalletCards } from 'lucide-react';

import { SummaryMetricCard } from '@shared/components/SummaryMetricCard';
import { formatCurrency } from '@shared/lib/formatters';

export function AdvanceTransactionSummary({
  totalDebt,
  totalPaid,
  remaining,
}: Readonly<{
  totalDebt: number;
  totalPaid: number;
  remaining: number;
}>) {
  return (
    <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
      <SummaryMetricCard
        icon={Banknote}
        label="إجمالي المديونية"
        value={formatCurrency(totalDebt)}
        tone="info"
      />
      <SummaryMetricCard
        icon={CircleCheck}
        label="إجمالي المسدّد"
        value={formatCurrency(totalPaid)}
        tone="success"
      />
      <SummaryMetricCard
        icon={WalletCards}
        label="المتبقي"
        value={formatCurrency(remaining)}
        tone={remaining > 0 ? 'destructive' : 'success'}
      />
    </div>
  );
}
